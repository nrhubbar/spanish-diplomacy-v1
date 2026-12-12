import type { GameId } from "../../main/game/types";
import type { GameStore, Job } from "../store/port";

export interface SweepDeps {
  readonly now: () => number;
  /** Tells the platform a job's item was written (local: run it; cloud: the stream does). Never throws. */
  readonly started?: (job: Job) => void;
  readonly store: Pick<GameStore, "dueDeadlines" | "requestJob">;
}

export interface SweepResult {
  /** Games whose job could not be written, with the error's name only (a message could hold anything). */
  readonly failed: readonly { readonly error: string; readonly gameId: GameId }[];
  /** The resolve jobs asked for, one per game whose deadline has passed. */
  readonly requested: readonly Job[];
}

/**
 * Asks for a resolve job (`JOB#resolve#<turn>`) for every game whose deadline has passed, earliest
 * first. Nothing resolves here: the worker does, and a game it resolves leaves the sweep with its
 * new deadline. A job asked for again while one is running is safe (every job is idempotent), and
 * asking again every pass is what finds a turn whose earlier job was lost. One game failing never
 * stops the others. After a page of `limit`, the next page is read (skipping games already asked
 * for), up to `pages` pages in one pass.
 */
export async function sweepDeadlines(deps: SweepDeps, limit = 50, pages = 5): Promise<SweepResult> {
  const requested: Job[] = [];
  const failed: { error: string; gameId: GameId }[] = [];
  const seen = new Set<GameId>();
  for (let page = 0; page < pages; page += 1) {
    const due = (await deps.store.dueDeadlines(deps.now(), limit + seen.size))
      .filter((deadline) => !seen.has(deadline.gameId))
      .slice(0, limit);
    if (due.length === 0) break;
    for (const deadline of due) {
      seen.add(deadline.gameId);
      const job: Job = { gameId: deadline.gameId, kind: "resolve", turnNumber: deadline.turnNumber };
      try {
        // Asked for only where no run is under way: a job still at work or retrying is left to it.
        if (await deps.store.requestJob(job, deps.now())) {
          requested.push(job);
          deps.started?.(job);
        }
      } catch (error) {
        failed.push({ error: error instanceof Error ? error.name : "Error", gameId: deadline.gameId });
      }
    }
  }
  return { failed, requested };
}
