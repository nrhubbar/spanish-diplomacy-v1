import type { FactionId, Scenario } from "../../main/engine/types";
import { parseCommand } from "../../main/game/commandSchema";
import { planningBudgetMs, pausedClock, playersOf, runningClock, runningClocks } from "../../main/game/clock";
import { seatsOf } from "../../main/game/projection";
import { applyCommand, createGame, recordProblem, resumeGame } from "../../main/game/service";
import type { FactionOrders, GameId, GameRecord, PlayerCommand, PlayerId, ResolveEntropy, Seat, SeatClock } from "../../main/game/types";
import { deadlineWhenReopened, deadlineWhenSent } from "../turn";
import { StoreError, type SaveChange, type StoredGame } from "../store/port";
import type { ChangeKind } from "../socket/types";
import { describeError } from "./error";
import { inviteCodeFrom, normalizeInvite } from "./invite";
import { parseBody } from "./schemas";
import type { Caller, Deps, Reply } from "./types";
import { chatShape, currentTurn, deadlineChange, diplomacyShape, gameShape, hostReports, pastTurn } from "./view";

/**
 * The public actions, one function each, over injected dependencies. Seams other cards use:
 * - Turn resolution: `StopSeat` ends a seat's turn through `applyCommand`, which resolves the turn
 *   inline when the last person stops, and the save writes the new turn with it. The turn service
 *   (deadlines, "nobody acted") calls the same service, so a turn resolves once whoever gets there
 *   first: the save is refused if the version moved. If the turn service exports `resolveIfReady`,
 *   `resolveInline` below is the one place to swap it in.
 * - Deadlines: every save that changes who is planning or whose clock runs states the game's
 *   deadline (`deadlineChange`, from the turn service's `turnDeadline`; `deadlineWhenSent` for the last seat to stop).
 * - `phase` on the record (`lobby`, `stopped`) is this module's: the service ignores it, so the
 *   turn service must not resolve or expire a game that has one.
 * Identity is only ever `caller.playerId`, from the verified token. Bodies are parsed with Zod
 * (`schemas.ts`) and unknown keys dropped.
 */

const statuses: Readonly<Record<string, number>> = {
  busy: 503, "chat-limit": 429, "draft-limit": 429, internal: 500, malformed: 400, "not-host": 403, "not-your-seat": 403, "unknown-action": 404, "unknown-game": 404
};
export const statusOfCode = (code: string): number => statuses[code] ?? 409;

export function refuse(code: string, detail?: unknown): Reply {
  return { body: { code, ...(detail === undefined ? {} : { refusal: detail }), ...(code === "busy" ? { retryable: true } : {}) }, status: statusOfCode(code) };
}
export const ok = (body: unknown): Reply => ({ body, status: 200 });
export const malformed = (): Reply => refuse("malformed");
export const isReply = (value: unknown): value is Reply => typeof value === "object" && value !== null && "status" in value && "body" in value;

const attempts = 3;

/** 32 fresh bytes for the turn a new game opens with. */
async function planningBytes(deps: Deps): Promise<Uint8Array> {
  const bytes = await deps.entropy();
  if (bytes.length < 64) throw new Error("The entropy source returned fewer than 64 bytes.");
  return bytes.slice(0, 32);
}
/** For a command that cannot resolve a turn (a save, opening a seat): nothing here resolves, so the service draws none. */
export const unusedEntropy: ResolveEntropy = { nextPlanning: new Uint8Array(32), resolution: new Uint8Array(32) };

export interface Found {
  readonly caller: PlayerId;
  readonly host: boolean;
  readonly meta: StoredGame["meta"];
  readonly record: GameRecord;
  readonly scenario: Scenario;
  /** Factions the caller holds. */
  readonly seats: readonly FactionId[];
  readonly stored: StoredGame;
  readonly version: string;
  /** The caller named the game's invite code. */
  readonly viaCode: boolean;
}

interface Ref {
  readonly gameId?: string | undefined;
  readonly inviteCode?: string | undefined;
}

/**
 * The caller's game, or "unknown game": a stranger with no seat and no invite code cannot tell a
 * game that exists from one that does not. `playable` also refuses a record this code cannot run.
 */
