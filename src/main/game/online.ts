import { tableId } from "../engine/chat/state";
import { omit } from "../engine/objects";
import type { FactionId, Scenario } from "../engine/types";
import { applyChat } from "./chat";
import { pausedClock, planningBudgetMs, playersOf, runningClock, runningClocks } from "./clock";
import { initialGameState } from "../engine/resolution";
import { createGame, resumeGame } from "./service";
import type { CommandResult, FactionOrders, GameId, GameRecord, PlayerId, Seat, SeatClock } from "./types";
import { recordSchemaVersion, rulesVersion } from "./types";

/**
 * The rules only an online game has: a lobby whose seats people take and give back, a host who
 * starts, pauses and resumes the game, seats handed from a computer to a person mid-game, and an
 * End Turn that only marks the seat (the turn service resolves). Pure, like the rest of the
 * service: whoever hosts loads the facts (who is asking, whether they host the game, the stored
 * deadline, the time) and saves what comes back.
 *
 * A result whose record is the one passed in is a repeat of something already done: answered, not saved.
 */

/** Who is asking: the verified caller, and whether they host this game. */
export interface Actor {
  readonly host: boolean;
  readonly playerId: PlayerId;
}

/** The turn's deadline as the host stores it. */
export interface Due {
  readonly at: number;
  readonly turnNumber: number;
}

export type OnlineRefusalCode =
  | "cannot-pause"
  | "deadline-passed"
  | "game-ended"
  | "game-stopped"
  | "game-stuck"
  | "in-lobby"
  | "no-request"
  | "not-host"
  | "not-lobby"
  | "not-ready"
  | "not-started"
  | "not-your-seat"
  | "request-pending"
  | "seat-taken"
  | "setting-up"
  | "turn-ended"
  | "unknown-seat"
  | "version-mismatch"
  | "wrong-revision"
  | "wrong-turn";

export type OnlineResult =
  | { readonly ok: true; readonly record: GameRecord }
  | { readonly ok: false; readonly refusal: { readonly code: OnlineRefusalCode } };

const refused = (code: OnlineRefusalCode): OnlineResult => ({ ok: false, refusal: { code } });
const accepted = (record: GameRecord): OnlineResult => ({ ok: true, record });
/** The record with a change, one version on. */
const bump = (record: GameRecord, patch: Partial<GameRecord>): GameRecord => ({
  ...record,
  ...patch,
  version: record.version + 1
});

const hasFaction = (scenario: Scenario, id: FactionId): boolean => scenario.factions.some((f) => f.id === id);
/** The seat of a faction the record has, or nothing for an id it does not. */
export const seatAt = (record: GameRecord, id: FactionId): Seat | undefined =>
  Object.hasOwn(record.seats, id) ? record.seats[id] : undefined;

export const everyoneEnded = (record: GameRecord): boolean =>
  (Object.values(record.orders) as (FactionOrders | undefined)[]).every((orders) => orders?.ended === true);

/** Why nobody may play the game now (in its lobby, paused or over), or nothing. */
export function notPlaying(record: GameRecord): { readonly code: OnlineRefusalCode } | undefined {
  const waiting = notReady(record);
  if (waiting !== undefined) return waiting;
  if (record.status === "ended") return { code: "game-ended" };
  if (record.phase === "lobby") return { code: "not-started" };
  if (record.status === "stopped") return { code: "game-stopped" };
  return undefined;
}

/** A game nobody may touch yet ("setting-up") or ever again ("stuck"): its own code, else nothing. */
export function notReady(record: GameRecord): { readonly code: OnlineRefusalCode } | undefined {
  if (record.status === "setting-up") return { code: "setting-up" };
  if (record.status === "stuck") return { code: "game-stuck" };
  return undefined;
}

/** Once the turn's stored deadline has passed no more is taken, even before the turn service has resolved the turn. A game with no timer has none to miss. */
export function pastDeadline(record: GameRecord, due: Due | undefined, now: number): boolean {
  return record.timerMinutes > 0 && due !== undefined && due.turnNumber === record.state.turnNumber && due.at <= now;
}

export interface NewLobby {
  readonly gameId: GameId;
  /** The seat the host takes; the scenario's first faction if none is named. */
  readonly hostSeat?: FactionId;
  readonly hostId: PlayerId;
  readonly scenarioVersion: string;
  readonly timerMinutes: number;
}

