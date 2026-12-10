import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { exitGame, returnHome } from "./gameActions";

/** A lesson of the guide: one mechanic, shown when the player meets the problem it solves. Add it in `tutorial/lessons.ts`. */
export type LessonId = "first-orders" | "air-support" | "peace" | "march" | "farms" | "manifest" | "won";

/** A step of a lesson. Add the id here, its words to the catalog and its entry to the lesson's steps in `tutorial/lessons.ts`. */
export type StepId =
  | "open"
  | "tick"
  | "attack"
  | "recruit"
  | "end"
  | "report"
  | "air-open"
  | "air-fly"
  | "peace-open"
  | "peace-offer"
  | "march-open"
  | "march-send"
  | "farms-open"
  | "farms-build"
  | "manifest-open"
  | "manifest-pick"
  | "won";

/** The guide's progress in one game. `finished` and `ended` only grow; skipping or finishing ends the run. */
export interface TutorialRun {
  /** Steps done this turn. */
  readonly done: readonly StepId[];
  readonly ended?: "finished" | "skipped";
  /** Lessons finished or passed over, in this game. */
  readonly finished: readonly LessonId[];
  readonly gameId: string;
  /** Lessons started this turn, in order, at most `lessonsPerTurn`. */
  readonly lessons: readonly LessonId[];
  /** The turn being guided. */
  readonly turn: number;
}

/**
 * Where the guide stands, kept above the screens because it spans two of them (planning, then
 * the report). The only part of the guide that loads with the app: everything that decides
 * anything (`tutorial/machine.ts`, `tutorial/Tutorial.tsx`) loads on demand. `wanted` is set only by the local entrances (the Start screen's Tutorial button, Menu's row), so a
 * game the guide was never asked for, an online one above all, never starts one.
 */
export interface TutorialState {
  /** Someone asked for the guide and the next local game or the one on screen should have it. */
  readonly wanted: boolean;
  readonly run?: TutorialRun;
}

const initialState: TutorialState = { wanted: false };

const tutorialSlice = createSlice({
  name: "tutorial",
  initialState,
  reducers: {
    /** The guide is asked for: its entrance was pressed. */
    wanted: (state) => ({ ...state, wanted: true }),
    /** The guide's state, replaced whole (by the guide itself, once loaded). */
    set: (_state, action: PayloadAction<TutorialState>) => action.payload
  },
  // Leaving a game ends its guide; the device's memory (`tutorial/memory.ts`) is what persists.
  extraReducers: (builder) => {
    builder.addCase(exitGame, () => initialState).addCase(returnHome, () => initialState);
  }
});

export const { set: tutorialSet, wanted: tutorialWanted } = tutorialSlice.actions;
export const tutorialReducer = tutorialSlice.reducer;

/** The guide is on, or about to be, for this game: the first prompt stands down. */
export function guideHolds(state: { readonly tutorial: TutorialState }, gameId: string): boolean {
  return state.tutorial.wanted || state.tutorial.run?.gameId === gameId;
}

/** The guide has work to do on screen: asked for, or running. */
export function guideLive(state: { readonly tutorial: TutorialState }): boolean {
  return state.tutorial.wanted || (state.tutorial.run !== undefined && state.tutorial.run.ended === undefined);
}
