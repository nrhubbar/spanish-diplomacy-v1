import "./shims";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { Provider } from "react-redux";
import { initialGameState } from "../../../main/engine/resolution";
import type { FactionId, GameState, ItemId, Scenario, ScenarioId } from "../../../main/engine/types";
import type { UnknownAction } from "@reduxjs/toolkit";
import { type ManifestViewMode, manifestViewChosen } from "../../../main/state/uiSlice";
import type { PlanningSession } from "../../../main/state/planning";
import type { Session } from "../../../main/state/session";
import { shippedRegistry, testGame, testStore } from "../../support/support";

/** The e2e fixture scenario: two sides, a Manifest block of 18 items and a Foreign Office. */
export const frontId = "manifest-front" as ScenarioId;
export const front: Scenario = shippedRegistry().require(frontId).scenario;
export const red = "red" as FactionId;
export const blue = "blue" as FactionId;
export const item = (id: string): ItemId => id as ItemId;

/** The start of the fixture game with these changes to its Manifest entry for red, and its treasury. */
export function started(change: (state: GameState) => GameState = (state) => state): GameState {
  return change(initialGameState(front));
}

/** Red's Manifest entry changed. */
export interface EntryChange {
  readonly done?: Record<string, { readonly count: number; readonly turn: number }>;
  readonly progress?: Record<string, number>;
  readonly slots?: readonly (ItemId | null)[];
}

export function withEntry(state: GameState, change: EntryChange, factionId: FactionId = red): GameState {
  const entry = change as Partial<NonNullable<GameState["manifest"]>["factions"][FactionId]>;
  const manifest = state.manifest;
  if (manifest === undefined) return state;
  return {
    ...state,
    manifest: {
      ...manifest,
      factions: { ...manifest.factions, [factionId]: { ...manifest.factions[factionId]!, ...entry } }
    }
  };
}

export function withFunds(state: GameState, funds: number, factionId: FactionId = red): GameState {
  return { ...state, treasuries: { ...state.treasuries, [factionId]: { ...state.treasuries[factionId], funds } } };
}

/** A store with red planning this state's turn, showing the Manifest as a list or a tree once chosen. */
export function planningStore(state: GameState = started(), view?: ManifestViewMode) {
  const game = {
    assignments: { [blue]: "computer" as const, [red]: "local-human" as const },
    gameId: testGame,
    history: [],
    ready: [],
    scenarioId: frontId,
    state
  };
  const session: Session = { draft: { cursor: {}, plan: { entries: [] } }, factionId: red, game, phase: "planning" };
  const store = testStore({ game: { session } }, shippedRegistry());
  if (view !== undefined) store.dispatch(manifestViewChosen(view));
  return store;
}

export const planOf = (store: ReturnType<typeof planningStore>): PlanningSession["draft"]["plan"]["entries"] =>
  (store.getState().game.session as PlanningSession).draft.plan.entries;

/** The store last drawn, for `toScreen`. */
let shown: ReturnType<typeof planningStore> | undefined;

export function inStore(store: ReturnType<typeof planningStore>, ui: ReactNode) {
  shown = store;
  return render(<Provider store={store}>{ui}</Provider>);
}

/** Sends an action to the store last drawn (a report's link opening an item, say). */
export function toScreen(action: UnknownAction): void {
  if (shown === undefined) throw new Error("Nothing is drawn.");
  shown.dispatch(action);
}

/** Each test starts with its own store. */
export function resetScreen(): void {
  shown = undefined;
}
