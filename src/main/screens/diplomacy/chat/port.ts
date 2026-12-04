import { createContext, useContext } from "react";
import type { DraftBody, FactionId } from "../../../engine/types";
import type { Advice } from "../../../game/advice";
import type { HostReport } from "../../../remote/wire";
import type { ChatSend } from "../../../state/gameActions";

/** What the host said to a message: taken, or turned down in the engine's own words. */
export type ChatReply = { readonly ok: true } | { readonly ok: false; readonly refusal: HostRefusal };

/** A refusal as either host words it: the engine's `bad-chat` with its reason, or an online code. */
export interface HostRefusal {
  readonly code: string;
  readonly online?: true;
  readonly reason?: string;
  readonly refusal?: { readonly code: string };
}

/**
 * What the chat screen asks of whoever hosts the game. A local game answers from the board in the
 * store; an online game answers over the API. The screen never knows which.
 */
export interface ChatPort {
  /** The host's own: the reported messages, and clearing one by the handle the server gave. Absent for anyone else and in local games. */
  readonly host?: {
    readonly clear: (handle: string) => Promise<ChatReply>;
    readonly reports: () => Promise<readonly HostReport[] | undefined>;
  };
  /** What each computer in a treaty would say, from its own view; absent where the local host answers. */
  readonly advise?: (asker: FactionId, body: DraftBody) => Promise<Advice>;
  /** Sends one talk command; nothing shows as sent until this resolves with `ok`. */
  readonly send: (command: ChatSend) => Promise<ChatReply>;
}

const Context = createContext<ChatPort | undefined>(undefined);
export const ChatPortProvider = Context.Provider;

/** The port an online game provides, or undefined for a local game (which talks to the store). */
export function useChatPort(): ChatPort | undefined {
  return useContext(Context);
}
