import type { JSX } from "react";
import { useStore } from "react-redux";
import { useAppDispatch, useAppSelector } from "../hooks";
import {
  removeNotification,
  selectNotifications,
  type NotificationAction,
  type NotificationTone
} from "../state/notificationSlice";
import "../i18n/en/home";
import { useT } from "../i18n/useT";
import type { MessageKey } from "../i18n";
import type { AppStore } from "../state/shellStore";
import { noticeActionText, noticeText } from "./notices";

const useAppStore = useStore.withTypes<AppStore>();

const toneLabels = {
  error: "home.notice.error",
  info: "home.notice.info",
  warning: "home.notice.warning"
} as const satisfies Record<NotificationTone, MessageKey>;

export function NotificationShelf(): JSX.Element | null {
  const t = useT();
  const dispatch = useAppDispatch();
  const notifications = useAppSelector(selectNotifications);
  const store = useAppStore();

  if (notifications.length === 0) {
    return null;
  }

  return (
    <aside className="notification-shelf" aria-label={t("home.notices")} aria-live="polite">
      {notifications.map((notification) => (
        <article className={`notification notification-${notification.tone}`} key={notification.id}>
          <strong>{t(toneLabels[notification.tone])}</strong>
          <p>{noticeText(notification.notice, store.refusalText)}</p>
          {notification.action === undefined ? null : (
            <NotificationButton action={notification.action} id={notification.id} />
          )}
          <button type="button" onClick={() => dispatch(removeNotification(notification.id))}>
            {t("home.notice.dismiss")}
          </button>
        </article>
      ))}
    </aside>
  );
}

/** Does what the notification offers, and closes it. */
function NotificationButton({ action, id }: { readonly action: NotificationAction; readonly id: string }): JSX.Element {
  const dispatch = useAppDispatch();
  return (
    <button
      onClick={() => {
        dispatch(action.run);
        dispatch(removeNotification(id));
      }}
      type="button"
    >
      {noticeActionText(action.label)}
    </button>
  );
}
