import { createSlice, nanoid, type PayloadAction, type UnknownAction } from "@reduxjs/toolkit";
import type { HostRefusal } from "../presentation/words/hostRefusals";
import type { RootState } from "./store";

/**
 * The notification shelf's notices. Each is kept as a code with its values (`Notice`), never as
 * text: the shelf words it when it draws (`notifications/notices.ts`), so a notice follows a
 * change of language.
 */

export type { HostRefusal };

/** Why the map fell back from the 3D terrain to the flat map. */
export type TerrainFallback = "interrupted" | "no-webgl" | "textures";

/**
 * What the shelf says, as a code. An action's `detail` is an error's own message, shown as it is;
 * a map that failed to load keeps its loader's message for the record, but says a plain sentence.
 */
export type Notice =
  | { readonly code: "action-failed"; readonly detail?: string }
  | { readonly code: "app-updated" }
  | { readonly code: "host-refused"; readonly refusal: HostRefusal }
  | { readonly code: "map-failed"; readonly detail?: string }
  | { readonly code: "music-on" }
  | { readonly code: "packages-invalid" }
  | { readonly code: "renderer-fallback"; readonly reason: TerrainFallback }
  | { readonly code: "screen-failed" };

/** What a notice's button does, as a code. */
export type NoticeAction = "mute-music";

export type NotificationTone = "error" | "info" | "warning";

/** A button on a notification: what it says, and the action it dispatches. */
export interface NotificationAction {
  readonly label: NoticeAction;
  readonly run: UnknownAction;
}

export interface AppNotification {
  readonly action?: NotificationAction;
  readonly id: string;
  readonly notice: Notice;
  readonly tone: NotificationTone;
}

export interface NotificationState {
  readonly notifications: readonly AppNotification[];
}

const initialState: NotificationState = {
  notifications: []
};

interface NotificationPayload {
  readonly action?: NotificationAction;
  readonly notice: Notice;
  readonly tone: NotificationTone;
}

const notificationSlice = createSlice({
  name: "notifications",
  initialState,
  reducers: {
    addNotification: {
      reducer: (state, action: PayloadAction<AppNotification>) => {
        state.notifications.push(action.payload);
      },
      prepare: ({ action, notice, tone }: NotificationPayload) => ({
        payload: {
          ...(action === undefined ? {} : { action }),
          id: nanoid(),
          notice,
          tone
        }
      })
    },
    removeNotification: (state, action: PayloadAction<string>) => {
      state.notifications = state.notifications.filter((notification) => notification.id !== action.payload);
    }
  }
});

export const { addNotification, removeNotification } = notificationSlice.actions;
export const notificationReducer = notificationSlice.reducer;

export function addErrorNotification(notice: Notice): ReturnType<typeof addNotification> {
  return addNotification({ notice, tone: "error" });
}

export function addInfoNotification(notice: Notice): ReturnType<typeof addNotification> {
  return addNotification({ notice, tone: "info" });
}

export function selectNotifications(state: RootState): readonly AppNotification[] {
  return state.notifications.notifications;
}
