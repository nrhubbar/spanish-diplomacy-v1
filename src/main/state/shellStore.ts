import { combineReducers, configureStore, type Reducer, type UnknownAction } from "@reduxjs/toolkit";
import type { GameClient } from "../game/client";
import type { ScenarioRegistry } from "../scenarios/registry";
import { tutorialReducer } from "./tutorialSlice";
import { createAudioMiddleware } from "./audioMiddleware";
import { audioSlice } from "./audioSlice";
import { type CommandSource, createClientMiddleware } from "./clientMiddleware";
import { displaySlice } from "./displaySlice";
import { commandRefused, viewReceived } from "./gameActions";
import type { GameState } from "./gameSlice";
import { mapAssetsSlice, type ThunkExtra } from "./mapAssetsSlice";
import { createNoticeMiddleware } from "./noticeMiddleware";
import { type HostRefusal, notificationReducer } from "./notificationSlice";
import type { RootState } from "./store";
import { timerSlice } from "./timerSlice";
import { uiScopeMiddleware, uiSlice } from "./uiSlice";
import type { commandsFor } from "./commands";

/**
 * The store's skeleton: the slices the first screens need, and none that needs the engine. The
 * game's own (`game`, `briefing`, `standing`, `mapLayers`; see `store.ts`) are injected when the
 * game loads (`provideGame`), so the Start, Settings and Credits screens never carry them.
 */
export const shellReducers = {
  audio: audioSlice.reducer,
  display: displaySlice.reducer,
  mapAssets: mapAssetsSlice.reducer,
  notifications: notificationReducer,
  timer: timerSlice.reducer,
  tutorial: tutorialReducer,
  ui: uiSlice.reducer
};

const idle: GameState = { session: { phase: "idle" } };
/** Stands in for the game's reducer until it loads: no game, whatever happens. */
const waitingGame: Reducer<GameState> = (state = idle) => state;

/** What loading the game gives the store. */
export interface GameParts {
  readonly commandsFor: typeof commandsFor;
  /** How the game words a refused command the player should read; undefined for the rest. */
  readonly refusalText: (refusal: HostRefusal) => string | undefined;
  /** The whole root reducer: the shell's slices and the game's. State already held (a preloaded game, the display) carries over. */
  readonly reducer: Reducer<RootState, UnknownAction, Partial<RootState>>;
  readonly registry: ScenarioRegistry;
}

export interface ShellStoreOptions {
  /** Whoever runs the games. Without one (a screen drawn on its own) commands go nowhere. */
  readonly client?: GameClient;
  /** Given, the game is already loaded (a test, or a screen drawn on its own). */
  readonly game?: GameParts;
  readonly preloadedState?: Partial<RootState>;
}

/**
 * The store with the game absent unless `game` is given. `RootState` is the whole of it: the
 * game's slices exist only once `provideGame` has run, and nothing reads them before (the screens
 * that do load with the game).
 */
export function createShellStore({ client, game, preloadedState }: ShellStoreOptions) {
  let held = game;
  const audio = createAudioMiddleware();
  const extra: ThunkExtra = {
    get registry(): ScenarioRegistry {
      if (held === undefined) throw new Error("The game has not been loaded.");
      return held.registry;
    }
  };
  const source: CommandSource = () => held?.commandsFor;
  const reducer: Reducer<RootState, UnknownAction, Partial<RootState>> = game?.reducer ??
  (combineReducers({ ...shellReducers, game: waitingGame }) as unknown as Reducer<
    RootState,
    UnknownAction,
    Partial<RootState>
  >);
  const store = configureStore({
    // In hot-seat play the extension would show one player's plans to the next.
    devTools: import.meta.env.DEV,
    reducer,
    middleware: (getDefaultMiddleware) =>
      getDefaultMiddleware({ thunk: { extraArgument: extra } })
        .prepend(
          createNoticeMiddleware(() => held?.refusalText),
          audio.middleware
        )
        .concat(createClientMiddleware(client, source), uiScopeMiddleware),
    ...(preloadedState === undefined ? {} : { preloadedState })
  });
  client?.subscribe((event) => {
    store.dispatch(
      event.kind === "view"
        ? viewReceived(event.view)
        : commandRefused({
            refusal: event.refusal,
            ...(event.turnNumber === undefined ? {} : { turnNumber: event.turnNumber })
          })
    );
  });
  return Object.assign(store, {
    listenToActions: audio.listen,
    /** A refused command in the game's words, for the shelf; undefined before the game loads. */
    refusalText: (refusal: HostRefusal): string | undefined => held?.refusalText(refusal),
    /** The game has loaded: its reducers join the store, keeping the state it holds. */
    provideGame: (parts: GameParts): void => {
      held = parts;
      store.replaceReducer(parts.reducer);
    }
  });
}

export type AppStore = ReturnType<typeof createShellStore>;
export type AppDispatch = AppStore["dispatch"];
