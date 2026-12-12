import { initialGameState, resolveTurn } from "../engine/resolution";
import { entropyRolls, fromHex, type RollSource, toHex } from "../engine/rolls";
import type {
  FactionId,
  GameState,
  Order,
  PlayerSubmission,
  Scenario,
  TurnOutcome,
  TurnResolutionResult
} from "../engine/types";
import { type PlanJob, runSync, type Steps } from "./planning";
import { validateSubmission } from "../engine/validation";
import { outcomesFor } from "../engine/visibility";
import { beforePlanning } from "../engine/weather";
import { planDiplomacy } from "../ai/diplomacy";
import type { ReasonRecord } from "../engine/types";
import { markForComputers } from "../ai/treatyMark";
import { applyChat, clearChatReport } from "./chat";
import { settleChat } from "../engine/chat/rules";
import { judgeStatements } from "../ai/chat/judge";
import { emptyChat, withChat } from "../engine/chat/state";
import { checkOrders, checkTreatyCommand } from "./submission";
import { isSpent, openingClocks, pausedClock, playersOf, runningClock } from "./clock";
import {
  type CommandResult,
  type DroppedOrder,
  type EntropyPort,
  type ResolveEntropy,
  type FactionOrders,
  type GameCommand,
  type GameRecord,
  type GameRefusal,
  type NewGame,
  type PlayerId,
  recordSchemaVersion,
  rulesVersion,
  type TurnEntropy,
  type TurnRecord
} from "./types";

/**
 * The authoritative game: every rule of who may do what, when a turn resolves, and what is kept.
 * Pure: a record, a command and the time in, the next record or a refusal out. The host that calls
 * it loads and stores records, checks who the player is, and parses what they sent (`commandSchema`).
 */

/** Takes the two draws a command may need from a host's port: resolution first, then the next planning. */
export function drawEntropy(port: EntropyPort): ResolveEntropy {
  const resolution = port();
  return { nextPlanning: port(), resolution };
}

/** The turn's dice, from the hex of the bytes recorded with it. */
export function rollsFrom(entropy: string): RollSource {
  return entropyRolls(fromHex(entropy));
}

/** Replays a resolved turn: its board before, the orders it took and the bytes recorded for its resolution. */
export function replayTurn(
  scenario: Scenario,
  before: GameState,
  submissions: readonly PlayerSubmission[],
  resolution: string,
  computers: readonly FactionId[] = []
): TurnResolutionResult {
  // A computer party marks the drafts it has not marked, and gives its notices, at the moment they are revealed.
  const rolls = rollsFrom(resolution);
  return resolveTurn(scenario, markForComputers(scenario, before, computers, rolls), submissions, rolls);
}

export function createGame(scenario: Scenario, game: NewGame, now: number, planning: Uint8Array): GameRecord {
  return runSync(scenario, createGameSteps(scenario, game, now, planning));
}

/** `createGame`, stopping for its computer players' first orders. */
export function* createGameSteps(
  scenario: Scenario,
  game: NewGame,
  now: number,
  planning: Uint8Array
): Steps<GameRecord> {
  return yield* openTurn(
    scenario,
    {
      ...game,
      clocks: {},
      orders: {},
      planningEntropy: "",
      rulesVersion,
      scenarioId: scenario.id,
      schemaVersion: recordSchemaVersion,
      state: initialGameState(scenario),
      status: "planning",
      turns: [],
      version: 1
    },
    now,
    planning
  );
}

/** What a viewer saw of a turn: its faction's view, or the shared one with no viewer. */
export function outcomesSeen(turn: TurnRecord, viewer: FactionId | undefined): TurnRecord["outcomes"] {
  const seen = (viewer === undefined ? undefined : turn.seen.byFaction[viewer]) ?? turn.seen.shared;
  return seen.flatMap((index) => turn.outcomes[index] ?? []);
}

/**
 * A turn's entry, filtered once for every faction and for a shared screen
 * when the turn is written, against that turn's own final board and reveals. A later reveal
 * never opens an earlier turn, and a reveal lasts its one turn.
 */
