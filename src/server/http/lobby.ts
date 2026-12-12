import * as online from "../../main/game/online";
import type { GameId, GameRecord, PlayerId } from "../../main/game/types";
import type { Job } from "../store/port";
import type { ParsedRequest } from "./request";
import { describeError } from "./error";
import { inviteCodeFrom } from "./invite";
import { dueOf, findGame, gameReply, mutate, planningBytes, type Decision, type Found } from "./load";
import { isReply, ok, refuse } from "./reply";
import type { Caller, Deps, Reply } from "./types";
import { deadlineChange, gameShape } from "./view";

/**
 * The lobby and the host's actions: making a game, its seats, starting, pausing and deleting it,
 * and handing a computer seat to a person mid-game. The rules are the game service's
 * (`game/online.ts`); this loads the game, asks, saves and answers.
 */

/** The service's answer as a decision: refused, a repeat (answered, not saved), or a change to save. */
export function decided(
  found: Found,
  result: online.OnlineResult,
  reply: (saved: GameRecord) => Promise<Reply> | Reply,
  extra: Omit<Exclude<Decision, Reply>, "record" | "reply"> = {}
): Promise<Reply> | Reply | Decision {
  if (!result.ok) return refuse(result.refusal.code);
  if (result.record === found.record) return reply(found.record);
  return { ...extra, record: result.record, reply };
}

const attempts = 3;

/**
 * Makes a game and answers at once: the record is stored as "setting-up" (the starting board, no
 * turn opened) with its `JOB#setup` item in the same step, and the worker opens the first turn
 * (`worker/setupGame`), then pushes `game-ready`. The reply is `{ game, gameId, status }` with
 * status SETTING_UP; the client waits for the push, or polls GetGame. Only the scenario's rules are
 * read here (cached after the first call): no computer plans in the request.
 */
export async function createGame(deps: Deps, caller: Caller, body: ParsedRequest<"CreateGame">): Promise<Reply> {
  const loading = deps.now();
  const rules = deps.scenarios(body.scenarioId);
  const scenarioMs = deps.now() - loading;
  if (rules === undefined) return refuse("malformed");
  for (let tries = 0; tries < attempts; tries += 1) {
    const bytes = await deps.entropy();
    if (bytes.length < 64) throw new Error("The entropy source returned fewer than 64 bytes.");
    const lobby = {
      gameId: `g-${Buffer.from(bytes.slice(48, 60)).toString("hex")}` as GameId,
      hostId: caller.playerId,
      ...(body.factionId === undefined ? {} : { hostSeat: body.factionId }),
      scenarioVersion: rules.version,
      timerMinutes: body.timerMinutes
    };
    const record = online.pendingLobby(rules.scenario, lobby);
    if (record === undefined) return refuse("malformed");
    const inviteCode = inviteCodeFrom(await deps.entropy());
    const job = { gameId: record.gameId, kind: "setup" } as const;
    const storing = deps.now();
    const made = await deps.store.createGame({ hostId: caller.playerId, inviteCode, job, record }, deps.now());
    if (made.ok) {
      const steps = { scenario: scenarioMs, store: deps.now() - storing };
      const error = await jobError(deps, job);
      const meta = { createdAt: deps.now(), hostId: caller.playerId, inviteCode, lastTurnAt: deps.now() };
      const game = gameShape(rules.scenario, record, meta, caller.playerId);
      return {
        ...ok({ game, gameId: record.gameId, status: game.status }),
        detail: { retries: tries, steps },
        ...(error === undefined ? {} : { error })
      };
    }
  }
  return refuse("busy");
}

/** Tells the platform a job's item is stored. A failure is the log line's, never the player's: the item stands. */
export async function jobError(deps: Deps, job: Job): Promise<string | undefined> {
  try {
    await deps.startJob?.(job);
    return undefined;
  } catch (error) {
    return `job not started: ${describeError(error)}`;
  }
}

/**
 * A lobby becomes a game (open seats are computers, the first turn opens on fresh entropy); a
 * paused game resumes. Starting a lobby plans every computer seat, so the request only saves it as
 * "setting-up" with a `JOB#setup` item and answers at once; the worker starts it
 * (`worker/setupGame`) and pushes `game-ready`, as for a new game.
 */
export async function startGame(deps: Deps, caller: Caller, body: ParsedRequest<"StartGame">): Promise<Reply> {
  const reply = await mutate(
    deps,
    caller,
    body,
    async (found) => {
      if (found.record.phase === "lobby") {
        const job = { gameId: found.record.gameId, kind: "setup" } as const;
        const answer = async (saved: GameRecord): Promise<Reply> => {
          const error = await jobError(deps, job);
          const reply = await gameReply(deps, found)(saved);
          return error === undefined ? reply : { ...reply, error };
        };
        return decided(found, online.pendingStart(found.record, found.actor), answer, { change: { job } });
      }
      const start = { now: deps.now(), planning: await planningBytes(deps), scenarioVersion: found.version };
      const result = online.startGame(found.scenario, found.record, found.actor, start);
      const change = result.ok ? { deadline: deadlineChange(result.record, start.now) } : {};
      return decided(found, result, gameReply(deps, found), { change });
    },
    "status"
  );
  if ((reply.body as { code?: string }).code !== "setting-up") return reply;
  // A second Start (a retry) while the first is still being started is a repeat: the game as it stands.
  const found = await findGame(deps, caller, body, "show");
  if (isReply(found)) return found;
  return found.actor.host && found.record.phase === undefined ? gameReply(deps, found)(found.record) : reply;
}