/** A new game in its lobby: the host in their seat, every other seat open. Nothing for a seat the scenario does not have. */
export function openLobby(
  scenario: Scenario,
  lobby: NewLobby,
  now: number,
  planning: Uint8Array
): GameRecord | undefined {
  const hostSeat = lobby.hostSeat ?? scenario.factions[0]?.id;
  if (hostSeat === undefined || !hasFaction(scenario, hostSeat)) return undefined;
  const seats = Object.fromEntries(
    scenario.factions.map((faction): [FactionId, Seat] => [
      faction.id,
      faction.id === hostSeat ? { kind: "human", playerId: lobby.hostId } : { kind: "computer" }
    ])
  );
  const game = {
    gameId: lobby.gameId,
    scenarioVersion: lobby.scenarioVersion,
    seats,
    timerMinutes: lobby.timerMinutes
  };
  return { ...createGame(scenario, game, now, planning), phase: "lobby" };
}

/**
 * What CreateGame stores at once: the lobby as it will be, but with the starting board only and no
 * turn opened (no computer has planned), at version 0 and status "setting-up". The worker's
 * `finishSetup` makes it the real lobby (version 1). Cheap: no planning runs in the request.
 */
export function pendingLobby(scenario: Scenario, lobby: NewLobby): GameRecord | undefined {
  const hostSeat = lobby.hostSeat ?? scenario.factions[0]?.id;
  if (hostSeat === undefined || !hasFaction(scenario, hostSeat)) return undefined;
  const seats = Object.fromEntries(
    scenario.factions.map((faction): [FactionId, Seat] => [
      faction.id,
      faction.id === hostSeat ? { kind: "human", playerId: lobby.hostId } : { kind: "computer" }
    ])
  );
  return {
    clocks: {},
    gameId: lobby.gameId,
    orders: {},
    phase: "lobby",
    planningEntropy: "",
    rulesVersion,
    scenarioId: scenario.id,
    scenarioVersion: lobby.scenarioVersion,
    schemaVersion: recordSchemaVersion,
    seats,
    state: initialGameState(scenario),
    status: "setting-up",
    timerMinutes: lobby.timerMinutes,
    turns: [],
    version: 0
  };
}

/** The worker's half of CreateGame: a pending lobby becomes the lobby `openLobby` makes, one version on. */
export function finishSetup(scenario: Scenario, pending: GameRecord, now: number, planning: Uint8Array): GameRecord {
  const game = {
    gameId: pending.gameId,
    scenarioVersion: pending.scenarioVersion,
    seats: pending.seats,
    timerMinutes: pending.timerMinutes
  };
  return { ...createGame(scenario, game, now, planning), phase: "lobby", version: pending.version + 1 };
}

/**
 * The host's Start: a lobby becomes a game whose open seats the computer plays, on a fresh first
 * turn (`planning`); a paused game resumes. Every seat's clock runs with the turn, so what a seat
 * shows agrees with the server's deadline.
 */
export function startGame(
  scenario: Scenario,
  record: GameRecord,
  actor: Actor,
  start: { readonly now: number; readonly planning: Uint8Array; readonly scenarioVersion: string }
): OnlineResult {
  if (!actor.host) return refused("not-host");
  if (record.status === "ended") return refused("game-ended");
  if (record.phase === undefined && record.status === "planning") return accepted(record);
  if (record.phase === "lobby") {
    const waiting = lobbyWaiting(record, actor);
    return waiting === undefined ? accepted(startLobby(scenario, record, start)) : refused(waiting);
  }
  // A game stopped because this server lacks its rules or scenario data cannot be played by this code.
  if (record.stopReason === "needs-version") return refused("version-mismatch");
  // Resuming would only meet the same limit at the next turn.
  if (record.stopReason === "too-large") return refused("game-stopped");
  const resumed = resumeGame(record, start.now);
  return accepted({ ...resumed, clocks: runningClocks(resumed, start.now) });
}