export function turnRecord(
  scenario: Scenario,
  finalState: GameState,
  outcomes: TurnRecord["outcomes"],
  entropy: TurnEntropy,
  reasons: TurnRecord["reasons"] = {}
): TurnRecord {
  const seenBy = (viewer: FactionId | undefined): readonly number[] => {
    const visible = new Set(outcomesFor(scenario, finalState, outcomes, viewer));
    return outcomes.flatMap((outcome, index) => (visible.has(outcome) ? [index] : []));
  };
  return {
    entropy,
    outcomes,
    ...(Object.keys(reasons).length === 0 ? {} : { reasons }),
    seen: {
      byFaction: Object.fromEntries(scenario.factions.map((faction) => [faction.id, seenBy(faction.id)])),
      shared: seenBy(undefined)
    },
    turnNumber: finalState.turnNumber
  };
}

/** What a computer player remembers: only the outcomes its faction saw on each turn. */
export const computerHistory = (record: GameRecord, factionId: FactionId): readonly (readonly TurnOutcome[])[] =>
  record.turns.map((turn) => outcomesSeen(turn, factionId));

/** Opens a turn for planning: its weather, every computer player's orders, and the clocks. */
function* openTurn(scenario: Scenario, record: GameRecord, now: number, planning: Uint8Array): Steps<GameRecord> {
  // Step 0: the turn's weather is in the state before anyone plans. The computer players'
  // tie-breaks draw from the same fresh bytes: their choices are fixed in the saved orders before
  // anyone can see them, and the resolution's bytes are separate, so planning never decides a die.
  const planningEntropy = toHex(planning);
  const rolls = rollsFrom(planningEntropy);
  const state = beforePlanning(scenario, record.state, rolls);
  const computers = scenario.factions
    .map((faction) => faction.id)
    .filter((id) => seatOf(record, id).kind === "computer");
  const histories = Object.fromEntries(computers.map((id) => [id, computerHistory(record, id)]));
  // Each computer plans alone, from its own stream (`planning.ts`): the host may run them at once.
  const jobs = scenario.factions.flatMap((faction, factionIndex): PlanJob[] =>
    computers.includes(faction.id)
      ? [{ factionId: faction.id, factionIndex, history: histories[faction.id] ?? [] }]
      : []
  );
  const planned = jobs.length === 0 ? {} : yield { jobs, planningEntropy, scenarioId: scenario.id, state };
  // The computer players decide which promises to keep, then draft treaties, through the same commands a person uses.
  const diplomatic = planDiplomacy(scenario, state, computers, planned, histories, rolls);
  const orders = Object.fromEntries(
    scenario.factions.map((faction): [FactionId, FactionOrders] => {
      if (!computers.includes(faction.id)) return [faction.id, { ended: false, orders: [], revision: 0 }];
      // A computer's order the rules refuse is left out, and kept with its refusal: it never stops the turn from opening.
      const { dropped, orders: chosen } = computerOrders(
        scenario,
        diplomatic.state,
        faction.id,
        diplomatic.orders[faction.id] ?? []
      );
      const reasons: readonly ReasonRecord[] = diplomatic.records[faction.id] ?? [];
      return [
        faction.id,
        {
          ended: true,
          orders: chosen,
          revision: 1,
          ...(reasons.length === 0 ? {} : { reasons }),
          ...(dropped.length === 0 ? {} : { dropped })
        }
      ];
    })
  );
  return {
    ...record,
    clocks: openingClocks(record, state.turnNumber, now),
    orders,
    planningEntropy,
    state: diplomatic.state
  };
}

/**
 * A computer seat's orders as the rules take them (the same check as before: `validateSubmission`,
 * against the board being planned on). When the whole set passes it stands as it is; otherwise each
 * order is judged after the ones kept before it, so a refused order (or a second order for a unit) is
 * dropped with its refusal and the rest stand. What is kept always passes as a whole.
 */
export function computerOrders(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  orders: readonly Order[]
): { readonly dropped: readonly DroppedOrder[]; readonly orders: readonly Order[] } {
  if (validateSubmission(scenario, state, factionId, { factionId, orders }).ok) return { dropped: [], orders };
  const kept: Order[] = [];
  const dropped: DroppedOrder[] = [];
  for (const order of orders) {
    const verdict = validateSubmission(scenario, state, factionId, { factionId, orders: [...kept, order] });
    if (verdict.ok) kept.push(order);
    else dropped.push({ order, refusal: verdict.refusal });
  }
  return { dropped, orders: kept };
}

