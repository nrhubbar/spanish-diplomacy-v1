import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { ChatRefusal } from "../../../engine/types";
import { t } from "../../../i18n";
import "../../../i18n/en/chatScreen";
import { hostRefusalText } from "../../../presentation/hostRefusals";
import { useAppDispatch } from "../../../hooks";
import { commandRefused, type ChatSend, sendChatCommand } from "../../../state/gameActions";
import { notificationMiddleware } from "../../../state/notificationMiddleware";
import { useDiplomacy } from "../context";
import { clearTreatyRefusal } from "../refusals";
import { useChatPort } from "./port";

/**
 * Sending talk, and what the host last turned down of it. Nothing is shown as sent until the host
 * has taken it: the board it answers with is what the screens read. A refusal is kept here for the
 * conversation that sent it to say in place, in the engine's own words, and is cleared by the next
 * thing the player sends.
 */
export type Turned =
  | { readonly channel: string | undefined; readonly code: ChatRefusal["code"]; readonly kind: "chat"; readonly seq: number; readonly turn: number | undefined }
  | { readonly kind: "ended"; readonly seq: number }
  /** A refusal only an online game gives (the network, a full conversation), said in its own words. */
  | { readonly kind: "other"; readonly seq: number; readonly text: string };

let last: Turned | undefined;
/** The seat and turn the screen is showing: a reply that comes after either has changed is not said to the next player. */
let scope = "";
/** The conversation the last command was sent to, so a refusal can be said there. */
let lastChannel: string | undefined;
let sequence = 0;
const listeners = new Set<() => void>();
let listening = false;

function set(next: Turned | undefined): void {
  last = next;
  listeners.forEach((listener) => { listener(); });
}

/** Starts listening once, the first time a conversation is sent to. */
function listen(): void {
  if (listening) return;
  listening = true;
  notificationMiddleware.startListening({
    actionCreator: commandRefused,
    effect: ({ payload }) => {
      const { refusal } = payload;
      sequence += 1;
      if (refusal.code === "bad-chat" && "refusal" in refusal) set({ channel: lastChannel, code: (refusal as { readonly refusal: ChatRefusal }).refusal.code, kind: "chat", seq: sequence, turn: payload.turnNumber });
      else if (refusal.code === "turn-ended" || refusal.code === "wrong-turn") set({ kind: "ended", seq: sequence });
    }
  });
}

const scopeOf = (viewer: string, turn: number): string => `${viewer}|${turn}`;

/** Sends a talk command to the host. */
export function useTalk(): (command: ChatSend) => void {
  const dispatch = useAppDispatch();
  const port = useChatPort();
  const { state, viewer } = useDiplomacy();
  const turn = state.turnNumber;
  // Another seat or another turn starts clean.
  useEffect(() => {
    const next = scopeOf(viewer, turn);
    if (scope === next) return;
    scope = next;
    clearTurned();
  }, [turn, viewer]);
  return useCallback((command) => {
    listen();
    lastChannel = "channel" in command ? command.channel : undefined;
    clearTreatyRefusal();
    if (last !== undefined) set(undefined);
    if (port === undefined) { dispatch(sendChatCommand(command)); return; }
    // A hosted game answers later: a refusal is said the same way as a local one, if the screen is still on the seat and turn it was sent from.
    const channel = lastChannel;
    const sentIn = scopeOf(viewer, turn);
    const sentTurn = turn;
    const said = (next: Turned): void => { if (scope === sentIn) set(next); };
    const failed = (): void => { sequence += 1; said({ kind: "other", seq: sequence, text: t("chatScreen.notSent") }); };
    port.send(command).then((reply) => {
      if (reply.ok) return;
      sequence += 1;
      const { refusal } = reply;
      if (refusal.code === "bad-chat" && refusal.refusal !== undefined) said({ channel, code: refusal.refusal.code as ChatRefusal["code"], kind: "chat", seq: sequence, turn: sentTurn });
      else if (refusal.code === "turn-ended" || refusal.code === "wrong-turn") said({ kind: "ended", seq: sequence });
      else said({ kind: "other", seq: sequence, text: hostRefusalText({ ...refusal, online: true }) ?? t("chatScreen.notSent") });
    }, failed);
  }, [dispatch, port, turn, viewer]);
}

export function useTurned(): Turned | undefined {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => last, () => undefined);
}

export const clearTurned = (): void => { if (last !== undefined) set(undefined); };

/**
 * Whether the host's last refusal means this seat can say no more in that conversation this turn (a
 * limit, not a slip): its messages for the turn are all used, or the conversation is full for it.
 */
export function shutFor(turned: Turned | undefined, channel: string, turn: number): ChatRefusal["code"] | undefined {
  if (turned?.kind !== "chat" || turned.turn !== turn) return undefined;
  return (turned.code === "too-many-messages" || turned.code === "channel-busy") && turned.channel === channel ? turned.code : undefined;
}

const notedKey = "spanish-diplomacy.chat.noted.v1";

/** Whether the player has written a message here before: the plain note on first use is shown until then. */
export function hasWritten(): boolean {
  try { return localStorage.getItem(notedKey) === "1"; } catch { return true; }
}

export function noteWritten(): void {
  try { localStorage.setItem(notedKey, "1"); } catch { /* The note shows again. */ }
}