export async function findGame(deps: Deps, caller: Caller, ref: Ref, turns: "all" | "none", playable: boolean): Promise<Found | Reply> {
  const now = deps.now();
  // No code never matches: a stored one is eight symbols.
  const code = normalizeInvite(ref.inviteCode ?? "");
  const stored = ref.gameId !== undefined ? await deps.store.loadGame(ref.gameId as GameId, { now, turns }) : await deps.store.loadByInviteCode(code, { now, turns });
  if (stored === undefined) return refuse("unknown-game");
  // Who the caller is comes first: a stranger learns nothing, not even that this server cannot play the game.
  const host = stored.meta.hostId === caller.playerId;
  const viaCode = code === stored.meta.inviteCode;
  const holds = Object.values(stored.record.seats).some((seat) => seat.kind === "human" && seat.playerId === caller.playerId);
  if (!host && !holds && !viaCode) return refuse("unknown-game");
  const rules = deps.scenarios(stored.record.scenarioId);
  if (rules === undefined) return refuse("version-mismatch");
  const seats = seatsOf(rules.scenario, stored.record, caller.playerId);
  if (playable) {
    const problem = recordProblem(stored.record, rules.version);
    if (problem !== undefined) return refuse(problem.code);
  }
  return { caller: caller.playerId, host, meta: stored.meta, record: stored.record, scenario: rules.scenario, seats, stored, version: rules.version, viaCode };
}

/** What a mutation decides: a reply with no change, or a change to save and the reply that follows it. */
export type Decision = Reply | { readonly change?: SaveChange; /** Overrides the action's change kind and who it is pushed to (default: everyone watching). */ readonly push?: { readonly kind: ChangeKind; readonly to?: readonly PlayerId[] }; readonly record: GameRecord; readonly reply: (saved: GameRecord) => Promise<Reply> | Reply };

/**
 * Loads the game, lets `decide` judge it, and saves with the version it loaded. On `contention` or
 * `version-conflict` the whole action is redone from a fresh load, up to three saves, then
 * `busy` (a retryable code). No history is loaded: no action here resolves a turn.
 */
export async function mutate(deps: Deps, caller: Caller, ref: Ref, decide: (found: Found) => Promise<Decision> | Decision, kind?: ChangeKind): Promise<Reply> {
  for (let tries = 0; tries < attempts; tries += 1) {
    const found = await findGame(deps, caller, ref, "none", true);
    if (isReply(found)) return found;
    const decision = await decide(found);
    if (isReply(decision)) return decision;
    const saved = await deps.store.saveGame(decision.record, found.record.version, deps.now(), decision.change);
    if (saved.ok) {
      const push: { readonly kind: ChangeKind; readonly to?: readonly PlayerId[] } | undefined = decision.push ?? (kind === undefined ? undefined : { kind });
      if (push !== undefined) await announce(deps, decision.record, push.kind, push.to);
      return await decision.reply(decision.record);
    }
    if (saved.reason === "unknown-game") return refuse("unknown-game");
  }
  return refuse("busy");
}

/** Tells watchers a save landed. Best effort: a failed push never fails the action that was saved. */
async function announce(deps: Deps, record: GameRecord, kind: ChangeKind, to?: readonly PlayerId[]): Promise<void> {
  try {
    await deps.changed?.({ gameId: record.gameId, kind, ...(to === undefined ? {} : { to }), turnNumber: record.state.turnNumber, version: record.version });
  } catch {
    // Clients fetch again on reconnect and on the next change.
  }
}

/**
 * A player who gave up their seat stops watching the game, unless they are still its host or hold
 * another seat. Best effort: a failure leaves the watch, which only ever carried "changed" notices.
 * (A deleted game's watches go with the game: the store's purge removes its connections.)
 */
async function dropWatch(deps: Deps, found: Found, record: GameRecord, playerId: PlayerId): Promise<void> {
  try {
    if (found.meta.hostId === playerId || Object.values(record.seats).some((seat) => seat.kind === "human" && seat.playerId === playerId)) return;
    for (const watcher of await deps.store.listConnections(record.gameId)) if (watcher.playerId === playerId) await deps.store.removeConnection(watcher.connectionId);
  } catch {
    // Left as it was.
  }
}

