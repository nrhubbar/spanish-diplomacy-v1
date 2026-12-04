import { createListenerMiddleware, isRejected } from "@reduxjs/toolkit";
import { commandRefused } from "./gameActions";
import { addErrorNotification } from "./notificationSlice";
import type { RootState } from "./store";

export const notificationMiddleware = createListenerMiddleware<RootState>();

/** What the game's wording (`presentation/`, which loads with the game) gives the listeners. */
export interface NoticeWords {
  /** What a failed action says when its error has no message of its own. */
  readonly unexpectedError: string;
  readonly hostRefusalText: (refusal: { readonly code: string; readonly online?: boolean; readonly reason?: string }) => string | undefined;
}

let listening = false;

/**
 * Turns a rejected thunk, and a command the host turned down for a reason the player should read,
 * into a notice: the screen never goes silent on them. Both come only with a game, and the words
 * are the game's, so the game calls this when it loads. The middleware is shared by every store,
 * so a second call (a second store) adds nothing.
 */
export function listenForNotices({ hostRefusalText, unexpectedError }: NoticeWords): void {
  if (listening) return;
  listening = true;
  notificationMiddleware.startListening({
    matcher: isRejected,
    effect: (action, api) => {
      api.dispatch(addErrorNotification(action.error.message ?? unexpectedError));
    }
  });
  notificationMiddleware.startListening({
    actionCreator: commandRefused,
    effect: ({ payload }, api) => {
      const text = hostRefusalText(payload.refusal);
      if (text !== undefined) api.dispatch(addErrorNotification(text));
    }
  });
}
