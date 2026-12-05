import type { FactionId, GameState, Order, Scenario, TerritoryId } from "../engine/types";
import type { MessageKey } from "../i18n";
import { territoryName } from "../presentation/text";
import type { Course } from "./course";
import { steps } from "./steps";

/**
 * The guided first turn as a pure machine (no React, no clock, no randomness): the run so far, the
 * board and what the player is doing go in; the run, the step now and what it points at come out.
 * The steps are data (`steps.ts`); this file only walks them. Everything is chosen from the
 * board, so one state gives one answer.
 */

/** A step of the guide. Add the id here, its words to the catalog and its entry to `steps.ts`. */
export type StepId = "open" | "tick" | "attack" | "recruit" | "end" | "report";

/** A thing in a card or the bottom bar that a step can point at; `targets.ts` finds it on screen. */
export type ElementName = "tick" | "move" | "pick" | "give" | "invade" | "recruit" | "end-turn" | "send" | "battle" | "report";

/** What a step points at: a place on the map (the guide ring), or a control (a ring round it). */
export type Pointer =
  | { readonly kind: "place"; readonly territoryId: TerritoryId }
  | { readonly kind: "element"; readonly element: ElementName; readonly territoryId?: TerritoryId };

/** The guide's progress in one game. `done` only grows; skipping or finishing ends the run. */
export interface TutorialRun {
  readonly done: readonly StepId[];
  readonly ended?: "finished" | "skipped";
  readonly gameId: string;
  /** The turn it began on: the run is over once the game moves past it. */
  readonly turn: number;
}

/** What the player is doing, read from the screen. */
export interface Observation {
  /** A battle of the report is open. */
  readonly battleOpen?: boolean;
  /** Battles in the report (the results scene). */
  readonly battles: number;
  /** Which card shows: a place's, the Orders list, none, or any other. */
  readonly card: "none" | "place" | "orders" | "report" | "other";
  /** Move or attack is open and waiting for its target. */
  readonly choosing: boolean;
  /** The place whose card is open. */
  readonly opened?: TerritoryId;
  /** The orders given this turn. */
  readonly plan: readonly Order[];
  readonly scene: "planning" | "results";
  /** Units ticked in the opened place. */
  readonly ticked: number;
}

/** What a step needs to know of the game. */
export interface Context {
  readonly course: Course;
  readonly factionId: FactionId;
  readonly scenario: Scenario;
  readonly state: GameState;
}

/** The step now, as the screen shows it. */
export interface StepView {
  readonly id: StepId;
  /** Which step of how many, counting from 1. */
  readonly index: number;
  readonly line: MessageKey;
  readonly pointer: Pointer;
  readonly total: number;
  readonly values: Readonly<Record<string, string>>;
}

/** One step of the guide, as data. */
export interface StepDefinition {
  readonly id: StepId;
  /** Whether this game has the step at all (no legal attack: no attack step). */
  readonly applies: (context: Context, observation: Observation) => boolean;
  /** Finished by what the player did, whatever order they did it in. Once true, it stays so. */
  readonly done: (context: Context, observation: Observation) => boolean;
  /** Which part of the turn: a step is shown only in its scene. */
  readonly scene: Observation["scene"];
  /** The line to say and what to point at, from where the player is now. */
  readonly show: (context: Context, observation: Observation) => { readonly line: MessageKey; readonly pointer: Pointer; readonly place?: TerritoryId };
}

/** A run for a game, at its first step. */
export function begin(gameId: string, turn: number): TutorialRun {
  return { done: [], gameId, turn };
}

/** The run ended by the player's own Skip. */
export function skip(run: TutorialRun): TutorialRun {
  return run.ended === undefined ? { ...run, ended: "skipped" } : run;
}

/** The run, and what it says now: nothing once it has ended. */
export interface Reading {
  readonly run: TutorialRun;
  readonly step?: StepView;
}

/**
 * Reads the run against what the player is doing: every step the player has done, in whatever
 * order, is marked; the first one left is the step now. A step that does not apply to this board
 * is passed over. When none is left the run is finished, and a game that has moved past the turn
 * it began on is finished too.
 */
export function read(context: Context, run: TutorialRun, observation: Observation): Reading {
  if (run.ended !== undefined) return { run };
  // Once the next turn is being planned the guide is over; the report of this one still has its step.
  if (observation.scene === "planning" && context.state.turnNumber !== run.turn) return { run: { ...run, ended: "finished" } };
  const here = steps.filter((step) => step.applies(context, observation));
  // By the results, every step of the planning is behind the player.
  const done = steps.filter((step) => run.done.includes(step.id) || (observation.scene === "results" && step.scene === "planning") || step.done(context, observation)).map((step) => step.id);
  const next = observation.scene === "results" ? here.filter((step) => step.scene === "results") : here;
  const left = next.filter((step) => !done.includes(step.id));
  const current = left[0];
  const progressed = done.length === run.done.length && done.every((id) => run.done.includes(id)) ? run : { ...run, done: steps.map((step) => step.id).filter((id) => done.includes(id)) };
  if (current === undefined) return observation.scene === "results" ? { run: { ...progressed, ended: "finished" } } : { run: progressed };
  const shown = current.show(context, observation);
  const counted = steps.filter((step) => step.applies(context, observation));
  return {
    run: progressed,
    step: {
      id: current.id,
      index: counted.findIndex((step) => step.id === current.id) + 1,
      line: shown.line,
      pointer: shown.pointer,
      total: counted.length,
      values: shown.place === undefined ? {} : { place: territoryName(context.scenario, shown.place) }
    }
  };
}
