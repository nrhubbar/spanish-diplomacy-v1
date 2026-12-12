import type { TurnOutcome } from "../engine/types";
import type { OnlineGame } from "../game/client";
import type { TurnSeen } from "../game/types";
import { named, viewerOf, type Held } from "./core";
import type { Transport } from "./transport";

/** Pages of history read at most, so a server that keeps answering "more" cannot hold the client. */
export const pageLimit = 50;

/**
 * The turns before this one, as the seat the player sees the game as saw them. Read once, page by
 * page, and kept: a later turn only needs what it did not have. A failure keeps what was known.
 */
export async function pastTurns(transport: Transport, current: Held, game: OnlineGame): Promise<readonly TurnSeen[]> {
  const need = game.turnNumber - 1;
  const key = `${current.opened ?? ""}/${String(viewerOf(game, current.opened))}`;
  if (current.historyFor === key && current.history.length >= need) return current.history.slice(0, need);
  const found: TurnSeen[] = [];
  let nextToken: string | undefined;
  for (let page = 0; page < pageLimit; page += 1) {
    const got = await transport.call("ListTurns", {
      gameId: game.gameId,
      ...named(game, current.opened),
      ...(nextToken === undefined ? {} : { nextToken })
    });
    if (!got.ok) return current.history.slice(0, need);
    for (const turn of got.value.turns)
      found.push({ outcomes: (turn.outcomes ?? []) as unknown as readonly TurnOutcome[], turnNumber: turn.turnNumber });
    nextToken = got.value.nextToken;
    if (nextToken === undefined) break;
  }
  current.history = found;
  current.historyFor = key;
  return found;
}
