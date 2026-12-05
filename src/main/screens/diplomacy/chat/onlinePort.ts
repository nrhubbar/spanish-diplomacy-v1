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
export function onlinePort(client: RemoteClient, seat: FactionId, turn: () => number, host = false): ChatPort {
  return {
    ...(host ? {
      host: {
        clear: async (handle: string) => replyOf(await client.chat.clearReport(handle)),
        reports: async () => { const result = await client.chat.read(seat); return result.ok ? result.value.reports : undefined; }
      }
    } : {}),
    advise: async (asker, body): Promise<Advice> => {
      const result = await client.diplomacy.advise(asker, body);
      if (result.ok) return { advice: result.value, ok: true };
      const { refusal } = result;
      // The engine's own reasons pass through; an online reason (the network, a stopped game) is "not right now".
      if (refusal.code === "bad-treaty" && "refusal" in refusal) return { ok: false, refusal: refusal.refusal };
      return { ok: false, refusal: { code: refusal.code === "turn-ended" || refusal.code === "not-your-seat" ? refusal.code : "unavailable" } };
    },
    send: async (command) => replyOf(await client.chat.send({ ...command, factionId: seat, turnNumber: turn() }))
  };
}