const bump = (record: GameRecord, patch: Partial<GameRecord>): GameRecord => ({ ...record, ...patch, version: record.version + 1 });
/** The game as the caller sees it, with its deadline as the store holds it. */
async function shape(deps: Deps, found: Found, record: GameRecord): Promise<ReturnType<typeof gameShape>> {
  const due = record.status === "planning" && record.phase === undefined && record.timerMinutes > 0 ? await deps.store.getDeadline(record.gameId) : undefined;
  return gameShape(found.scenario, record, found.meta, found.caller, due?.turnNumber === record.state.turnNumber ? due.at : undefined);
}
const gameReply = (deps: Deps, found: Found) => async (saved: GameRecord): Promise<Reply> => ok({ game: await shape(deps, found, saved) });
const humans = (record: GameRecord): number => playersOf(record.seats).length;

/** A game that is being played: not in its lobby, not paused, not over. */
export function notPlaying(record: GameRecord): Reply | undefined {
  if (record.status === "ended") return refuse("game-ended");
  if (record.phase === "lobby") return refuse("not-started");
  if (record.status === "stopped") return refuse("game-stopped");
  return undefined;
}

export const seatAt = (record: GameRecord, id: string): Seat | undefined => (Object.hasOwn(record.seats, id) ? record.seats[id as FactionId] : undefined);
const hasFaction = (scenario: Scenario, id: string): id is FactionId => scenario.factions.some((faction) => faction.id === id);

export async function createGameAction(deps: Deps, caller: Caller, input: unknown): Promise<Reply> {
  const body = parseBody("CreateGame", input);
  const rules = body === undefined ? undefined : deps.scenarios(body.scenarioId);
  if (body === undefined || rules === undefined) return malformed();
  const { scenario, version } = rules;
  const factionId = body.factionId ?? scenario.factions[0]?.id;
  if (factionId === undefined || !hasFaction(scenario, factionId)) return malformed();
  for (let tries = 0; tries < attempts; tries += 1) {
    const bytes = await deps.entropy();
    if (bytes.length < 64) throw new Error("The entropy source returned fewer than 64 bytes.");
    const gameId = `g-${Buffer.from(bytes.slice(48, 60)).toString("hex")}` as GameId;
    const inviteCode = inviteCodeFrom(await deps.entropy());
    const seats = Object.fromEntries(scenario.factions.map((faction): [FactionId, Seat] => [faction.id, faction.id === factionId ? { kind: "human", playerId: caller.playerId } : { kind: "computer" }]));
    const record: GameRecord = { ...createGame(scenario, { gameId, scenarioVersion: version, seats, timerMinutes: body.timerMinutes }, deps.now(), bytes.slice(0, 32)), phase: "lobby" };
    const made = await deps.store.createGame({ hostId: caller.playerId, inviteCode, record }, deps.now());
    if (made.ok) return ok({ game: gameShape(scenario, record, { createdAt: deps.now(), hostId: caller.playerId, inviteCode, lastTurnAt: deps.now() }, caller.playerId) });
  }
  return refuse("busy");
}

export async function getGame(deps: Deps, caller: Caller, input: unknown): Promise<Reply> {
  const body = parseBody("GetGame", input);
  if (body === undefined) return malformed();
  const found = await findGame(deps, caller, body, "none", false);
  if (isReply(found)) return found;
  if (body.knownVersion === found.record.version) return ok({ unchanged: true, version: found.record.version });
  // A caller who holds several seats names the one it reads as; it must hold it.
  if (body.factionId !== undefined && !found.seats.includes(body.factionId as FactionId)) return refuse("not-your-seat");
  const seat = found.record.phase !== undefined ? undefined : body.factionId !== undefined ? (body.factionId as FactionId) : found.seats.length === 1 ? found.seats[0] : undefined;
  const mine = seat === undefined ? undefined : diplomacyShape(found.record, seat);
  const reports = found.host && found.record.phase === undefined ? hostReports(found.record, found.seats) : [];
  return ok({ game: { ...(await shape(deps, found, found.record)), ...(mine === undefined ? {} : { diplomacy: mine }), ...(seat === undefined ? {} : { chat: chatShape(found.record, seat) }), ...(reports.length === 0 ? {} : { chatReports: reports }) } });
}