function seatOf(record: GameRecord, factionId: FactionId): GameRecord["seats"][FactionId] {
  const seat = (record.seats as Readonly<Partial<GameRecord["seats"]>>)[factionId];
  if (seat === undefined) throw new Error(`Faction "${factionId}" has no seat.`);
  return seat;
}

/** Resolves the turn from every faction's saved orders, then opens the next one unless the game is won. */
function* resolve(scenario: Scenario, record: GameRecord, now: number, entropy: ResolveEntropy): Steps<GameRecord> {
  const submissions = scenario.factions.map((faction): PlayerSubmission => {
    const saved = record.orders[faction.id];
    return {
      factionId: faction.id,
      orders: saved?.orders ?? [],
      ...(saved?.timedOut === undefined ? {} : { timedOut: true })
    };
  });
  const resolution = toHex(entropy.resolution);
  const computers = scenario.factions
    .map((faction) => faction.id)
    .filter((id) => seatOf(record, id).kind === "computer");
  const result = replayTurn(scenario, record.state, submissions, resolution, computers);
  const { turnNumber } = record.state;
  // Talk: what the computers stated this turn is judged against what they did, and what did not hold joins the report.
  const stated =
    record.state.chat?.log === undefined
      ? []
      : judgeStatements(
          scenario,
          record.state,
          Object.fromEntries(submissions.map((submission) => [submission.factionId, submission.orders])),
          result.outcomes
        );
  const outcomes = stated.length === 0 ? result.outcomes : [...result.outcomes, ...stated];
  const chat = settleChat(record.state.chat, turnNumber, scenario.voices) ?? emptyChat;
  // The chat lives on the board being played, not in the report's copy of the last board.
  const next: GameRecord = {
    ...record,
    report: { ...result, finalState: withChat(result.finalState, emptyChat), outcomes, turnNumber },
    turns: [
      ...record.turns,
      withDropped(
        turnRecord(
          scenario,
          result.finalState,
          outcomes,
          { planning: record.planningEntropy, resolution },
          reasonsOf(record)
        ),
        record
      )
    ]
  };
  if (result.victory !== undefined)
    return {
      ...next,
      clocks: {},
      orders: {},
      planningEntropy: "",
      state: withChat(result.finalState, chat),
      status: "ended"
    };
  return yield* openTurn(
    scenario,
    { ...next, state: { ...withChat(result.finalState, chat), turnNumber: turnNumber + 1 } },
    now,
    entropy.nextPlanning
  );
}

/** The reason records the computer seats wrote in planning, by faction, to keep with the turn. */
function reasonsOf(record: GameRecord): NonNullable<TurnRecord["reasons"]> {
  return Object.fromEntries(
    (Object.entries(record.orders) as [FactionId, FactionOrders][]).flatMap(([id, saved]) =>
      saved.reasons === undefined ? [] : [[id, saved.reasons] as const]
    )
  );
}

/** The turn's entry, with the orders the computer seats had refused when it opened, by faction, when there were any. */
function withDropped(turn: TurnRecord, record: GameRecord): TurnRecord {
  const dropped = Object.fromEntries(
    (Object.entries(record.orders) as [FactionId, FactionOrders][]).flatMap(([id, saved]) =>
      saved.dropped === undefined ? [] : [[id, saved.dropped] as const]
    )
  );
  return Object.keys(dropped).length === 0 ? turn : { ...turn, dropped };
}

const everyoneEnded = (record: GameRecord): boolean =>
  (Object.values(record.orders) as readonly FactionOrders[]).every((saved) => saved.ended);

function* resolveWhenReady(
  scenario: Scenario,
  record: GameRecord,
  now: number,
  entropy: ResolveEntropy
): Steps<GameRecord> {
  return everyoneEnded(record) ? yield* resolve(scenario, record, now, entropy) : record;
}

function refused(refusal: GameRefusal): CommandResult {
  return { ok: false, refusal };
}

const accepted = (record: GameRecord): CommandResult => ({ ok: true, record });

/**
 * Why a record cannot be played by this code, or nothing. A record made under another schema or
 * rules version, or on other scenario data than `scenarioVersion` (the data now loaded for it),
 * is refused whole rather than run on rules it was not made with. The host calls this with the
 * scenario version it loaded; `applyCommand` checks the two versions that code alone decides.
 */