/** Why the host may not start this lobby yet: not the host, or another person has not pressed Ready. */
function lobbyWaiting(record: GameRecord, actor: Actor): "not-host" | "not-ready" | undefined {
  if (!actor.host) return "not-host";
  // Every other person must have pressed Ready: the host's Start is the host's own.
  const waiting = (Object.entries(record.seats) as [FactionId, Seat][]).some(
    ([id, seat]) => seat.kind === "human" && seat.playerId !== actor.playerId && !(record.ready ?? []).includes(id)
  );
  return waiting ? "not-ready" : undefined;
}

/**
 * The online server's Start of a lobby, in two halves so no request plans a turn: this one (the
 * request) checks the host may start it and keeps the lobby as it is, marked "setting-up" and no
 * longer a lobby, one version on. The worker's half is `startLobby`. Anything but a lobby is for
 * `startGame` (a repeat, a resume).
 */
export function pendingStart(record: GameRecord, actor: Actor): OnlineResult {
  const waiting = lobbyWaiting(record, actor);
  if (waiting !== undefined) return refused(waiting);
  return accepted({ ...omit(record, "phase"), status: "setting-up", version: record.version + 1 });
}

/** A lobby (or one `pendingStart` marked) as the game it starts, on fresh first plans, one version on. */
export function startLobby(
  scenario: Scenario,
  record: GameRecord,
  start: { readonly now: number; readonly planning: Uint8Array; readonly scenarioVersion: string }
): GameRecord {
  const game = {
    gameId: record.gameId,
    scenarioVersion: start.scenarioVersion,
    seats: record.seats,
    timerMinutes: record.timerMinutes
  };
  const made = createGame(scenario, game, start.now, start.planning);
  // The lobby talk goes on into the game (its counts do not).
  const started =
    record.state.chat === undefined
      ? made
      : { ...made, state: { ...made.state, chat: omit(record.state.chat, "acts") } };
  return { ...started, clocks: runningClocks(started, start.now), version: record.version + 1 };
}

/** The host's pause: only while one person holds every human seat, so nobody else loses time. */
export function pauseGame(record: GameRecord, actor: Actor, now: number): OnlineResult {
  if (!actor.host) return refused("not-host");
  if (record.status === "stopped") return accepted(record);
  const stopped = notPlaying(record);
  if (stopped !== undefined) return refused(stopped.code);
  if (playersOf(record.seats).length > 1) return refused("cannot-pause");
  const clocks = Object.fromEntries(
    (Object.entries(record.clocks) as [FactionId, SeatClock][]).map(([id, clock]) => [id, pausedClock(clock, now)])
  );
  return accepted(bump(record, { clocks, status: "stopped", stopReason: "host" }));
}

/** The factions a person holds. */
const heldBy = (record: GameRecord, playerId: PlayerId): readonly FactionId[] =>
  (Object.entries(record.seats) as [FactionId, Seat][])
    .filter(([, seat]) => seat.kind === "human" && seat.playerId === playerId)
    .map(([id]) => id);

/** A lobby record with new seats and Ready list (`ready` is left out when nobody is ready), one version on. */
function lobbyChange(record: GameRecord, seats: GameRecord["seats"], ready: readonly FactionId[]): GameRecord {
  const changed = bump(record, { seats });
  return ready.length === 0 ? omit(changed, "ready") : { ...changed, ready };
}

/**
 * A person marks (or unmarks) every lobby side they hold as ready. Nothing for someone with no side.
 * The host's Start counts as the host's Ready, so the host need not.
 */
export function setReady(scenario: Scenario, record: GameRecord, actor: Actor, ready: boolean): OnlineResult {
  if (record.status === "ended") return refused("game-ended");
  if (record.phase !== "lobby") return refused("not-lobby");
  const mine = heldBy(record, actor.playerId);
  if (mine.length === 0) return refused("not-your-seat");
  const before = record.ready ?? [];
  const next = scenario.factions
    .map((faction) => faction.id)
    .filter((id) => (mine.includes(id) ? ready : before.includes(id)));
  if (next.length === before.length && next.every((id, index) => id === before[index])) return accepted(record);
  return accepted(next.length === 0 ? omit(bump(record, {}), "ready") : bump(record, { ready: next }));
}

/**
 * A lobby seat the caller takes. Several seats to one person is a shared device, unless `move`: then
 * the caller's other seats open again in the same step (a switch of side). Taking a side clears the
 * caller's Ready.
 */