export async function listGames(deps: Deps, caller: Caller, input: unknown): Promise<Reply> {
  const body = parseBody("ListGames", input);
  if (body === undefined) return malformed();
  let page;
  try {
    page = await deps.store.listGames(caller.playerId, deps.now(), body.nextToken === undefined ? {} : { nextToken: body.nextToken });
  } catch (error) {
    if (error instanceof StoreError) return malformed();
    throw error;
  }
  const games = await Promise.all(page.items.map(async ({ gameId }) => {
    const found = await findGame(deps, caller, { gameId }, "none", false);
    return isReply(found) ? [] : [await shape(deps, found, found.record)];
  }));
  return ok({ games: games.flat(), ...(page.nextToken === undefined ? {} : { nextToken: page.nextToken }) });
}

/** A lobby becomes a game: open seats are computers, and the first turn opens on fresh entropy. */
export async function startGame(deps: Deps, caller: Caller, input: unknown): Promise<Reply> {
  const body = parseBody("StartGame", input);
  if (body === undefined) return malformed();
  return mutate(deps, caller, body, async (found) => {
    if (!found.host) return refuse("not-host");
    const { record } = found;
    if (record.status === "ended") return refuse("game-ended");
    if (record.phase === undefined && record.status === "planning") return gameReply(deps, found)(record);
    if (record.phase === "lobby") {
      const started = createGame(found.scenario, { gameId: record.gameId, scenarioVersion: found.version, seats: record.seats, timerMinutes: record.timerMinutes }, deps.now(), await planningBytes(deps));
      // Every seat's clock runs with the turn, so what a seat shows agrees with the server's deadline.
      const next = { ...started, clocks: runningClocks(started, deps.now()), version: record.version + 1 };
      return { change: { deadline: deadlineChange(next, deps.now()) }, record: next, reply: gameReply(deps, found) };
    }
    // A game stopped because this server lacks its rules or scenario data cannot be played by this code.
    if (record.stopReason === "needs-version") return refuse("version-mismatch");
    // Resuming would only meet the same limit at the next turn.
    if (record.stopReason === "too-large") return refuse("game-stopped");
    const now = deps.now();
    const resumed = resumeGame(record, now);
    const next = { ...resumed, clocks: runningClocks(resumed, now) };
    return { change: { deadline: deadlineChange(next, now) }, record: next, reply: gameReply(deps, found) };
  }, "status");
}

/** Pause: only while one person holds every human seat, so nobody else loses time. */
export async function stopGame(deps: Deps, caller: Caller, input: unknown): Promise<Reply> {
  const body = parseBody("StopGame", input);
  if (body === undefined) return malformed();
  return mutate(deps, caller, body, (found) => {
    if (!found.host) return refuse("not-host");
    const { record } = found;
    if (record.status === "stopped") return gameReply(deps, found)(record);
    const stopped = notPlaying(record);
    if (stopped !== undefined) return stopped;
    if (humans(record) > 1) return refuse("cannot-pause");
    const now = deps.now();
    const clocks = Object.fromEntries((Object.entries(record.clocks) as [FactionId, SeatClock][]).map(([id, clock]) => [id, pausedClock(clock, now)]));
    const next = bump(record, { clocks, status: "stopped", stopReason: "host" });
    return { change: { deadline: "clear" }, record: next, reply: gameReply(deps, found) };
  }, "status");
}

export async function deleteGame(deps: Deps, caller: Caller, input: unknown): Promise<Reply> {
  const body = parseBody("DeleteGame", input);
  if (body === undefined) return malformed();
  const found = await findGame(deps, caller, body, "none", false);
  if (isReply(found)) return found;
  if (!found.host) return refuse("not-host");
  if (found.record.phase !== "lobby") return refuse("not-lobby");
  await deps.store.deleteGame(found.record.gameId);
  return ok({ gameId: found.record.gameId });
}

