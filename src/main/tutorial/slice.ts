import type { UnknownAction } from "@reduxjs/toolkit";
import type { TutorialRun } from "./machine";

/**
 * Where the guide stands, kept above the screens because it spans two of them (planning, then
 * the report). The only part of the guide that loads with the app, so it is a few lines of plain
 * reducer: everything that decides anything (`machine.ts`, `Tutorial.tsx`) loads on demand.
 * `wanted` is set only by the local entrances (the Start screen's Show me how, Menu's row), so a
 * game the guide was never asked for, an online one above all, never starts one.
 */
export interface TutorialState {
  /** Someone asked for the guide and the next local game or the one on screen should have it. */
  readonly wanted: boolean;
  readonly run?: TutorialRun;
}

const initialState: TutorialState = { wanted: false };

/** The guide is asked for: its entrance was pressed. */
export const tutorialWanted = () => ({ type: "tutorial/wanted" as const });

/** The guide's state, replaced whole (by the guide itself, once loaded). */
export const tutorialSet = (state: TutorialState) => ({ payload: state, type: "tutorial/set" as const });

/** Leaving a game ends its guide; the device's memory (`memory.ts`) is what persists. */
export function tutorialReducer(state: TutorialState = initialState, action: UnknownAction): TutorialState {
  switch (action.type) {
    case "tutorial/wanted":
      return { ...state, wanted: true };
    case "tutorial/set":
      return action["payload"] as TutorialState;
    case "game/exitGame":
    case "game/returnHome":
      return initialState;
    default:
      return state;
  }
}

/** The guide is on, or about to be, for this game: the first prompt stands down. */
export function guideHolds(state: { readonly tutorial: TutorialState }, gameId: string): boolean {
  return state.tutorial.wanted || state.tutorial.run?.gameId === gameId;
}

/** The guide has work to do on screen: asked for, or running. */
export function guideLive(state: { readonly tutorial: TutorialState }): boolean {
  return state.tutorial.wanted || (state.tutorial.run !== undefined && state.tutorial.run.ended === undefined);
}
