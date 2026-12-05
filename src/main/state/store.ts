import { combineReducers } from "@reduxjs/toolkit";
import type { GameClient } from "../game/client";
import type { ScenarioRegistry } from "../scenarios/registry";
import { briefingSlice } from "./briefingSlice";
import { commandsFor } from "./commands";
import { hostRefusalText } from "../presentation/hostRefusals";
import { unexpectedError } from "../presentation/notifications";
import { createGameReducer } from "./gameSlice";
import { mapLayersSlice } from "./mapLayersSlice";
import { listenForNotices } from "./notificationMiddleware";
import { standingSlice } from "./standingSlice";
import { createShellStore, type GameParts, shellReducers } from "./shellStore";

/**
 * The whole store, game included. The app starts from the skeleton (`shellStore.ts`) and adds
 * these when the game loads (`runtime/`); tests and tools that want everything at once use
 * `createAppStore` below. Nothing in the first load imports this file as a value.
 */
export function createRootReducer(registry: ScenarioRegistry) {
  return combineReducers({
    ...shellReducers,
    briefing: briefingSlice.reducer,
    game: createGameReducer({ registry }),
    mapLayers: mapLayersSlice.reducer,
    standing: standingSlice.reducer
  });
}

export type RootState = ReturnType<ReturnType<typeof createRootReducer>>;

/** What loading the game gives a store: the registry, the whole reducer, the commands it asks of the host. */
export function gamePartsFor(registry: ScenarioRegistry): GameParts {
  listenForNotices({ hostRefusalText, unexpectedError });
  return { commandsFor, reducer: createRootReducer(registry), registry };
}

export interface AppStoreOptions {
  /** Whoever runs the games. Without one (a screen drawn on its own) commands go nowhere. */
  readonly client?: GameClient;
  readonly preloadedState?: Partial<RootState>;
  readonly registry: ScenarioRegistry;
}

/** Store factory with the game already loaded; the scenario registry is injected so tests and fixtures can swap packages. */
export function createAppStore({ client, preloadedState, registry }: AppStoreOptions) {
  return createShellStore({ ...(client === undefined ? {} : { client }), game: gamePartsFor(registry), ...(preloadedState === undefined ? {} : { preloadedState }) });
}

export type { AppDispatch, AppStore } from "./shellStore";