/** Takes an open seat of a lobby, for whoever has the invite code (or already belongs). Several seats to one person is a shared device. */
export async function associateSeat(deps: Deps, caller: Caller, input: unknown): Promise<Reply> {
  const body = parseBody("AssociateSeat", input);
  if (body === undefined) return malformed();
  return mutate(deps, caller, body, (found) => {
    const { record } = found;
    if (record.status === "ended") return refuse("game-ended");
    if (record.phase !== "lobby") return refuse("not-lobby");
    if (!hasFaction(found.scenario, body.factionId)) return refuse("unknown-seat");
    const seat = seatAt(record, body.factionId);
    if (seat?.kind === "human") return seat.playerId === found.caller ? gameReply(deps, found)(record) : refuse("seat-taken");
    const next = bump(record, { seats: { ...record.seats, [body.factionId]: { kind: "human", playerId: found.caller } } });
    return { record: next, reply: gameReply(deps, found) };
  }, "seats");
}

/** Gives a seat back to the lobby (it is open again). The holder or the host may. */
export async function disassociateSeat(deps: Deps, caller: Caller, input: unknown): Promise<Reply> {
  const body = parseBody("DisassociateSeat", input);
  if (body === undefined) return malformed();
  return mutate(deps, caller, body, (found) => {
    const { record } = found;
    if (record.status === "ended") return refuse("game-ended");
    if (record.phase !== "lobby") return refuse("not-lobby");
    if (!hasFaction(found.scenario, body.factionId)) return refuse("unknown-seat");
    const seat = seatAt(record, body.factionId);
    if (seat?.kind !== "human") return gameReply(deps, found)(record);
    if (seat.playerId !== found.caller && !found.host) return refuse("not-your-seat");
    const released = seat.playerId;
    const next = bump(record, { seats: { ...record.seats, [body.factionId]: { kind: "computer" } } });
    return { record: next, reply: async (saved) => { await dropWatch(deps, found, saved, released); return gameReply(deps, found)(saved); } };
  }, "seats");
}

/** The service's answer to a seat command, as a decision. */
async function applied(found: Found, deps: Deps, command: PlayerCommand, reply: (saved: GameRecord) => Promise<Reply> | Reply): Promise<Decision> {
  const result = applyCommand(found.scenario, found.record, found.caller, command, deps.now(), unusedEntropy);
  if (!result.ok) return refuse(result.refusal.code);
  // A repeat of something already done changes nothing, and is answered, not saved.
  if (result.record === found.record) return await reply(found.record);
  return { record: result.record, reply };
}

/**
 * Opens a seat for planning. With `reopen: true` it is also how a seat that has sent its orders
 * takes them back ("Change orders"): it works while the turn is unresolved and not past its
 * deadline, and is refused with the codes that already exist (`wrong-turn` once the turn has been
 * played, `deadline-passed` once time is up, `game-stopped`, `game-ended`, `not-your-seat`). The
 * save is the same versioned save as everything else, so it either lands before the turn service
 * resolves (which then finds the turn not ready) or loses to it. When it un-ends the last seat's
 * all-sent state, the same save replaces the due-now deadline row with the turn's own (`deadlineWhenReopened`).
 */
export async function startSeat(deps: Deps, caller: Caller, input: unknown): Promise<Reply> {
  const body = parseBody("StartSeat", input);
  if (body === undefined) return malformed();
  const reopening = body.reopen === true;
  return mutate(deps, caller, body, async (found) => {
    const stopped = notPlaying(found.record);
    if (stopped !== undefined) return stopped;
    const parsed = parseCommand({ factionId: body.factionId, kind: reopening ? "reopen" : "open", turnNumber: body.turnNumber, ...(reopening && body.revision !== undefined ? { revision: body.revision } : {}) });
    if (!parsed.ok) return malformed();
    if (!reopening) return applied(found, deps, parsed.command, gameReply(deps, found));
    const result = applyCommand(found.scenario, found.record, found.caller, parsed.command, deps.now(), unusedEntropy);
    if (!result.ok) return refuse(result.refusal.code);
    // Already open: a repeat of a reopen that landed.
    if (result.record === found.record) return await gameReply(deps, found)(found.record);
    const change = deadlineWhenReopened(found.record, result.record, deps.now());
    if (change === "late") return refuse("deadline-passed");
    // Others were still planning: the stored row is the turn's own, and it may have passed.
    const late = change === undefined ? await afterDeadline(deps, found.record) : undefined;
    if (late !== undefined) return late;
    return { ...(change === undefined ? {} : { change: { deadline: change } }), record: result.record, reply: gameReply(deps, found) };
  }, reopening ? "orders-sent" : undefined);
}

