import { everyoneEnded } from "../../main/game/online";
import type { GameId, GameRecord } from "../../main/game/types";
import type { Job } from "../store/port";
import { jobSortKey } from "../store/table";
import { tell } from "./notify";
import type { WorkerDeps, WorkerResult } from "./types";

const attempts = 3;

/**
 * What the failure said, on one line and short. The state machine's Catch hands over a Lambda
 * error as JSON (`errorType`, `errorMessage`, a stack trace): only the first two are kept.
 */
export function failureText(error: string | undefined): string {
  if (error === undefined || error.trim() === "") return "unknown";
  let text = error;
  try {
    const parsed = JSON.parse(error) as { errorMessage?: unknown; errorType?: unknown };
    const type = typeof parsed.errorType === "string" ? parsed.errorType : undefined;
    const message = typeof parsed.errorMessage === "string" ? parsed.errorMessage : undefined;
    if (type !== undefined || message !== undefined) text = `${type ?? "Error"}: ${message ?? ""}`;
  } catch {
    // Plain text: kept as it is.
  }
  return text.replaceAll(/\s+/gu, " ").trim().slice(0, 300);
}

/**
 * A failed job the state machine could not name: its item could not be read, so it may have been
 * either kind, on any game. Sent as a fail event with no turn.
 */
export interface UnreadJob {
  readonly gameId: GameId;
  readonly kind: "unread";
}

/** A turn the players are done with (every seat ended it), waiting only on the server. */
const waitingOnServer = (record: GameRecord): boolean =>
  record.status === "planning" && record.phase === undefined && everyoneEnded(record);

/**
 * The game is still where the failed job left it, so nothing but the server can move it on: still
 * being set up, or still planning that very turn. For an unread job, only a game being set up or a
 * turn every seat has ended counts: a game still waiting on its players is not stuck (their End Turn,
 * or the deadline's sweep, asks for a new job), so it is left playing and the failure only logged.
 */
const stillWaiting = (record: GameRecord, job: Job | UnreadJob): boolean =>
  job.kind === "setup"
    ? record.status === "setting-up"
    : job.kind === "unread"
      ? record.status === "setting-up" || waitingOnServer(record)
      : record.status === "planning" && record.phase === undefined && record.state.turnNumber === job.turnNumber;

/** Runs of one job that may fail, each for a failure that may pass, before the game is marked stuck. */
export const failedRunsAllowed = 3;

/** The failure's type: the Lambda error's `errorType`, or the name before a plain text's first colon. */
export function failureType(error: string | undefined): string | undefined {
  if (error === undefined) return undefined;
  try {
    const parsed = JSON.parse(error) as { errorType?: unknown } | null;
    if (typeof parsed?.errorType === "string") return parsed.errorType;
  } catch {
    // Plain text: its name, if it starts with one.
  }
  return /^([A-Za-z][\w.]*):/u.exec(error.trim())?.[1];
}

/**
 * A failure every run will meet again: the code is wrong (a type or reference error) or the
 * runtime cannot run it. Anything else (a store that stayed busy, throttling, a timeout, a service
 * hiccup) may pass, and the job is asked for again, up to `failedRunsAllowed` runs.
 */
export function failureRepeats(error: string | undefined): boolean {
  const type = failureType(error);
  return (
    type !== undefined &&
    (["RangeError", "ReferenceError", "SyntaxError", "TypeError"].includes(type) || type.startsWith("Runtime."))
  );
}

/**
 * The state machine gave up on a job after every retry. A failure that may pass (`failureRepeats`
 * says no) is counted on the game (`jobFailures`) and the job asked for again: a turn gets a
 * deadline due now, so the sweep asks within a minute; a setup is asked for at once. A failure that
 * will repeat, or the last allowed run, marks the game `stuck` (it takes no more actions, and
 * leaves the sweep), and the game's watchers are told. A job that someone else already got past
 * (the game was set up, the turn resolved, the game deleted) is not held against the game. The
 * job's item goes either way. Idempotent. Logged at error level, as the job's own action
 * (`ResolveTurn`, or `SetupGame` for a game being set up) with `failed: true`; `outcome` is
 * `stuck`, `busy` (asked again), `moved-on` or `unknown-game`.
 */
export async function failJob(
  deps: WorkerDeps,
  job: Job | UnreadJob,
  error: string | undefined
): Promise<WorkerResult> {
  const { turn } = deps;
  const key = job.kind === "unread" ? undefined : jobSortKey(job);
  let outcome = "unknown-game";
  let settingUp = job.kind === "setup";
  for (let tries = 0; tries < attempts; tries += 1) {
    const stored = await turn.store.loadGame(job.gameId, { now: turn.now(), turns: "none" });
    if (stored === undefined) break;
    const { record } = stored;
    settingUp ||= record.status === "setting-up";
    if (!stillWaiting(record, job)) {
      outcome = "moved-on";
      break;
    }
    const runs = key !== undefined && record.jobFailures?.job === key ? record.jobFailures.count + 1 : 1;
    const again = key !== undefined && !failureRepeats(error) && runs < failedRunsAllowed;
    const next: GameRecord = again
      ? { ...record, jobFailures: { count: runs, job: key }, version: record.version + 1 }
      : { ...record, status: "stuck", version: record.version + 1 };
    const change = !again
      ? { deadline: "clear" as const }
      : job.kind === "resolve"
        ? { deadline: { at: turn.now(), turnNumber: job.turnNumber } }
        : {};
    const saved = await turn.store.saveGame(next, record.version, turn.now(), change);
    if (saved.ok) {
      outcome = again ? "busy" : "stuck";
      if (!again) await tell(deps, next, "status");
      break;
    }
    outcome = saved.reason === "unknown-game" ? "unknown-game" : "busy";
    if (saved.reason === "unknown-game") break;
  }
  // An unread job may be the game's setup: its item goes (a resolve's, if that is what it was, is not known).
  await turn.store.deleteJob(job.kind === "unread" ? { gameId: job.gameId, kind: "setup" } : job);
  // A setup to try again is asked for now; a turn's deadline brings the sweep.
  if (outcome === "busy" && job.kind === "setup" && (await turn.store.requestJob(job, turn.now()))) deps.again?.(job);
  deps.log(
    {
      action: settingUp ? "SetupGame" : "ResolveTurn",
      error: failureText(error),
      failed: true,
      gameId: job.gameId,
      job: job.kind,
      outcome,
      stage: turn.stage,
      time: new Date(turn.now()).toISOString(),
      ...(job.kind === "resolve" ? { turn: job.turnNumber } : {})
    },
    "error"
  );
  return {
    gameId: job.gameId,
    kind: "fail",
    outcome,
    ...(job.kind === "resolve" ? { turnNumber: job.turnNumber } : {})
  };
}
