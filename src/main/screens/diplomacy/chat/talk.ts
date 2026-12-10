import { useCallback } from "react";
import type { ChatRefusal } from "../../../engine/types";
import { t } from "../../../i18n";
import "../../../i18n/en/chatScreen";
import { hostRefusalText } from "../../../presentation/words/hostRefusals";
import { useAppDispatch, useAppSelector } from "../../../hooks";
import { type ChatSend, sendChatCommand } from "../../../state/gameActions";
import { type TalkTurned, talkSent, talkTurned } from "../../../state/uiSlice";
import { useChatPort } from "./port";

/**
 * Sending talk, and what the host last turned down of it. Nothing is shown as sent until the host
 * has taken it: the board it answers with is what the screens read. A refusal is kept in the `ui`
 * slice for the conversation that sent it to say in place, in the engine's own words, and is
 * cleared by the next thing the player sends. A local game's refusal arrives as `commandRefused`;
 * an online game's as the port's reply, said only if the seat and turn it was sent from are still
 * on screen.
 */

/** Sends a talk command to the host. */
export function useTalk(): (command: ChatSend) => void {
  const dispatch = useAppDispatch();
  const scope = useAppSelector((root) => root.ui.scope);
  const port = useChatPort();
  return useCallback(
    (command) => {
      const channel = "channel" in command ? command.channel : undefined;
      dispatch(talkSent(channel));
      if (port === undefined) {
        dispatch(sendChatCommand(command));
        return;
      }
      const said = (turned: TalkTurned): void => {
        dispatch(talkTurned({ scope, turned }));
      };
      port.send(command).then(
        (reply) => {
          if (reply.ok) return;
          const { refusal } = reply;
          if (refusal.code === "bad-chat" && refusal.refusal !== undefined)
            said({ channel, code: refusal.refusal.code as ChatRefusal["code"], kind: "chat", turn: scope.turn });
          else if (refusal.code === "turn-ended" || refusal.code === "wrong-turn") said({ kind: "ended" });
          else said({ kind: "other", text: hostRefusalText({ ...refusal, online: true }) ?? t("chatScreen.notSent") });
        },
        () => {
          said({ kind: "other", text: t("chatScreen.notSent") });
        }
      );
    },
    [dispatch, port, scope]
  );
}

/** What the host last turned down of talk, if anything. */
export function useTurned(): TalkTurned | undefined {
  return useAppSelector((root) => root.ui.view.talk.turned);
}

/**
 * Whether the host's last refusal means this seat can say no more in that conversation this turn (a
 * limit, not a slip): its messages for the turn are all used, or the conversation is full for it.
 */
export function shutFor(
  turned: TalkTurned | undefined,
  channel: string,
  turn: number
): ChatRefusal["code"] | undefined {
  if (turned?.kind !== "chat" || turned.turn !== turn) return undefined;
  return (turned.code === "too-many-messages" || turned.code === "channel-busy") && turned.channel === channel
    ? turned.code
    : undefined;
}

const notedKey = "spanish-diplomacy.chat.noted.v1";

/** Whether the player has written a message here before: the plain note on first use is shown until then. */
export function hasWritten(): boolean {
  try {
    return localStorage.getItem(notedKey) === "1";
  } catch {
    return true;
  }
}

export function noteWritten(): void {
  try {
    localStorage.setItem(notedKey, "1");
  } catch {
    /* The note shows again. */
  }
}
