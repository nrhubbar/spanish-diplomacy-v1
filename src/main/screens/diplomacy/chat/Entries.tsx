import { type JSX } from "react";
import type { FactionId } from "../../../engine/types";
import { useAppDispatch, useAppSelector } from "../../../hooks";
import { useT } from "../../../i18n/useT";
import { chatBook } from "../../../state/uiSlice";
import "../../../i18n/en/chatScreen";
import { useDiplomacy } from "../context";
import { openChannel, openGroups } from "../nav";
import {
  channelFor,
  groupsOf,
  hasTalk,
  pairWith,
  tableChannel,
  unreadIn
} from "../../../presentation/screens/diplomacy/chat";

/** Messages from others in a conversation that this device has not shown yet. */
export function useUnread(channel: string): number {
  const { gameId = "", scenario, state, viewer } = useDiplomacy();
  const seen = useAppSelector((root) => root.ui.prefs.chatSeen[chatBook(gameId, viewer)]);
  return unreadIn(channelFor(scenario, state, channel), viewer, seen?.[channel] ?? 0);
}

/** Whether any of the viewer's groups holds a message not yet shown. */
export function useUnreadGroups(): boolean {
  const { gameId = "", state, viewer } = useDiplomacy();
  const seen = useAppSelector((root) => root.ui.prefs.chatSeen[chatBook(gameId, viewer)]);
  return groupsOf(state).some((group) => unreadIn(group, viewer, seen?.[group.id] ?? 0) > 0);
}

/** A small mark, with its word, for a conversation with something new in it: not a colour alone. */
export function Unread({ show }: { readonly show: boolean }): JSX.Element | null {
  const t = useT();
  if (!show) return null;
  return (
    <span className="chat-new">
      <span aria-hidden="true" className="chat-dot" />
      <span aria-hidden="true">{t("chatScreen.new")}</span>
      <span className="visually-hidden">{t("chatScreen.unread")}</span>
    </span>
  );
}

/** The Table and Groups entries at the head of the list of sides: one row of two buttons. Absent when the game has no talk. */
export function TalkEntries(): JSX.Element | null {
  const t = useT();
  const dispatch = useAppDispatch();
  const { scenario } = useDiplomacy();
  const table = useUnread(tableChannel);
  const groups = useUnreadGroups();
  if (!hasTalk(scenario)) return null;
  return (
    <section aria-label={t("chatScreen.region")} className="chat-entries">
      <button
        className="chat-entry"
        data-entry="table"
        onClick={() => {
          dispatch(openChannel(tableChannel));
        }}
        type="button"
      >
        <span>{t("chatScreen.table")}</span>
        <Unread show={table > 0} />
      </button>
      <button
        className="chat-entry"
        data-entry="groups"
        onClick={() => {
          dispatch(openGroups());
        }}
        type="button"
      >
        <span>{t("chatScreen.groups")}</span>
        <Unread show={groups} />
      </button>
    </section>
  );
}

/** The side card's Talk action: opens the conversation between you and that side. */
export function TalkButton({ id, name }: { readonly id: FactionId; readonly name: string }): JSX.Element | null {
  const t = useT();
  const dispatch = useAppDispatch();
  const { scenario, viewer } = useDiplomacy();
  const channel = pairWith(scenario, viewer, id);
  const unread = useUnread(channel);
  if (!hasTalk(scenario)) return null;
  return (
    <button
      aria-label={t("chatScreen.talkLabel", { name })}
      className="dip-button"
      data-main
      data-talk
      onClick={() => {
        dispatch(openChannel(channel));
      }}
      type="button"
    >
      <span>{t("chatScreen.talk")}</span>
      <Unread show={unread > 0} />
    </button>
  );
}
