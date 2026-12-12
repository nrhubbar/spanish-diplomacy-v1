import type { GameId } from "../../main/game/types";
import { resolveTurn as resolveNow } from "../turn";
import { WorkerBusy, type WorkerDeps, type WorkerResult } from "./types";

/**
 * The work End Turn and the sweep only ask for: resolves turn `turnNumber` if it is ready, whether
 * every seat has ended it or its deadline has passed. The turn service is idempotent and race-safe,
 * so a duplicate job, a late one (the game moved on: "already-resolved") or one for a turn not ready
 * (a seat reopened: "not-ready") does nothing. Its commits push `turn-resolved` (`afterCommit`), and
 * the notifications they started get their budget before this returns. Ends by deleting the job's
 * item. A store that stayed busy throws, so the state machine tries again.
 */
export async function resolveTurn(deps: WorkerDeps, gameId: GameId, turnNumber: number): Promise<WorkerResult> {
  const { turn } = deps;
  const job = { gameId, kind: "resolve", turnNumber } as const;
  const attempt = async (): Promise<string> => {
    const result = await resolveNow(turn, gameId, "all-sent", { turnNumber });
    return result.outcome === "not-ready"
      ? (await resolveNow(turn, gameId, "deadline", { turnNumber })).outcome
      : result.outcome;
  };
  let outcome: string;
  try {
    outcome = await attempt();
    if (outcome === "contention") throw new WorkerBusy(gameId, `resolving turn ${String(turnNumber)}`);
    await turn.store.deleteJob(job);
    // A seat that reopened and ended the turn again while this ran wrote the same job item over this
    // one (no new stream INSERT, so no new run), and the delete just took it: look once more.
    if (outcome === "not-ready") {
      outcome = await attempt();
      // The state machine's retry carries the same event, item or no item.
      if (outcome === "contention") throw new WorkerBusy(gameId, `resolving turn ${String(turnNumber)}`);
    }
  } finally {
    // Notifications started by the commits get their one shared budget now (a Lambda is frozen once it returns).
    await turn.settle?.();
  }
  return { gameId, kind: "resolve", outcome, turnNumber };
}
