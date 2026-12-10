import type { FactionId, GameState, Order, Scenario, TerritoryId } from "../engine/types";
import type { MessageKey } from "../i18n";
import { territoryName } from "../presentation/words/names";
import type { LessonId, StepId, TutorialRun } from "../state/tutorialSlice";
import type { Course } from "./course";
import type { GoalPlaces } from "./goal";
import { lessons, lessonsPerTurn } from "./lessons";

/**
 * The guide as a pure machine (no React, no clock, no randomness): the run so far, the board and
 * what the player is doing go in; the run, the step now and what it points at come out. The
 * lessons and their steps are data (`lessons.ts`, `steps.ts`, `lessonSteps.ts`); this file only
 * walks them. Everything is chosen from the board, so one state gives one answer.
 */

/** A thing in a card or the bottom bar that a step can point at; `targets.ts` finds it on screen. */
export type ElementName =
  | "tick"
  | "move"
  | "pick"
  | "give"
  | "invade"
  | "recruit"
  | "end-turn"
  | "send"
  | "battle"
  | "report"
  | "air-support"
  | "world-diplomacy"
  | "draft-send"
  | "develop"
  | "world-manifest"
  | "manifest-start"
  | "finish";

/** What a step points at: a place on the map (the guide ring), or a control (a ring round it). */
export type Pointer =
  | { readonly kind: "place"; readonly territoryId: TerritoryId }
  | {
      readonly kind: "element";
      readonly element: ElementName;
      /** What the control is named for, when the card holds several alike (a development's id). */
      readonly detail?: string;
      readonly territoryId?: TerritoryId;
    };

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
  /** The game is over (the results screen): whether the viewer is among the winners. */
  readonly over?: { readonly won: boolean };
  /** The orders given this turn. */
  readonly plan: readonly Order[];
  readonly scene: "planning" | "results";
  /** Units ticked in the opened place. */
  readonly ticked: number;
  /** The tab of the World card, while that card is open. */
  readonly world?: "manifest" | "diplomacy" | "standing";
}

/** What a step needs to know of the game. */
export interface Context {
  readonly course: Course;
  readonly factionId: FactionId;
  /** What the side's victory goal asks it to hold. */
  readonly goal: GoalPlaces;
  readonly scenario: Scenario;
  readonly state: GameState;
}

/** The step now, as the screen shows it. */
export interface StepView {
  /** Its Skip button reads this when set (the last line's Done). */
  readonly close?: MessageKey;
  readonly id: StepId;
  readonly lesson: LessonId;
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
  readonly show: (
    context: Context,
    observation: Observation
  ) => {
    readonly close?: MessageKey;
    readonly line: MessageKey;
    readonly pointer: Pointer;
    readonly place?: TerritoryId;
    /** A name the line speaks of: a place, a side or a city, already in words. */
    readonly target?: string;
  };
}

/** One lesson: a mechanic shown when the player meets the problem it solves. */
export interface Lesson {
  readonly id: LessonId;
  /** Whether it starts now: judged on the board being planned (or the results), never on the screen alone. */
  readonly starts: (context: Context, observation: Observation) => boolean;
  readonly steps: readonly StepDefinition[];
}

/** A run for a game, at its first lesson. */
export function begin(gameId: string, turn: number): TutorialRun {
  return { done: [], finished: [], gameId, lessons: [], turn };
}

/** The run ended by the player's own Skip. */
export function skip(run: TutorialRun): TutorialRun {
  return run.ended === undefined ? { ...run, ended: "skipped" } : run;
}

/** The run ended by Done on the last line: the guide was seen through. */
export function finish(run: TutorialRun): TutorialRun {
  return run.ended === undefined ? { ...run, ended: "finished" } : run;
}

/** The run, and what it says now: nothing once it has ended. */
export interface Reading {
  readonly run: TutorialRun;
  readonly step?: StepView;
}

const union = <Item>(a: readonly Item[], b: readonly Item[]): readonly Item[] => [...new Set([...a, ...b])];

const allSteps = lessons.flatMap((lesson) => lesson.steps.map((step) => step.id));

/**
 * Reads the run against what the player is doing. A new turn moves the lessons of the last one to
 * `finished`. The current lesson is the first begun this turn with a step left; when there is
 * none and the turn has room, the first lesson whose problem the board shows begins (the `won`
 * lesson aside, at most `lessonsPerTurn` a turn). In a lesson every step the player has done, in
 * whatever order, is marked, and the first one left is the step now. A step that does not apply
 * to this board is passed over. When no lesson has a step left the run stays open for the next
 * problem, until the player wins or skips.
 */
export function read(context: Context, run: TutorialRun, observation: Observation): Reading {
  if (run.ended !== undefined) return { run };
  const results = observation.scene === "results";
  const turn = context.state.turnNumber;
  const fresh =
    !results && turn !== run.turn
      ? { ...run, done: [], finished: union(run.finished, run.lessons), lessons: [], turn }
      : run;
  const byId = (id: LessonId): Lesson => lessons.find((lesson) => lesson.id === id) as Lesson;
  // By the results, every step of the planning is behind the player.
  const isDone = (step: StepDefinition, done: readonly StepId[]): boolean =>
    done.includes(step.id) || (results && step.scene === "planning") || step.done(context, observation);
  const left = (lesson: Lesson, done: readonly StepId[]): readonly StepDefinition[] =>
    lesson.steps.filter(
      (step) => step.applies(context, observation) && (!results || step.scene === "results") && !isDone(step, done)
    );
  const marked = (current: TutorialRun): readonly StepId[] => {
    const done = new Set(current.done);
    for (const lesson of current.lessons.map(byId))
      for (const step of lesson.steps) if (isDone(step, current.done)) done.add(step.id);
    return allSteps.filter((id) => done.has(id));
  };
  let now = fresh;
  let done = marked(now);
  let lesson = now.lessons.map(byId).find((each) => left(each, done).length > 0);
  if (lesson === undefined) {
    const room = now.lessons.filter((id) => id !== "won").length < lessonsPerTurn;
    const next = lessons.find(
      (each) =>
        !now.finished.includes(each.id) &&
        !now.lessons.includes(each.id) &&
        (each.id === "won" ? results : room && !results) &&
        each.starts(context, observation) &&
        left(each, done).length > 0
    );
    if (next !== undefined) {
      now = { ...now, lessons: [...now.lessons, next.id] };
      done = marked(now);
      lesson = next;
    }
  }
  const progressed =
    done.length === now.done.length && done.every((id, at) => now.done[at] === id) ? now : { ...now, done };
  if (lesson === undefined) return { run: progressed };
  const [current] = left(lesson, done);
  if (current === undefined) return { run: progressed };
  const shown = current.show(context, observation);
  const counted = lesson.steps.filter((step) => step.applies(context, observation));
  const values: Record<string, string> = {
    ...(shown.place === undefined ? {} : { place: territoryName(context.scenario, shown.place) }),
    ...(shown.target === undefined ? {} : { target: shown.target })
  };
  return {
    run: progressed,
    step: {
      ...(shown.close === undefined ? {} : { close: shown.close }),
      id: current.id,
      index: counted.findIndex((step) => step.id === current.id) + 1,
      lesson: lesson.id,
      line: shown.line,
      pointer: shown.pointer,
      total: counted.length,
      values
    }
  };
}