/**
 * End Turn for a seat: the orders of the revision it names become final. This only saves the seat
 * as ended. When that was the last one, the turn service resolves the turn (`deps.resolve`): it
 * alone draws resolution entropy and writes turns, and it is safe against a second caller.
 */
export async function stopSeat(deps: Deps, caller: Caller, input: unknown): Promise<Reply> {
  const body = parseBody("StopSeat", input);
  if (body === undefined) return malformed();
  return mutate(deps, caller, body, async (found) => {
    const { record } = found;
    const stopped = notPlaying(record);
    if (stopped !== undefined) return stopped;
    const seat = seatAt(record, body.factionId);
    const saved = record.orders[body.factionId as FactionId];
    if (seat?.kind !== "human" || seat.playerId !== found.caller || saved === undefined) return refuse("not-your-seat");
    if (body.turnNumber !== record.state.turnNumber) return refuse("wrong-turn");
    if (!saved.ended && body.revision !== saved.revision) return refuse("wrong-revision");
    // A repeat of an End Turn that arrived is already done, but the turn it should have resolved may not be.
    if (saved.ended) return finish(deps, found, record);
    const late = await afterDeadline(deps, record);
    if (late !== undefined) {
      // The deadline row may be the due-now one the LAST seat's save wrote, which a repeat of this seat's own End Turn (it loaded the game
      // just before) must not be refused for: read the game again, and if this seat has ended by now, the repeat is a safe no-op.
      const fresh = await deps.store.loadGame(record.gameId, { now: deps.now(), turns: "none" });
      if (fresh?.record.state.turnNumber === body.turnNumber && fresh.record.orders[body.factionId as FactionId]?.ended === true) return finish(deps, found, fresh.record);
      return late;
    }
    const next = bump(record, { orders: { ...record.orders, [body.factionId]: { ...saved, ended: true } } });
    // The last seat to stop leaves a deadline that is already due, in the same save: if the turn
    // service does not resolve the turn just below (it fails, or this call times out), the one-minute sweep does.
    const due = deadlineWhenSent(next, deps.now());
    const change: SaveChange = due === undefined ? {} : { deadline: due };
    return { change, record: next, reply: (done) => finish(deps, found, done) };
  }, "orders-sent");
}

const everyoneEnded = (record: GameRecord): boolean => (Object.values(record.orders) as (FactionOrders | undefined)[]).every((orders) => orders?.ended === true);

/** Once the turn's stored deadline has passed no more orders are taken, even before the turn service has resolved the turn. */
export async function afterDeadline(deps: Deps, record: GameRecord): Promise<Reply | undefined> {
  // A game with no timer has no deadline to miss (the only row it ever holds is the due-now one the last End Turn writes).
  if (record.timerMinutes === 0) return undefined;
  const due = await deps.store.getDeadline(record.gameId);
  return due !== undefined && due.turnNumber === record.state.turnNumber && due.at <= deps.now() ? refuse("deadline-passed") : undefined;
}

/**
 * The game after an End Turn: first the turn service gets its chance to resolve, then the caller
 * sees what stands. If it fails the player still has succeeded: their turn is ended and a due
 * deadline is stored, so the sweep resolves the turn within a minute.
 */
async function finish(deps: Deps, found: Found, record: GameRecord): Promise<Reply> {
  if (!everyoneEnded(record)) return gameReply(deps, found)(record);
  try {
    await deps.resolve(record.gameId);
  } catch (error) {
    // The player's turn is ended and the sweep will resolve it: they succeed, and the trace goes to the log line.
    return { ...(await gameReply(deps, found)(record)), error: describeError(error) };
  }
  const again = await findGame(deps, { playerId: found.caller }, { gameId: record.gameId }, "none", false);
  return isReply(again) ? again : ok({ game: await shape(deps, again, again.record) });
}

