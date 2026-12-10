import type { Lesson } from "./machine";
import {
  airOffer,
  fightsForGoal,
  manifestChoice,
  peaceWith,
  farmSite,
  shortOfMen,
  threat,
  unheldGoalCity
} from "./facts";
import { firstOrderSteps } from "./steps";
import { airSteps, farmSteps, manifestSteps, marchHolds, marchSteps, peaceSteps, wonSteps } from "./lessonSteps";

/** How many lessons begin in one turn (the `won` lesson is not counted): one or two mechanics, never a pile. */
export const lessonsPerTurn = 2;

/** The turn the farms lesson is shown by, whatever the player has done. */
const farmsByTurn = 4;
/** The turn the Manifest lesson is first shown. */
const manifestFromTurn = 4;

/**
 * The guide's lessons, in the order they are offered. Each starts on the problem it solves (the
 * board decides, never the screen alone), so a mechanic is shown when the player meets it. To add
 * one: see `README.md`.
 */
export const lessons: readonly Lesson[] = [
  {
    id: "first-orders",
    starts: ({ state }) => state.turnNumber === 1,
    steps: firstOrderSteps
  },
  {
    id: "air-support",
    starts: (context, observation) =>
      context.state.turnNumber >= 2 && fightsForGoal(context, observation) && airOffer(context) !== undefined,
    steps: airSteps
  },
  {
    id: "peace",
    starts: (context) => {
      const found = threat(context);
      return context.state.turnNumber >= 3 && found !== undefined && !peaceWith(context, found.rival, true);
    },
    steps: peaceSteps
  },
  {
    id: "march",
    starts: marchHolds,
    steps: marchSteps
  },
  {
    id: "farms",
    starts: (context) =>
      farmSite(context) !== undefined &&
      ((context.state.turnNumber >= 2 && shortOfMen(context)) || context.state.turnNumber >= farmsByTurn),
    steps: farmSteps
  },
  {
    id: "manifest",
    starts: (context) =>
      context.state.turnNumber >= manifestFromTurn && unheldGoalCity(context) !== undefined && manifestChoice(context),
    steps: manifestSteps
  },
  {
    id: "won",
    starts: (_context, observation) => observation.over?.won === true,
    steps: wonSteps
  }
];
