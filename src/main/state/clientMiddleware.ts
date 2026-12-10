import type { Middleware } from "@reduxjs/toolkit";
import type { GameClient } from "../game/client";
import type { Commanding, commandsFor as CommandsFor } from "./commands";

/** What the middleware asks of a game: `commands.ts`'s `commandsFor`, which loads with the game and is absent before it. */
export type CommandSource = () => typeof CommandsFor | undefined;

/**
 * Sends the game's host what each action asks of it. The answer comes back as `viewReceived`.
 * Until the game has loaded there is nothing to ask: no game action can have been dispatched.
 */
export function createClientMiddleware(client: GameClient | undefined, source: CommandSource): Middleware {
  let revision = 0;
  return (api) => (next) => (action) => {
    const commandsFor = source();
    if (commandsFor === undefined) return next(action);
    const before = api.getState() as Commanding;
    const result = next(action);
    const after = api.getState() as Commanding;
    revision = Math.max(revision, after.game.view?.saved?.revision ?? 0) + 1;
    for (const command of commandsFor(before, after, action as Parameters<typeof commandsFor>[2], revision))
      client?.send(command);
    return result;
  };
}