export function recordProblem(record: GameRecord, scenarioVersion: string): GameRefusal | undefined {
  const same =
    (record.schemaVersion as number) === recordSchemaVersion &&
    record.rulesVersion === rulesVersion &&
    record.scenarioVersion === scenarioVersion;
  return same ? undefined : { code: "version-mismatch" };
}

/**
 * The service's one door for a player's command. Who is asking is `playerId`, and it comes from
 * the host's own check of the caller (the local device now; a verified token in a Lambda later).
 * It is never read from `command`, which has no such field: `parseCommand` drops one if sent. The
 * seat a command names is honored only if that player holds it. Everything else is judged here:
 * the turn, the revision, and every order against the board. A refusal changes nothing.
 */
export function applyCommand(
  scenario: Scenario,
  record: GameRecord,
  playerId: PlayerId,
  command: GameCommand,
  now: number,
  entropy: ResolveEntropy
): CommandResult {
  return runSync(scenario, applyCommandSteps(scenario, record, playerId, command, now, entropy));
}

/** `applyCommand`, stopping for the computer players' orders when the command opens a turn. */
export function* applyCommandSteps(
  scenario: Scenario,
  record: GameRecord,
  playerId: PlayerId,
  command: GameCommand,
  now: number,
  entropy: ResolveEntropy
): Steps<CommandResult> {
  const result = yield* judge(scenario, record, playerId, command, now, entropy);
  return result.ok && result.record !== record ? accepted({ ...result.record, version: record.version + 1 }) : result;
}

function* judge(
  scenario: Scenario,
  record: GameRecord,
  playerId: PlayerId,
  command: GameCommand,
  now: number,
  entropy: ResolveEntropy
): Steps<CommandResult> {
  if ((record.schemaVersion as number) !== recordSchemaVersion || record.rulesVersion !== rulesVersion)
    return refused({ code: "version-mismatch" });
  if (record.status === "ended") return refused({ code: "game-ended" });
  if (record.status === "stopped") return refused({ code: "game-stopped" });
  if (command.turnNumber !== record.state.turnNumber) return refused({ code: "wrong-turn" });
  switch (command.kind) {
    case "advance":
      return playersOf(record.seats).length === 0
        ? accepted(yield* resolve(scenario, record, now, entropy))
        : refused({ code: "not-your-seat" });
    case "expire":
      return accepted(yield* expireSteps(scenario, record, now, entropy));
    case "chat-clear-report":
      return clearChatReport(record, command.by, command.channel, command.id);
    default:
      return yield* applySeatCommand(scenario, record, playerId, command, now, entropy);
  }
}

type SeatCommand = Extract<GameCommand, { readonly factionId: FactionId }>;

function* applySeatCommand(
  scenario: Scenario,
  record: GameRecord,
  playerId: PlayerId,
  command: SeatCommand,
  now: number,
  entropy: ResolveEntropy
): Steps<CommandResult> {
  const { factionId } = command;
  // Own keys only: the faction comes from the player.
  const seat = Object.hasOwn(record.seats, factionId) ? record.seats[factionId] : undefined;
  const saved = record.orders[factionId];
  if (seat?.kind !== "human" || seat.playerId !== playerId || saved === undefined)
    return refused({ code: "not-your-seat" });
  switch (command.kind) {
    case "open":
      // A seat whose turn has ended is closed: the next person at the device must not see it.
      if (saved.ended) return refused({ code: "turn-ended" });
      return accepted(withClock(record, factionId, (clock) => runningClock(clock, now)));
    case "reopen":
      return reopen(record, factionId, saved, command.revision);
    case "pause":
    case "resume":
      if (saved.ended) return refused({ code: "turn-ended" });
      if (playersOf(record.seats).length > 1) return refused({ code: "cannot-pause" });
      return accepted(
        withClock(record, factionId, (clock) =>
          command.kind === "pause" ? pausedClock(clock, now) : runningClock(clock, now)
        )
      );
    case "save-orders":
    case "end-turn":
      return yield* applyOrders(scenario, record, saved, command, now, entropy);
    case "draft-treaty":
    case "mark-treaty":
    case "abandon-treaty":
    case "end-agreement":
    case "war-case":
      return applyTreaty(scenario, record, saved, command);
    case "chat-say":
    case "chat-ask":
    case "chat-open-group":
    case "chat-mute":
    case "chat-report":
      // Talk is open while the seat is planning, as a draft is, and never changes an order.
      return saved.ended ? refused({ code: "turn-ended" }) : applyChat(scenario, record, command);
  }
}