export async function createOrders(deps: Deps, caller: Caller, input: unknown): Promise<Reply> {
  const body = parseBody("CreateOrders", input);
  if (body === undefined) return malformed();
  return mutate(deps, caller, body, async (found) => {
    const stopped = notPlaying(found.record);
    if (stopped !== undefined) return stopped;
    const late = await afterDeadline(deps, found.record);
    if (late !== undefined) return late;
    const parsed = parseCommand({ factionId: body.factionId, kind: "save-orders", orders: body.orders, revision: body.revision, turnNumber: body.turnNumber });
    if (!parsed.ok) return malformed();
    const result = applyCommand(found.scenario, found.record, found.caller, parsed.command, deps.now(), unusedEntropy);
    if (!result.ok) {
      const saved = found.record.orders[body.factionId as FactionId];
      const own = result.refusal.code === "stale-revision" && saved !== undefined && found.seats.includes(body.factionId as FactionId);
      const refusal = refuse(result.refusal.code, result.refusal.code === "bad-orders" ? result.refusal.refusal : undefined);
      return own ? { ...refusal, body: { ...(refusal.body as object), saved: { ended: saved.ended, orders: saved.orders, revision: saved.revision } } } : refusal;
    }
    const orders = (record: GameRecord): Reply => {
      /* v8 ignore next 2 -- a seat that just saved has orders */
      const kept = record.orders[body.factionId as FactionId];
      return ok({ orders: { ended: kept?.ended ?? false, orders: kept?.orders ?? [], revision: kept?.revision ?? 0 } });
    };
    return { record: result.record, reply: orders };
  });
}

/** A seat the caller holds, for a view; the host with no seat sees what is public. */
function viewer(found: Found, factionId: string | undefined): FactionId | undefined | Reply {
  if (factionId === undefined) return found.seats.length === 1 ? found.seats[0] : undefined;
  return found.seats.includes(factionId as FactionId) ? (factionId as FactionId) : refuse("not-your-seat");
}

const pageOfTurns = 10;

export async function getTurn(deps: Deps, caller: Caller, input: unknown): Promise<Reply> {
  const body = parseBody("GetTurn", input);
  if (body === undefined) return malformed();
  const found = await findGame(deps, caller, { gameId: body.gameId }, "none", true);
  if (isReply(found)) return found;
  const stopped = found.record.phase === "lobby" ? refuse("not-started") : undefined;
  if (stopped !== undefined) return stopped;
  const seen = viewer(found, body.factionId);
  if (isReply(seen)) return seen;
  const { record } = found;
  const current = record.state.turnNumber;
  if (body.turnNumber < 1 || body.turnNumber > current) return refuse("wrong-turn");
  if (body.turnNumber === current) return ok({ turn: currentTurn(found.scenario, record, found.caller, seen) });
  const turn = await deps.store.loadTurn(record.gameId, body.turnNumber);
  if (turn === undefined) return refuse("wrong-turn");
  const report = currentTurn(found.scenario, record, found.caller, seen).report;
  return ok({ turn: { ...pastTurn(turn, seen), ...(report?.turnNumber === body.turnNumber ? { report } : {}) } });
}

export async function listTurns(deps: Deps, caller: Caller, input: unknown): Promise<Reply> {
  const body = parseBody("ListTurns", input);
  if (body === undefined) return malformed();
  const found = await findGame(deps, caller, { gameId: body.gameId }, "none", true);
  if (isReply(found)) return found;
  const seen = viewer(found, body.factionId);
  if (isReply(seen)) return seen;
  const from = body.nextToken === undefined ? 1 : Number(Buffer.from(body.nextToken, "base64url").toString("utf8"));
  if (!Number.isSafeInteger(from) || from < 1) return malformed();
  const turns = await deps.store.loadTurns(found.record.gameId, { from, limit: pageOfTurns });
  const next = from + pageOfTurns;
  return ok({ turns: turns.map((turn) => pastTurn(turn, seen)), ...(found.stored.turnCount >= next ? { nextToken: Buffer.from(String(next), "utf8").toString("base64url") } : {}) });
}

