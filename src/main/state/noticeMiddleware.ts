import { createListenerMiddleware, isRejected } from "@reduxjs/toolkit";
import { commandRefused } from "./gameActions";
import { loadMapAssets } from "./mapAssetsSlice";
import { addErrorNotification, type HostRefusal } from "./notificationSlice";
import type { RootState } from "./store";

/** How the loaded game words a refused command, or undefined when the player need not read it. */
type RefusalWords = (refusal: HostRefusal) => string | undefined;

/**
 * One store's notices of what went wrong out of the player's sight: a rejected thunk, and a command
 * the host turned down for a reason the player should read (one the game has words for; the rest
 * are said where they were given). The screen never goes silent on them. Each store makes its own,
 * so a second store (a test's, a screen drawn on its own) hears nothing of the first. The refusal
 * words come with the game, so they are asked for when a refusal arrives.
 */
export function createNoticeMiddleware(refusalWords: () => RefusalWords | undefined) {
  const { middleware, startListening } = createListenerMiddleware<RootState>();
  startListening({
    matcher: isRejected,
    effect: (action, api) => {
      const detail = action.error.message;
      const why = detail === undefined || detail === "" ? {} : { detail };
      const code = loadMapAssets.rejected.match(action) ? "map-failed" : "action-failed";
      api.dispatch(addErrorNotification({ code, ...why }));
    }
  });
  startListening({
    actionCreator: commandRefused,
    effect: ({ payload: { refusal } }, api) => {
      if (refusalWords()?.(refusal) !== undefined)
        api.dispatch(addErrorNotification({ code: "host-refused", refusal }));
    }
  });
  return middleware;
}
