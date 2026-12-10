import type { GameId } from "../../main/game/types";
import {
  resolveIfReady,
  resolveTurn,
  sweepDeadlines,
  type ResolveResult,
  type SweepResult,
  type TurnDeps
} from "../turn";

/**
 * The turn service's wake-up: woken by a clock (the sweep) and, optionally, by a call naming a
 * game: `{ gameId }`. Both may arrive together: it resolves the named game first if it is ready,
 * then sweeps. It reads the clock and the game again itself, so an early, late or repeated wake-up
 * is safe.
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
  /** The games whose resolution threw, with the error's name. A summary with any is thrown (`SweepFailed`), never returned. */
  readonly failed: SweepResult["failed"];
  /** The named game's outcome, when the wake-up named one. */
  readonly outcome?: string;
  readonly resolved: number;
  readonly swept: number;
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

export function createSweep(deps: TurnDeps, sweepLimit = 50): (event: TurnEvent) => Promise<TurnSummary> {
  async function run(event: TurnEvent): Promise<TurnSummary> {
    let outcome: string | undefined;
    let resolved = 0;
    if (typeof event.gameId === "string") {
      const gameId = event.gameId as GameId;
      // Direct call: whichever trigger is ready.
      let result = await resolveTurn(deps, gameId, "all-sent");
      if (result.outcome === "not-ready") result = await resolveTurn(deps, gameId, "deadline");
      ({ outcome } = result);
      resolved += result.resolved;
    }
    const swept = await sweepDeadlines(deps, sweepLimit);
    resolved += swept.results.reduce((sum, result) => sum + result.resolved, 0);
    const summary: TurnSummary = {
      failed: swept.failed,
      ...(outcome === undefined ? {} : { outcome }),
      resolved,
      swept: swept.results.length
    };
    if (summary.failed.length > 0) throw new SweepFailed(summary);
    return summary;
  }
  return async (event) => {
    try {
      return await run(event);
    } finally {
      // Notifications started during this call get their one shared budget now (a Lambda is frozen once it returns).
      await deps.settle?.();
    }
  };
}

/**
 * The turn service's `resolveIfReady`, for the game's actions. A StopSeat that is the last to end
 * resolves the turn inside the action, so the notifications that resolution started are awaited
 * (within their budget) before the action answers: a Lambda is frozen after it answers.
 */
export function settledResolve(deps: TurnDeps): (gameId: GameId) => Promise<ResolveResult> {
  return async (gameId) => {
    try {
      return await resolveIfReady(deps, gameId);
    } finally {
      await deps.settle?.();
    }
  };
}