/** A player asks the host to hand them a computer seat of a game in play. */
export async function requestSeat(deps: Deps, caller: Caller, input: unknown): Promise<Reply> {
  const body = parseBody("RequestSeat", input);
  if (body === undefined) return malformed();
  return mutate(deps, caller, body, (found) => {
    const { record } = found;
    if (record.status === "ended") return refuse("game-ended");
    if (record.phase === "lobby") return refuse("in-lobby");
    if (!hasFaction(found.scenario, body.factionId)) return refuse("unknown-seat");
    if (seatAt(record, body.factionId)?.kind !== "computer") return refuse("seat-taken");
    const pending = (record.seatRequests ?? []).find((request) => request.factionId === body.factionId);
    if (pending !== undefined) return pending.playerId === found.caller ? gameReply(deps, found)(record) : refuse("request-pending");
    return { record: bump(record, { seatRequests: [...(record.seatRequests ?? []), { factionId: body.factionId, playerId: found.caller }] }), reply: gameReply(deps, found) };
  }, "seats");
}

/** The host answers a request: the player takes the seat from the computer, or the request is dropped. */
export async function approveSeat(deps: Deps, caller: Caller, input: unknown): Promise<Reply> {
  const body = parseBody("ApproveSeat", input);
  if (body === undefined) return malformed();
  return mutate(deps, caller, body, async (found) => {
    if (!found.host) return refuse("not-host");
    const { record } = found;
    if (record.status === "ended") return refuse("game-ended");
    if (!hasFaction(found.scenario, body.factionId)) return refuse("unknown-seat");
    const requests = record.seatRequests ?? [];
    const request = requests.find((item) => item.factionId === body.factionId);
    if (request === undefined) return refuse("no-request");
    const remaining = requests.filter((item) => item !== request);
    if (body.approve === false) return { record: bump(record, { seatRequests: remaining }), reply: gameReply(deps, found) };
    // A request is only ever made for a computer seat, and approving it is the only way that seat changes hands.
    // A turn everyone has ended, or whose deadline has passed, has nothing left to plan.
    if (record.status === "planning" && everyoneEnded(record)) return refuse("turn-ended");
    const late = await afterDeadline(deps, record);
    if (late !== undefined) return late;
    const now = deps.now();
    const due = record.status === "planning" ? await deps.store.getDeadline(record.gameId) : undefined;
    const left = due !== undefined && due.turnNumber === record.state.turnNumber ? due.at - now : undefined;
    const seats = { ...record.seats, [body.factionId]: { kind: "human" as const, playerId: request.playerId } };
    // The computer's orders for this turn stay as the starting draft, open for the new holder to change.
    const kept = record.orders[body.factionId];
    // Revision zero: taking the seat is not yet acting (a game nobody plays still counts as idle).
    /* v8 ignore next -- a computer seat always has orders */
    const orders = { ...record.orders, [body.factionId]: { ended: false, orders: kept?.orders ?? [], revision: 0 } };
    const running = record.status === "planning" && playersOf(seats).length > 1;
    const base: SeatClock = { budgetMs: planningBudgetMs(record.timerMinutes, record.state.turnNumber), spentMs: 0 };
    // The new holder has the time left until the game's stored deadline: nobody's turn is extended.
    const theirs: SeatClock = running && left !== undefined ? { budgetMs: left, runningSince: now, spentMs: 0 } : running ? { ...base, runningSince: now } : base;
    const clocks: GameRecord["clocks"] = record.timerMinutes === 0 ? record.clocks : {
      ...Object.fromEntries((Object.entries(record.clocks) as [FactionId, SeatClock][]).map(([id, clock]) => [id, running ? runningClock(clock, now) : clock])),
      [body.factionId]: theirs
    };
    const next = bump(record, { clocks, orders, seatRequests: remaining, seats });
    return { record: next, reply: gameReply(deps, found) };
  }, "seats");
}