/**
 * Takes back a seat's End Turn: its saved orders stay, the seat plans again, and its revision rises
 * (so a late copy of the End Turn or of an older save is refused, and re-sending counts as acting for
 * the idle count). A seat still planning is already open: a repeat changes nothing. Whether the turn
 * is still open is the host's to judge (the turn number is checked above; a deadline needs its store),
 * and the save that carries this is versioned, so it loses cleanly to a resolution that got there first.
 * A seat that ended by running out of time stays ended: its turn was decided by the clock.
 */
function reopen(
  record: GameRecord,
  factionId: FactionId,
  saved: FactionOrders,
  revision: number | undefined
): CommandResult {
  if (!saved.ended) return accepted(record);
  // One person holding every human seat (a device's own game) keeps a closed seat closed to the next at the device; and there the turn plays at once.
  if (saved.timedOut !== undefined || playersOf(record.seats).length < 2) return refused({ code: "turn-ended" });
  // Tied to the revision the player saw when it showed "Orders sent", as End Turn is: a reopen that was slow cannot undo a newer send.
  if (revision !== undefined && revision !== saved.revision) return refused({ code: "wrong-revision" });
  const reopens = saved.reopens ?? 0;
  if (reopens >= maxReopens) return refused({ code: "too-many-changes" });
  return accepted({
    ...record,
    orders: {
      ...record.orders,
      [factionId]: { ended: false, orders: saved.orders, reopens: reopens + 1, revision: saved.revision + 1 }
    }
  });
}

/** Times a seat may take its End Turn back in one turn. */
export const maxReopens = 5;

/** Saves a faction's orders whole, after checking every one against the board being planned on. */
function* applyOrders(
  scenario: Scenario,
  record: GameRecord,
  saved: FactionOrders,
  command: Extract<GameCommand, { readonly orders: unknown }>,
  now: number,
  entropy: ResolveEntropy
): Steps<CommandResult> {
  const ending = command.kind === "end-turn";
  // A repeated End Turn (a retry of one that arrived) is already done.
  if (saved.ended) return ending ? accepted(record) : refused({ code: "turn-ended" });
  // A save no newer than the saved one is refused (the host sends the saved orders back, so the
  // player's screen matches what will stand). End Turn may name the saved revision: it finalises
  // those orders and never swaps them for different ones. An older one is refused.
  if (command.revision < saved.revision || (!ending && command.revision === saved.revision))
    return refused({ code: "stale-revision" });
  if (ending && command.revision === saved.revision)
    return accepted(
      yield* resolveWhenReady(
        scenario,
        { ...record, orders: { ...record.orders, [command.factionId]: { ...saved, ended: true } } },
        now,
        entropy
      )
    );
  const verdict = checkOrders(scenario, record.state, command.factionId, command.orders);
  if (!verdict.ok) return refused({ code: "bad-orders", refusal: verdict.refusal });
  const next: FactionOrders = {
    ended: ending,
    orders: command.orders,
    ...(saved.reopens === undefined ? {} : { reopens: saved.reopens }),
    revision: Math.max(command.revision, saved.revision)
  };
  return accepted(
    yield* resolveWhenReady(
      scenario,
      { ...record, orders: { ...record.orders, [command.factionId]: next } },
      now,
      entropy
    )
  );
}

/**
 * A draft, mark or abandonment changes the board being planned on, now, for every party to
 * see; it is not an order and is not saved with them. A seat that has ended its turn is closed. A
 * party that is a person and has ended its turn has committed: the draft can no longer change.
 */
function applyTreaty(
  scenario: Scenario,
  record: GameRecord,
  saved: FactionOrders,
  command: Extract<
    GameCommand,
    { readonly kind: "abandon-treaty" | "draft-treaty" | "end-agreement" | "mark-treaty" | "war-case" }
  >
): CommandResult {
  if (saved.ended) return refused({ code: "turn-ended" });
  const committed = new Set(
    (Object.entries(record.orders) as [FactionId, FactionOrders][])
      .filter(([id, orders]) => orders.ended && seatOf(record, id).kind === "human")
      .map(([id]) => id)
  );
  const verdict = checkTreatyCommand(
    scenario,
    record.state,
    command,
    committed,
    new Set(saved.orders.flatMap((order) => ("unitId" in order ? [order.unitId] : [])))
  );
  return verdict.ok
    ? accepted({ ...record, state: verdict.state })
    : refused({ code: "bad-treaty", refusal: verdict.refusal });
}

