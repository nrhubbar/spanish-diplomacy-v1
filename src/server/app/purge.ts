import type { GameId } from "../../main/game/types";
import { describeError } from "../http/error";
import type { GameStore, Log } from "./ports";

/**
 * The expiry purge: the platform's table deletes a game's own item when its 90 days are up and
 * says which games; this removes everything else kept for each. Safe to repeat. A game that fails
 * is reported by its `id` so the platform retries just that one.
 */
export interface ExpiredGame {
  readonly gameId: GameId;
  /** The game's invite code, when the platform still knows it. */
  readonly inviteCode?: string;
  /** What the platform calls this item (a stream sequence number), handed back if it failed. */
  readonly id: string;
}

export async function purgeExpired(
  store: Pick<GameStore, "purgeGame">,
  games: readonly ExpiredGame[],
  log: Log
): Promise<{ readonly failed: readonly string[] }> {
  const failed: string[] = [];
  for (const game of games) {
    try {
      await store.purgeGame(game.gameId, game.inviteCode === undefined ? undefined : { inviteCode: game.inviteCode });
    } catch (error) {
      // The game and what went wrong, never the record: the platform retries just this one.
      log({ action: "PurgeGame", error: describeError(error), gameId: game.gameId, outcome: "error" }, "error");
      failed.push(game.id);
    }
  }
  return { failed };
}