export function takeSeat(
  scenario: Scenario,
  record: GameRecord,
  actor: Actor,
  factionId: FactionId,
  options: { readonly move?: boolean } = {}
): OnlineResult {
  const lobby = lobbyProblem(scenario, record, factionId);
  if (lobby !== undefined) return refused(lobby);
  const seat = seatAt(record, factionId);
  if (seat?.kind === "human" && seat.playerId !== actor.playerId) return refused("seat-taken");
  const before = heldBy(record, actor.playerId);
  const others = options.move === true ? before.filter((id) => id !== factionId) : [];
  if (seat?.kind === "human" && others.length === 0) return accepted(record);
  const freed = Object.fromEntries(others.map((id) => [id, { kind: "computer" } as const]));
  const seats = { ...record.seats, ...freed, [factionId]: { kind: "human", playerId: actor.playerId } } as const;
  const cleared = new Set([...before, factionId]);
  return accepted(
    lobbyChange(
      record,
      seats,
      (record.ready ?? []).filter((id) => !cleared.has(id))
    )
  );
}

/** A lobby seat given back (it is open again, and no longer ready). Its holder or the host may. */
export function leaveSeat(scenario: Scenario, record: GameRecord, actor: Actor, factionId: FactionId): OnlineResult {
  const lobby = lobbyProblem(scenario, record, factionId);
  if (lobby !== undefined) return refused(lobby);
  const seat = seatAt(record, factionId);
  if (seat?.kind !== "human") return accepted(record);
  if (seat.playerId !== actor.playerId && !actor.host) return refused("not-your-seat");
  return accepted(
    lobbyChange(
      record,
      { ...record.seats, [factionId]: { kind: "computer" } },
      (record.ready ?? []).filter((id) => id !== factionId)
    )
  );
}

/** A person says something to the table of a lobby, as one of their sides. No computer answers it. */
export function sayInLobby(
  scenario: Scenario,
  record: GameRecord,
  actor: Actor,
  say: { readonly factionId: FactionId; readonly text: string }
): CommandResult | Extract<OnlineResult, { readonly ok: false }> {
  if (record.phase !== "lobby") return { ok: false, refusal: { code: "not-lobby" } };
  const seat = seatAt(record, say.factionId);
  if (seat?.kind !== "human" || seat.playerId !== actor.playerId)
    return { ok: false, refusal: { code: "not-your-seat" } };
  const result = applyChat(scenario, record, {
    channel: tableId,
    factionId: say.factionId,
    kind: "chat-say",
    text: say.text,
    turnNumber: record.state.turnNumber
  });
  if (!result.ok || result.record === record) return result;
  // A lobby's turn never moves, so the chat rules' per-turn counts are dropped after each line: the text limit alone bounds what is said.
  const chat = result.record.state.chat;
  const state = chat === undefined ? result.record.state : { ...result.record.state, chat: omit(chat, "acts") };
  return { ok: true, record: { ...result.record, state, version: record.version + 1 } };
}

function lobbyProblem(scenario: Scenario, record: GameRecord, factionId: FactionId): OnlineRefusalCode | undefined {
  if (record.status === "ended") return "game-ended";
  if (record.phase !== "lobby") return "not-lobby";
  if (!hasFaction(scenario, factionId)) return "unknown-seat";
  return undefined;
}

/** A player asks the host for a computer seat of a game in play. One request per seat at a time. */
export function requestSeat(scenario: Scenario, record: GameRecord, actor: Actor, factionId: FactionId): OnlineResult {
  if (record.status === "ended") return refused("game-ended");
  if (record.phase === "lobby") return refused("in-lobby");
  if (!hasFaction(scenario, factionId)) return refused("unknown-seat");
  if (seatAt(record, factionId)?.kind !== "computer") return refused("seat-taken");
  const requests = record.seatRequests ?? [];
  const pending = requests.find((request) => request.factionId === factionId);
  if (pending !== undefined) return pending.playerId === actor.playerId ? accepted(record) : refused("request-pending");
  return accepted(bump(record, { seatRequests: [...requests, { factionId, playerId: actor.playerId }] }));
}

/**
 * The host's answer to a seat request: the player takes the seat from the computer, or the request
 * is dropped. The new holder plans from the computer's orders, with the time left until the
 * stored deadline: nobody's turn is extended.
 */
