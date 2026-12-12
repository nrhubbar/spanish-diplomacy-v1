import type { GameId } from "../../main/game/types";
import { resolveTurn, type ResolveResult, type TurnDeps } from "./resolve";

export {
  type CommittedTurn,
  deadlineWhenReopened,
  deadlineWhenSent,
  type LogLine,
  type ResolveOptions,
  type ResolveOutcome,
  type ResolveReason,
  type ResolveResult,
  plannedCounts,
  resolveTurn,
  type TurnDeps
} from "./resolve";
export { sweepDeadlines, type SweepResult } from "./sweep";

/**
 * THE TURN SERVICE'S CONTRACT. No request resolves a turn: the StopSeat that leaves every seat
 * ended saves a `JOB#resolve#<n>` item with its save, and the sweep writes one for a turn past its
 * deadline. The worker (`worker/resolveTurn.ts`, run by the job state machine on AWS and by the local
 * platform's job runner here) then calls `resolveTurn(deps, gameId, reason, { turnNumber })`, which
 * wraps the same steps as:
 *
 *     const result = await resolveIfReady(deps, gameId);
 *
 * - It resolves the game's current turn only if every seat has ended its turn (computers always
 *   have); otherwise it returns `{ outcome: "not-ready", resolved: 0 }` and changes nothing.
 * - It is idempotent and race-safe: with a second caller (a retry, the deadline sweeper, another
 *   player's StopSeat) exactly one resolution commits; the others return "already-resolved" or
 *   "not-ready". The caller never needs a lock and never decides who wins.
 * - NEVER STALL: the save that leaves every seat ended must also write the sweep's row:
 *   `saveGame(record, version, now, { deadline: deadlineWhenSent(record, now) })` (it returns
 *   `undefined` while someone is still planning: then pass nothing). If the job then never runs or
 *   throws, the next sweep (one minute) finds the row and asks for the job again. The turn service
 *   writes the same row itself for games of computers, on every save.
 * - A stopped game (status "stopped": idle, or "needs-version") does not resolve and has its row
 *   cleared. `resumeGame(record, now)` in the game service restarts it (idle count back to zero);
 *   the host's StartGame saves that with `deadline: turnDeadline(...)` from `game/clock.ts`.
 * - A game stops itself after three turns in a row in which no human saved orders or ended their
 *   turn (`stopReason: "idle"`). A game this build cannot play (other rules or scenario data, or an
 *   unknown scenario) is stopped with `stopReason: "needs-version"` (and a turn too large for the store, `"too-large"`); versioned scenario storage is deferred.
 * - If the process dies between a commit and `afterCommit`, that push is lost; nothing repeats.
 *   Clients fetch the game again on reconnect and on the next change.
 * - Entropy is fetched here (`deps.entropy`), not by the caller: the handler's own save must NOT
 *   run the resolution (`applyCommand` resolves inline when the last seat ends, so the handler must
 *   either save the End Turn without resolving, or accept that it resolved and skip this call).
 * - It never throws for a lost race. A thrown error is a store or entropy failure: nothing was
 *   committed, and the deadline sweeper (or the next StopSeat) will try again.
 * - After a commit, `deps.afterCommit` (socket push, notifications) runs; its failure is logged
 *   and does not undo the turn. The handler should push its own view as usual: `result.outcome ===
 *   "resolved"` says the game moved.
 * - Nothing in the result is secret: no entropy, no orders.
 */
export function resolveIfReady(deps: TurnDeps, gameId: GameId): Promise<ResolveResult> {
  return resolveTurn(deps, gameId, "all-sent");
}