function withClock(
  record: GameRecord,
  factionId: FactionId,
  change: (clock: NonNullable<GameRecord["clocks"][FactionId]>) => NonNullable<GameRecord["clocks"][FactionId]>
): GameRecord {
  const clock = record.clocks[factionId];
  return clock === undefined ? record : { ...record, clocks: { ...record.clocks, [factionId]: change(clock) } };
}

/** `expire` as a command's result: the next record (its version risen) or the same one when nothing was due. */
export function expireTurn(
  scenario: Scenario,
  record: GameRecord,
  now: number,
  entropy: ResolveEntropy,
  graceMs = 0
): CommandResult {
  return runSync(scenario, expireTurnSteps(scenario, record, now, entropy, graceMs));
}

/** `expireTurn`, stopping for the computer players' orders when the turn resolves. */
export function* expireTurnSteps(
  scenario: Scenario,
  record: GameRecord,
  now: number,
  entropy: ResolveEntropy,
  graceMs = 0
): Steps<CommandResult> {
  const next = yield* expireSteps(scenario, record, now, entropy, graceMs);
  return accepted(next === record ? record : { ...next, version: record.version + 1 });
}

/**
 * Resolves the turn when every seat has ended its turn (a host's own call: a server whose last
 * player ended their turn without the resolution, or a game of computers only). Nothing happens
 * while anyone is still planning, or after the game has ended. The record's version rises.
 */
export function resolveReady(
  scenario: Scenario,
  record: GameRecord,
  now: number,
  entropy: ResolveEntropy
): CommandResult {
  return runSync(scenario, resolveReadySteps(scenario, record, now, entropy));
}

/** `resolveReady`, stopping for the computer players' orders for the next turn. */
export function* resolveReadySteps(
  scenario: Scenario,
  record: GameRecord,
  now: number,
  entropy: ResolveEntropy
): Steps<CommandResult> {
  if (record.status === "ended") return refused({ code: "game-ended" });
  if (record.status === "stopped") return refused({ code: "game-stopped" });
  return accepted(
    everyoneEnded(record)
      ? { ...(yield* resolve(scenario, record, now, entropy)), version: record.version + 1 }
      : record
  );
}

/**
 * Ends the turn of every faction whose time is up, with the orders it last saved, and
 * resolves the turn when nobody is left planning. Safe to call at any time. Only a host calls it,
 * with its own clock: a player cannot send it. `graceMs` is for a single-device host only.
 */
export function expire(
  scenario: Scenario,
  record: GameRecord,
  now: number,
  entropy: ResolveEntropy,
  graceMs = 0
): GameRecord {
  return runSync(scenario, expireSteps(scenario, record, now, entropy, graceMs));
}

function* expireSteps(
  scenario: Scenario,
  record: GameRecord,
  now: number,
  entropy: ResolveEntropy,
  graceMs = 0
): Steps<GameRecord> {
  if (record.status !== "planning") return record;
  const out = (Object.entries(record.orders) as [FactionId, FactionOrders][]).filter(
    ([id, saved]) => !saved.ended && isSpent(record.clocks[id], now, graceMs)
  );
  if (out.length === 0) return record;
  const ended = Object.fromEntries(
    out.map(([id, saved]): [string, FactionOrders] => [id, { ...saved, ended: true, timedOut: true }])
  );
  return yield* resolveWhenReady(scenario, { ...record, orders: { ...record.orders, ...ended } }, now, entropy);
}

/**
 * Starts a stopped game again (the host's StartGame): planning, the idle count back to zero, and
 * the turn's clocks opened afresh. A game that is not stopped is returned as it is. The version rises.
 */
export function resumeGame(record: GameRecord, now: number): GameRecord {
  if (record.status !== "stopped") return record;
  const rest = Object.fromEntries(
    Object.entries(record).filter(([name]) => name !== "stopReason")
  ) as unknown as GameRecord;
  return {
    ...rest,
    clocks: openingClocks(record, record.state.turnNumber, now),
    idleTurns: 0,
    status: "planning",
    version: record.version + 1
  };
}
