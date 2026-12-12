import type { GameId } from "../../main/game/types";
import type { GameStore, Job } from "../store/port";
import { sweepDeadlines, type SweepResult } from "../turn";
import type { Log } from "./ports";

/**
 * The turn service's wake-up: woken by a clock (the sweep) and, optionally, by a call naming a
 * game: `{ gameId }`. It resolves nothing itself: for every game whose deadline has passed (and the
 * named game's current turn) it writes a resolve job, which the worker runs (`src/server/worker`).
 * An early, late or repeated wake-up is safe: every job is idempotent.
 *
 * Why a sweep and not one schedule per deadline: ten games cost one cheap indexed read a
 * minute, nothing has to be created or deleted on every turn (so no
 * schedule can be left behind or missed by a crash between the save and the schedule call), and
 * a deadline is at most a minute late, which matters little for 10-minute timers and not at all
 * for 24 hours. Revisit with a scheduler if the minute ever matters.
 */
export interface TurnEvent {
  readonly source?: string;
  readonly gameId?: string;
}

export interface TurnSummary {
  /** The games whose job could not be written, with the error's name. A summary with any is thrown (`SweepFailed`), never returned. */
  readonly failed: SweepResult["failed"];
  /** Resolve jobs written. */
  readonly requested: number;
  readonly swept: number;
}

export interface SweepDeps {
  readonly log: Log;
  readonly now: () => number;
  readonly stage: string;
  /** Tells the platform a job's item was written. */
  readonly started: (job: Job) => void;
  readonly store: GameStore;
}

/** A sweep in which some game failed. It fails the call, so the platform retries it (Lambda: twice, then dead-letters it, and the errors alarm sees it). */
export class SweepFailed extends Error {
  readonly summary: TurnSummary;

  constructor(summary: TurnSummary) {
    const games = summary.failed.map((failure) => `${failure.gameId}:${failure.error}`).join(",");
    super(`${String(summary.failed.length)} game(s) failed: ${games}`);
    this.name = "SweepFailed";
    this.summary = summary;
  }
}

export function createSweep(deps: SweepDeps, sweepLimit = 50): (event: TurnEvent) => Promise<TurnSummary> {
  /** The named game's current turn, if it is being played. */
  async function named(gameId: GameId): Promise<Job | undefined> {
    const stored = await deps.store.loadGame(gameId, { now: deps.now(), turns: "none" });
    const record = stored?.record;
    if (record?.status !== "planning" || record.phase !== undefined) return undefined;
    const job: Job = { gameId, kind: "resolve", turnNumber: record.state.turnNumber };
    if (!(await deps.store.requestJob(job, deps.now()))) return undefined;
    deps.started(job);
    return job;
  }
  return async (event) => {
    const started = deps.now();
    const direct = typeof event.gameId === "string" ? await named(event.gameId as GameId) : undefined;
    const swept = await sweepDeadlines(deps, sweepLimit);
    const summary: TurnSummary = {
      failed: swept.failed,
      requested: swept.requested.length + (direct === undefined ? 0 : 1),
      swept: swept.requested.length + swept.failed.length
    };
    if (summary.requested > 0 || summary.failed.length > 0)
      deps.log({
        action: "Sweep",
        durationMs: deps.now() - started,
        failed: summary.failed.length,
        outcome: summary.failed.length > 0 ? "failed" : "ok",
        requested: summary.requested,
        stage: deps.stage,
        time: new Date(started).toISOString()
      });
    if (summary.failed.length > 0) throw new SweepFailed(summary);
    return summary;
  };
}
