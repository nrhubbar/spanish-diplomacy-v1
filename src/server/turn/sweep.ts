import type { GameId } from "../../main/game/types";
import { resolveTurn, type ResolveResult, type TurnDeps } from "./resolve";

export interface SweepResult {
  /** Games whose resolution threw, with the error's name only (a message could hold anything). */
  readonly failed: readonly { readonly error: string; readonly gameId: GameId }[];
  readonly results: readonly ResolveResult[];
}

/**
 * Resolves every game whose deadline has passed, earliest first. One game failing never stops the
 * others: its failure is collected and the rest go on. Games that leave the sweep without a new
 * deadline (refused, stopped, ended: their deadline is cleared) never starve a due game behind
 * them: after a page of `limit`, the next page is read, up to `pages` pages in one invocation.
 */
export async function sweepDeadlines(deps: TurnDeps, limit = 50, pages = 5): Promise<SweepResult> {
  const results: ResolveResult[] = [];
  const failed: { error: string; gameId: GameId }[] = [];
  const seen = new Set<GameId>();
  for (let page = 0; page < pages; page += 1) {
    const due = (await deps.store.dueDeadlines(deps.now(), limit + seen.size))
      .filter((deadline) => !seen.has(deadline.gameId))
      .slice(0, limit);
    if (due.length === 0) break;
    for (const deadline of due) {
      seen.add(deadline.gameId);
      try {
        results.push(await resolveTurn(deps, deadline.gameId, "deadline", { turnNumber: deadline.turnNumber }));
      } catch (error) {
        failed.push({ error: error instanceof Error ? error.name : "Error", gameId: deadline.gameId });
      }
    }
  }
  return { failed, results };
}
