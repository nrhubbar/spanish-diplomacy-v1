import type { GameId } from "../../main/game/types";
import { resolveIfReady, resolveTurn, sweepDeadlines, type ResolveResult, type TurnDeps } from "../turn";

/**
 * The turn service's wake-up: woken by a clock (the sweep) and, optionally, by a call naming a
 * game: `{ gameId }`. Both may arrive together: it resolves the named game first if it is ready,
 * then sweeps. It reads the clock and the game again itself, so an early, late or repeated wake-up
 * is safe.
 *
 * Why a sweep and not one schedule per deadline: ten games are at most a few hundred sweeps' work
 * a day (one cheap indexed read a minute), nothing has to be created or deleted on every turn (so
 * no schedule can be left behind or missed by a crash between the save and the schedule call), and
 * a deadline is at most a minute late, which matters little for 10-minute timers and not at all
 * for 24 hours. Revisit with a scheduler if the minute ever matters.
 */
export interface TurnEvent {
  readonly source?: string;
  readonly gameId?: string;
}

export interface TurnSummary {
  readonly failed: number;
  readonly outcome?: string;
  readonly resolved: number;
  readonly swept: number;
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
    // A failed game fails the call, so the platform retries it (Lambda: twice, then dead-letters it).
    if (swept.failed.length > 0) throw new Error(`${String(swept.failed.length)} game(s) failed: ${swept.failed.map((f) => `${f.gameId}:${f.error}`).join(",")}`);
    return { failed: 0, ...(outcome === undefined ? {} : { outcome }), resolved, swept: swept.results.length };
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
