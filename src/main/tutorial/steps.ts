import "../i18n/en/tutorial";
import type { Context, Observation, StepDefinition } from "./machine";

/**
 * The steps of the first lesson (`first-orders`), in order, as data. The other lessons' are in
 * `lessonSteps.ts`. A step says whether the game has it (`applies`), what
 * the player must have done for it to be over (`done`, judged on what the player did whatever
 * the order), and the one line and pointer to show now (`show`). To add a step: add its id to
 * `StepId`, its line to `i18n/en/tutorial.ts`, an `ElementName` and its selectors to
 * `targets.ts` if it points into a card, and an entry here; the machine needs no change.
 */

/** The side has idle ground forces at the place. */
function hasIdleAt(context: Context, territoryId: string | undefined): boolean {
  return territoryId !== undefined && context.course.waiting.some((id) => id === territoryId);
}

const moved = (observation: Observation): boolean => observation.plan.some((order) => order.kind === "move");

const open: StepDefinition = {
  applies: ({ course }) => course.origin !== undefined,
  done: (_context, observation) => observation.opened !== undefined || observation.plan.length > 0,
  id: "open",
  scene: "planning",
  show: ({ course }) => ({
    line: "tutorial.open",
    place: course.origin as NonNullable<typeof course.origin>,
    pointer: { kind: "place", territoryId: course.origin as NonNullable<typeof course.origin> }
  })
};

const tick: StepDefinition = {
  applies: ({ course }) => course.origin !== undefined,
  // Going straight to the enemy place counts: its Invade card has the units to send.
  done: ({ course }, observation) =>
    observation.ticked > 0 ||
    moved(observation) ||
    (observation.card === "place" && observation.opened === course.target),
  id: "tick",
  scene: "planning",
  show: (context, observation) => {
    const origin = context.course.origin as NonNullable<typeof context.course.origin>;
    if (observation.card === "place" && hasIdleAt(context, observation.opened))
      return { line: "tutorial.tick", pointer: { element: "tick", kind: "element" } };
    return { line: "tutorial.open", place: origin, pointer: { kind: "place", territoryId: origin } };
  }
};

const attack: StepDefinition = {
  applies: ({ course }) => course.target !== undefined,
  done: ({ course }, observation) =>
    observation.plan.some((order) => order.kind === "move" && course.attackable.includes(order.to)),
  id: "attack",
  scene: "planning",
  show: ({ course }, observation) => {
    const origin = course.origin as NonNullable<typeof course.origin>;
    const target = course.target as NonNullable<typeof course.target>;
    const here = observation.card === "place" && observation.opened === origin;
    // The player tapped the enemy place itself: its Invade card has the units and the attack.
    if (observation.card === "place" && observation.opened === target)
      return {
        line: "tutorial.attack",
        place: target,
        pointer: { element: "invade", kind: "element", territoryId: origin }
      };
    if (here && observation.choosing)
      return {
        line: "tutorial.attack",
        place: target,
        pointer: { element: "pick", kind: "element", territoryId: target }
      };
    if (here && observation.ticked > 0)
      return { line: "tutorial.attack", place: target, pointer: { element: "move", kind: "element" } };
    if (here) return { line: "tutorial.tick", pointer: { element: "tick", kind: "element" } };
    return { line: "tutorial.open", place: origin, pointer: { kind: "place", territoryId: origin } };
  }
};

const recruit: StepDefinition = {
  applies: ({ course }) => course.recruitAt !== undefined,
  done: (_context, observation) => observation.plan.some((order) => order.kind === "recruit"),
  id: "recruit",
  scene: "planning",
  show: ({ course }, observation) => {
    const at = course.recruitAt as NonNullable<typeof course.recruitAt>;
    const here = observation.card === "place" && observation.opened === at && !observation.choosing;
    return {
      line: "tutorial.recruit",
      place: at,
      pointer: here ? { element: "recruit", kind: "element" } : { kind: "place", territoryId: at }
    };
  }
};

const end: StepDefinition = {
  applies: () => true,
  done: (_context, observation) => observation.scene === "results",
  id: "end",
  scene: "planning",
  show: (_context, observation) =>
    observation.card === "orders"
      ? { line: "tutorial.send", pointer: { element: "send", kind: "element" } }
      : { line: "tutorial.end", pointer: { element: "end-turn", kind: "element" } }
};

const report: StepDefinition = {
  // Before the turn is over nobody knows whether a battle was fought, so it counts; after, only if one was.
  applies: (_context, observation) => observation.scene === "planning" || observation.battles > 0,
  done: (_context, observation) => observation.battleOpen === true,
  id: "report",
  scene: "results",
  show: (_context, observation) => ({
    line: "tutorial.report",
    pointer: { element: observation.card === "report" ? "battle" : "report", kind: "element" }
  })
};

/** The first turn's lesson: open a place, tick, attack, recruit, end the turn, read the report. */
export const firstOrderSteps: readonly StepDefinition[] = [open, tick, attack, recruit, end, report];
