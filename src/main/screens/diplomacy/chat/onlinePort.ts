import type { FactionId } from "../../../engine/types";
import type { Advice } from "../../../game/advice";
import type { RemoteClient, TalkResult } from "../../../remote/client";
import type { ChatPort, ChatReply } from "./port";

/** What the online client says of one call, as the screen's port says it. */
export const replyOf = (result: TalkResult<unknown>): ChatReply => (result.ok ? { ok: true } : { ok: false, refusal: result.refusal });

/**
 * The port of an online game: the screen's talk and advice go over the API as this seat (`seat`),
 * in the turn the screen shows. The client reads the game again after a send, so the board the
 * screen draws from is already the server's.
 */
export function onlinePort(client: RemoteClient, seat: FactionId, turn: () => number): ChatPort {
  return {
    advise: async (asker, body): Promise<Advice> => {
      const result = await client.diplomacy.advise(asker, body);
      return result.ok ? { advice: result.value, ok: true } : { ok: false, refusal: { code: "not-your-seat" } };
    },
    read: async () => {
      const result = await client.chat.read(seat);
      return result.ok ? result.value.chat.channels : [];
    },
    send: async (command) => replyOf(await client.chat.send({ ...command, factionId: seat, turnNumber: turn() }))
  };
}
