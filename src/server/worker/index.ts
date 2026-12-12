import type { GameId } from "../../main/game/types";
import type { JobWork } from "../app/ports";
import type { Job } from "../store/port";
import { failJob, type UnreadJob } from "./fail";
import { resolveTurn } from "./resolveTurn";
import { setupGame } from "./setupGame";
import type { WorkerDeps, WorkerEvent, WorkerResult } from "./types";

export { failedRunsAllowed, failJob, failureRepeats, failureText, failureType, type UnreadJob } from "./fail";
export { resolveTurn } from "./resolveTurn";
export { setupGame } from "./setupGame";
export { WorkerBusy, type WorkerDeps, type WorkerEvent, type WorkerResult } from "./types";

const plainId = /^[A-Za-z0-9_-]{1,120}$/u;

/** The job an event names, or nothing for an event that names none (a game id that is not one, a resolve without its turn). */
export function jobOfEvent(event: Partial<WorkerEvent>): Job | undefined {
  if (typeof event.gameId !== "string" || !plainId.test(event.gameId)) return undefined;
  const gameId = event.gameId as GameId;
  const turnNumber = event.turnNumber;
  const turn = typeof turnNumber === "number" && Number.isSafeInteger(turnNumber) && turnNumber > 0;
  if (event.kind === "setup") return { gameId, kind: "setup" };
  if (event.kind === "resolve" && turn) return { gameId, kind: "resolve", turnNumber };
  return undefined;
}

/**
 * The job a fail event gave up on: a resolve's carries its turn. One with no turn is either a
 * setup's or one whose item the state machine could not read (it may be either kind): it is
 * "unread", and `failJob` decides from the game's state.
 */
export function failedJobOf(event: Partial<WorkerEvent>): Job | UnreadJob | undefined {
  if (typeof event.gameId !== "string" || !plainId.test(event.gameId)) return undefined;
  const gameId = event.gameId as GameId;
  const named = jobOfEvent({ ...event, kind: "resolve" });
  return named ?? (event.turnNumber === undefined ? { gameId, kind: "unread" } : undefined);
}

/** One job, done. */
export function runJob(deps: WorkerDeps, job: Job): Promise<WorkerResult> {
  return job.kind === "setup" ? setupGame(deps, job.gameId) : resolveTurn(deps, job.gameId, job.turnNumber);
}

/**
 * The worker Lambda's one call: `setup` and `resolve` do the job, `fail` gives up on it. An event
 * that names no job is refused (it throws, and nothing is touched).
 */
export async function runWorker(deps: WorkerDeps, event: WorkerEvent): Promise<WorkerResult> {
  const job = event.kind === "fail" ? failedJobOf(event) : jobOfEvent(event);
  if (job === undefined) throw new Error("The worker was given an event that names no job.");
  return event.kind === "fail" || job.kind === "unread" ? failJob(deps, job, event.error) : runJob(deps, job);
}

/** The worker as the job runner of a platform calls it. */
export const jobWork = (deps: WorkerDeps): JobWork => ({
  fail: (job, error) => failJob(deps, job, error),
  run: (job) => runJob(deps, job)
});