export function answerSeatRequest(
  scenario: Scenario,
  record: GameRecord,
  actor: Actor,
  answer: { readonly approve: boolean; readonly factionId: FactionId },
  moment: { readonly due: Due | undefined; readonly now: number }
): OnlineResult {
  if (!actor.host) return refused("not-host");
  if (record.status === "ended") return refused("game-ended");
  if (!hasFaction(scenario, answer.factionId)) return refused("unknown-seat");
  const requests = record.seatRequests ?? [];
  const request = requests.find((item) => item.factionId === answer.factionId);
  if (request === undefined) return refused("no-request");
  const remaining = requests.filter((item) => item !== request);
  if (!answer.approve) return accepted(bump(record, { seatRequests: remaining }));
  // A turn everyone has ended, or whose deadline has passed, has nothing left to plan.
  if (record.status === "planning" && everyoneEnded(record)) return refused("turn-ended");
  if (pastDeadline(record, moment.due, moment.now)) return refused("deadline-passed");
  const seats = { ...record.seats, [answer.factionId]: { kind: "human" as const, playerId: request.playerId } };
  // The computer's orders stay as the starting draft. Taking the seat is not yet acting (a game nobody plays still counts as idle).
  const kept = record.orders[answer.factionId];
  /* v8 ignore next -- a computer seat always has orders */
  const orders = { ...record.orders, [answer.factionId]: { ended: false, orders: kept?.orders ?? [], revision: 0 } };
  const clocks = handedOverClocks(record, answer.factionId, seats, moment);
  return accepted(bump(record, { clocks, orders, seatRequests: remaining, seats }));
}

/** The clocks once a person takes a seat: theirs runs to the stored deadline when others are playing too, and every clock runs together. */
function handedOverClocks(
  record: GameRecord,
  factionId: FactionId,
  seats: GameRecord["seats"],
  { due, now }: { readonly due: Due | undefined; readonly now: number }
): GameRecord["clocks"] {
  if (record.timerMinutes === 0) return record.clocks;
  const planning = record.status === "planning";
  const running = planning && playersOf(seats).length > 1;
  const left = planning && due !== undefined && due.turnNumber === record.state.turnNumber ? due.at - now : undefined;
  const fresh: SeatClock = { budgetMs: planningBudgetMs(record.timerMinutes, record.state.turnNumber), spentMs: 0 };
  const theirs: SeatClock = !running
    ? fresh
    : left === undefined
      ? { ...fresh, runningSince: now }
      : { budgetMs: left, runningSince: now, spentMs: 0 };
  const others = (Object.entries(record.clocks) as [FactionId, SeatClock][]).map(
    ([id, clock]): [FactionId, SeatClock] => [id, running ? runningClock(clock, now) : clock]
  );
  return { ...Object.fromEntries(others), [factionId]: theirs };
}

/** An End Turn as an online game takes it: the seat's orders of the revision it names become final. */
export interface SeatEnd {
  readonly factionId: FactionId;
  readonly revision: number;
  readonly turnNumber: number;
}

/**
 * Marks the seat's turn ended, and nothing more: the turn service resolves once every seat has
 * ended. An End Turn already taken is a repeat (the record comes back as it was). The deadline is
 * the host's to check, after these rules: a repeat must not be refused for it.
 */
export function endSeatTurn(record: GameRecord, actor: Actor, end: SeatEnd): OnlineResult {
  const stopped = notPlaying(record);
  if (stopped !== undefined) return refused(stopped.code);
  const seat = seatAt(record, end.factionId);
  const saved = record.orders[end.factionId];
  if (seat?.kind !== "human" || seat.playerId !== actor.playerId || saved === undefined)
    return refused("not-your-seat");
  if (end.turnNumber !== record.state.turnNumber) return refused("wrong-turn");
  if (saved.ended) return accepted(record);
  if (end.revision !== saved.revision) return refused("wrong-revision");
  return accepted(bump(record, { orders: { ...record.orders, [end.factionId]: { ...saved, ended: true } } }));
}

/** Whether the seat named has ended its turn on the record's current turn. */
export const hasEnded = (record: GameRecord, end: Pick<SeatEnd, "factionId" | "turnNumber">): boolean =>
  record.state.turnNumber === end.turnNumber && record.orders[end.factionId]?.ended === true;
