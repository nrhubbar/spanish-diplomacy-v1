import type { FactionId } from "../../../engine/types";
import type { GameClient, HostAnswer } from "../../../game/client";
import type { ChatPort, ChatReply } from "./port";

/** What the host says of one call, as the screen's port says it. */
export const replyOf = (result: HostAnswer<unknown>): ChatReply =>
  result.ok ? { ok: true } : { ok: false, refusal: result.refusal };

/**
 * The port of an online game: the screen's talk goes to the game's client as this seat (`seat`),
 * in the turn the screen shows. The client reads the game again after a send, so the board the
 * screen draws from is already the server's.
 */
export function onlinePort(client: GameClient, seat: FactionId, turn: () => number, host = false): ChatPort {
  return {
    ...(host
      ? {
          host: {
            clear: async (handle: string) => replyOf(await client.chat.clearReport(handle)),
            reports: async () => {
              const result = await client.chat.reports(seat);
              return result.ok ? result.value : undefined;
            }
          }
        }
      : {}),
    send: async (command) => replyOf(await client.chat.send({ ...command, factionId: seat, turnNumber: turn() }))
  };
}