/** Pause: only while one person holds every human seat, so nobody else loses time. */
export function stopGame(deps: Deps, caller: Caller, body: ParsedRequest<"StopGame">): Promise<Reply> {
  return mutate(
    deps,
    caller,
    body,
    (found) =>
      decided(found, online.pauseGame(found.record, found.actor, deps.now()), gameReply(deps, found), {
        change: { deadline: "clear" }
      }),
    "status"
  );
}

export async function deleteGame(deps: Deps, caller: Caller, body: ParsedRequest<"DeleteGame">): Promise<Reply> {
  const found = await findGame(deps, caller, body, "show");
  if (isReply(found)) return found;
  if (!found.actor.host) return refuse("not-host");
  // A game the server gave up on may go too: nobody can play it.
  if (found.record.phase !== "lobby" && found.record.status !== "stuck") return refuse("not-lobby");
  await deps.store.deleteGame(found.record.gameId);
  return ok({ gameId: found.record.gameId });
}

/** Takes an open seat of a lobby, for whoever has the invite code (or already belongs). */
export function associateSeat(deps: Deps, caller: Caller, body: ParsedRequest<"AssociateSeat">): Promise<Reply> {
  return mutate(
    deps,
    caller,
    body,
    (found) =>
      decided(
        found,
        online.takeSeat(found.scenario, found.record, found.actor, body.factionId, { move: body.move === true }),
        gameReply(deps, found)
      ),
    "seats"
  );
}

/** A person marks every side they hold in a lobby as ready, or takes it back. */
export function readySeat(deps: Deps, caller: Caller, body: ParsedRequest<"ReadySeat">): Promise<Reply> {
  return mutate(
    deps,
    caller,
    body,
    (found) =>
      decided(found, online.setReady(found.scenario, found.record, found.actor, body.ready), gameReply(deps, found)),
    "seats"
  );
}

/** Gives a seat back to the lobby (it is open again). The holder or the host may. */
export function disassociateSeat(deps: Deps, caller: Caller, body: ParsedRequest<"DisassociateSeat">): Promise<Reply> {
  return mutate(
    deps,
    caller,
    body,
    (found) => {
      const seat = online.seatAt(found.record, body.factionId);
      const result = online.leaveSeat(found.scenario, found.record, found.actor, body.factionId);
      return decided(found, result, async (saved) => {
        const error = seat?.kind === "human" ? await dropWatch(deps, found, saved, seat.playerId) : undefined;
        const reply = await gameReply(deps, found)(saved);
        return error === undefined ? reply : { ...reply, error };
      });
    },
    "seats"
  );
}

/**
 * A player who gave up their seat stops watching the game, unless they are still its host or hold
 * another seat. A failure leaves the watch, which only ever carried "changed" notices; its error
 * goes to the action's log line. (A deleted game's watches go with the game.)
 */
async function dropWatch(
  deps: Deps,
  found: Found,
  record: GameRecord,
  playerId: PlayerId
): Promise<string | undefined> {
  const stays =
    found.meta.hostId === playerId ||
    Object.values(record.seats).some((seat) => seat.kind === "human" && seat.playerId === playerId);
  if (stays) return undefined;
  try {
    for (const watcher of await deps.store.listConnections(record.gameId))
      if (watcher.playerId === playerId) await deps.store.removeConnection(watcher.connectionId);
    return undefined;
  } catch (error) {
    return `watch not dropped: ${describeError(error)}`;
  }
}

/** A player asks the host to hand them a computer seat of a game in play. */
export function requestSeat(deps: Deps, caller: Caller, body: ParsedRequest<"RequestSeat">): Promise<Reply> {
  return mutate(
    deps,
    caller,
    body,
    (found) =>
      decided(
        found,
        online.requestSeat(found.scenario, found.record, found.actor, body.factionId),
        gameReply(deps, found)
      ),
    "seats"
  );
}

/** The host answers a request: the player takes the seat from the computer, or the request is dropped. */
export function approveSeat(deps: Deps, caller: Caller, body: ParsedRequest<"ApproveSeat">): Promise<Reply> {
  return mutate(
    deps,
    caller,
    body,
    async (found) => {
      const answer = { approve: body.approve !== false, factionId: body.factionId };
      // The stored deadline matters only to the host's approval: nobody else's call reads it.
      const due = found.actor.host && answer.approve ? await dueOf(deps, found.record) : undefined;
      const moment = { due, now: deps.now() };
      const result = online.answerSeatRequest(found.scenario, found.record, found.actor, answer, moment);
      return decided(found, result, gameReply(deps, found));
    },
    "seats"
  );
}
