import type { ParsedRequest } from "../../main/game/api";
import { parseCommand } from "../../main/game/commandSchema";
import { endSeatTurn, everyoneEnded, hasEnded, notPlaying } from "../../main/game/online";
import { applyCommand } from "../../main/game/service";
import type { FactionOrders, GameRecord } from "../../main/game/types";
import { deadlineWhenReopened, deadlineWhenSent } from "../turn";
import { describeError } from "./error";
import { findGame, gameReply, lateFor, mutate, shapeFor, unusedEntropy, type Decision, type Found } from "./load";
import { decided } from "./lobby";
import { isReply, ok, refuse } from "./reply";
import type { Caller, Deps, Reply } from "./types";

/**
 * Planning a turn: opening a seat (or taking its End Turn back), saving orders and ending the
 * turn. Turn resolution is the turn service's: `StopSeat` only saves the seat as ended, and the
 * last one to stop leaves a due-now deadline in the same save, so the sweep resolves the turn if
 * the inline attempt does not. Every save that changes who is planning states the game's deadline.
 */

/** Refused why nobody may play the game now, else nothing. */
const playing = (record: GameRecord): Reply | undefined => {
  const stopped = notPlaying(record);
  return stopped === undefined ? undefined : refuse(stopped.code);
};

/**
 * Opens a seat for planning. With `reopen: true` it is also how a seat that has sent its orders
 * takes them back ("Change orders"): it works while the turn is unresolved and not past its
 * deadline. The save either lands before the turn service resolves (which then finds the turn not
 * ready) or loses to it. When it un-ends the last seat's all-sent state, the same save replaces the
 * due-now deadline row with the turn's own (`deadlineWhenReopened`).
 */
export function startSeat(deps: Deps, caller: Caller, body: ParsedRequest<"StartSeat">): Promise<Reply> {
  const reopening = body.reopen === true;
  const command = {
    factionId: body.factionId,
    kind: reopening ? "reopen" : "open",
    turnNumber: body.turnNumber,
    ...(reopening && body.revision !== undefined ? { revision: body.revision } : {})
  };
  return mutate(
    deps,
    caller,
    body,
    async (found) => {
      const stopped = playing(found.record);
      if (stopped !== undefined) return stopped;
      const parsed = parseCommand(command);
      if (!parsed.ok) return refuse("malformed");
      const result = applyCommand(
        found.scenario,
        found.record,
        found.actor.playerId,
        parsed.command,
        deps.now(),
        unusedEntropy
      );
      if (!result.ok) return refuse(result.refusal.code);
      if (!reopening || result.record === found.record) return decided(found, result, gameReply(deps, found));
      return reopened(deps, found, result.record);
    },
    reopening ? "orders-sent" : undefined
  );
}

/** A reopen the service took: refused if the turn's time is up, else saved with the deadline it brings back. */
async function reopened(deps: Deps, found: Found, record: GameRecord): Promise<Decision> {
  const change = deadlineWhenReopened(found.record, record, deps.now());
  if (change === "late") return refuse("deadline-passed");
  // Others were still planning: the stored row is the turn's own, and it may have passed.
  const late = change === undefined ? await lateFor(deps, found.record) : undefined;
  if (late !== undefined) return late;
  return { ...(change === undefined ? {} : { change: { deadline: change } }), record, reply: gameReply(deps, found) };
}

/**
 * End Turn for a seat: the orders of the revision it names become final. When that was the last
 * seat, the turn service resolves the turn (`deps.resolve`): it alone draws resolution entropy and
 * writes turns, and it is safe against a second caller.
 */
export function stopSeat(deps: Deps, caller: Caller, body: ParsedRequest<"StopSeat">): Promise<Reply> {
  return mutate(
    deps,
    caller,
    body,
    async (found): Promise<Decision> => {
      const result = endSeatTurn(found.record, found.actor, body);
      if (!result.ok) return refuse(result.refusal.code);
      // A repeat of an End Turn that arrived is already done, but the turn it should have resolved may not be.
      if (result.record === found.record) return finish(deps, found, found.record);
      const late = await lateFor(deps, found.record);
      if (late !== undefined) return (await lateRepeat(deps, found, body)) ?? late;
      // The last seat to stop leaves a deadline that is already due, in the same save.
      const due = deadlineWhenSent(result.record, deps.now());
      return {
        change: due === undefined ? {} : { deadline: due },
        record: result.record,
        reply: (done) => finish(deps, found, done)
      };
    },
    "orders-sent"
  );
}

/**
 * The deadline row may be the due-now one the LAST seat's save wrote, which a repeat of this
 * seat's own End Turn (it loaded the game just before) must not be refused for: read the game
 * again, and if this seat has ended by now, the repeat is a safe no-op.
 */
async function lateRepeat(deps: Deps, found: Found, body: ParsedRequest<"StopSeat">): Promise<Reply | undefined> {
  const fresh = await deps.store.loadGame(found.record.gameId, { now: deps.now(), turns: "none" });
  return fresh !== undefined && hasEnded(fresh.record, body) ? await finish(deps, found, fresh.record) : undefined;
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
    // The trace goes to the log line.
    return { ...(await gameReply(deps, found)(record)), error: describeError(error) };
  }
  const again = await findGame(deps, { playerId: found.actor.playerId }, { gameId: record.gameId }, "show");
  return isReply(again) ? again : ok({ game: await shapeFor(deps, again, again.record) });
}

/** The seat's saved orders, as a reply carries them. */
const ordersOf = (saved: FactionOrders | undefined): FactionOrders => ({
  ended: saved?.ended ?? false,
  orders: saved?.orders ?? [],
  revision: saved?.revision ?? 0
});

export function createOrders(deps: Deps, caller: Caller, body: ParsedRequest<"CreateOrders">): Promise<Reply> {
  const command = { ...body, kind: "save-orders" };
  return mutate(deps, caller, body, async (found): Promise<Decision> => {
    const stopped = playing(found.record) ?? (await lateFor(deps, found.record));
    if (stopped !== undefined) return stopped;
    const parsed = parseCommand(command);
    if (!parsed.ok) return refuse("malformed");
    const result = applyCommand(
      found.scenario,
      found.record,
      found.actor.playerId,
      parsed.command,
      deps.now(),
      unusedEntropy
    );
    if (!result.ok) return ordersRefused(found, body, result.refusal);
    return { record: result.record, reply: (saved) => ok({ orders: ordersOf(saved.orders[body.factionId]) }) };
  });
}

/** A save refused. A stale revision from the seat's own holder carries what the server holds, so the client can tell its own retry from another device. */
function ordersRefused(
  found: Found,
  body: ParsedRequest<"CreateOrders">,
  refusal: Extract<ReturnType<typeof applyCommand>, { ok: false }>["refusal"]
): Reply {
  const reply = refuse(refusal.code, refusal.code === "bad-orders" ? refusal.refusal : undefined);
  const saved = found.record.orders[body.factionId];
  if (refusal.code !== "stale-revision" || saved === undefined || !found.seats.includes(body.factionId)) return reply;
  return { ...reply, body: { ...(reply.body as object), saved: ordersOf(saved) } };
}
