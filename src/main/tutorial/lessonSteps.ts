import "../i18n/en/tutorial";
import { requireFaction } from "../engine/lookup";
import type { Order } from "../engine/types";
import { territoryName } from "../presentation/words/names";
import { airOffer, cityName, farmSite, peaceHolds, peaceWith, shortOfMen, threat, unheldGoalCity } from "./facts";
import type { Context, Observation, StepDefinition } from "./machine";

/**
 * The steps of the other lessons (`lessons.ts`), as data, in the same form as `steps.ts`. A lesson
 * judges whether it starts; its steps only judge whether they apply (the problem is still there),
 * whether the player has done them, and what to point at. Each step also counts as done when the
 * lesson's own goal is met, so doing the thing out of order finishes the lesson.
 */

const flew = (order: Order): boolean => order.kind === "air-mission" && order.mission.kind === "support";
const flown = (observation: Observation): boolean => observation.plan.some(flew);

/** The first place the goal asks for, in words. */
const goalName = (context: Context): string => {
  const [first] = context.goal.territories;
  return first === undefined ? "" : territoryName(context.scenario, first);
};

const airOpen: StepDefinition = {
  applies: (context) => airOffer(context) !== undefined,
  done: (context, observation) =>
    flown(observation) || (observation.card === "place" && observation.opened === airOffer(context)?.from),
  id: "air-open",
  scene: "planning",
  show: (context) => {
    const offer = airOffer(context) as NonNullable<ReturnType<typeof airOffer>>;
    return {
      line: "tutorial.air.open",
      place: offer.from,
      pointer: { kind: "place", territoryId: offer.from },
      target: territoryName(context.scenario, offer.over)
    };
  }
};

const airFly: StepDefinition = {
  applies: (context) => airOffer(context) !== undefined,
  done: (_context, observation) => flown(observation),
  id: "air-fly",
  scene: "planning",
  show: (context, observation) => {
    const offer = airOffer(context) as NonNullable<ReturnType<typeof airOffer>>;
    const over = territoryName(context.scenario, offer.over);
    // The card of another place: back to the aircraft's own.
    if (observation.card !== "place" || observation.opened !== offer.from)
      return {
        line: "tutorial.air.open",
        place: offer.from,
        pointer: { kind: "place", territoryId: offer.from },
        target: over
      };
    return {
      line: "tutorial.air.fly",
      pointer: { detail: offer.unitId, element: "air-support", kind: "element" },
      target: over
    };
  }
};

const peaceOpen: StepDefinition = {
  applies: (context) => threat(context) !== undefined,
  done: (context, observation) => {
    const found = threat(context);
    return observation.world === "diplomacy" || (found !== undefined && peaceWith(context, found.rival, true));
  },
  id: "peace-open",
  scene: "planning",
  show: (context) => {
    const { rival, seat } = threat(context) as NonNullable<ReturnType<typeof threat>>;
    return {
      line: "tutorial.peace.open",
      place: seat,
      pointer: { element: "world-diplomacy", kind: "element" },
      target: requireFaction(context.scenario, rival).name
    };
  }
};

const peaceOffer: StepDefinition = {
  applies: (context) => threat(context) !== undefined,
  done: (context) => {
    const found = threat(context);
    return found !== undefined && peaceWith(context, found.rival, true);
  },
  id: "peace-offer",
  scene: "planning",
  show: (context, observation) => {
    const { rival, seat } = threat(context) as NonNullable<ReturnType<typeof threat>>;
    const name = requireFaction(context.scenario, rival).name;
    if (observation.world !== "diplomacy")
      return {
        line: "tutorial.peace.open",
        place: seat,
        pointer: { element: "world-diplomacy", kind: "element" },
        target: name
      };
    return {
      line: "tutorial.peace.offer",
      pointer: { detail: rival, element: "draft-send", kind: "element" },
      target: name
    };
  }
};

const seatOf = (context: Context) => requireFaction(context.scenario, context.factionId).seatTerritoryId;
const marched = (context: Context, observation: Observation): boolean =>
  observation.plan.some((order) => order.kind === "move" && order.from === seatOf(context));

/** The goal names a place to march to, the peace is in force and the seat holds idle forces. */
function marchHolds(context: Context): boolean {
  return (
    context.goal.territories.length > 0 &&
    peaceHolds(context) &&
    context.course.waiting.some((id) => id === seatOf(context))
  );
}

const marchOpen: StepDefinition = {
  applies: marchHolds,
  done: (context, observation) =>
    marched(context, observation) || (observation.card === "place" && observation.opened === seatOf(context)),
  id: "march-open",
  scene: "planning",
  show: (context) => {
    const seat = seatOf(context) as NonNullable<ReturnType<typeof seatOf>>;
    return { line: "tutorial.march.open", place: seat, pointer: { kind: "place", territoryId: seat } };
  }
};

const marchSend: StepDefinition = {
  applies: marchHolds,
  done: marched,
  id: "march-send",
  scene: "planning",
  show: (context, observation) => {
    const seat = seatOf(context) as NonNullable<ReturnType<typeof seatOf>>;
    const target = goalName(context);
    if (observation.card !== "place" || observation.opened !== seat)
      return { line: "tutorial.march.open", place: seat, pointer: { kind: "place", territoryId: seat } };
    const line = "tutorial.march.send" as const;
    return observation.ticked > 0
      ? { line, pointer: { element: "move", kind: "element" }, target }
      : { line, pointer: { element: "tick", kind: "element" }, target };
  }
};

const grew = (context: Context, observation: Observation): boolean =>
  observation.plan.some(
    (order) =>
      order.kind === "build" &&
      order.project.kind === "development" &&
      order.project.developmentId === farmSite(context)?.developmentId
  );

const farmsOpen: StepDefinition = {
  applies: (context) => farmSite(context) !== undefined,
  done: (context, observation) =>
    grew(context, observation) ||
    (observation.card === "place" && observation.opened === farmSite(context)?.territoryId),
  id: "farms-open",
  scene: "planning",
  show: (context) => {
    const site = farmSite(context) as NonNullable<ReturnType<typeof farmSite>>;
    return {
      line: shortOfMen(context) ? "tutorial.farms.short" : "tutorial.farms.plain",
      place: site.territoryId,
      pointer: { kind: "place", territoryId: site.territoryId }
    };
  }
};

const farmsBuild: StepDefinition = {
  applies: (context) => farmSite(context) !== undefined,
  done: grew,
  id: "farms-build",
  scene: "planning",
  show: (context, observation) => {
    const site = farmSite(context) as NonNullable<ReturnType<typeof farmSite>>;
    if (observation.card !== "place" || observation.opened !== site.territoryId)
      return {
        line: shortOfMen(context) ? "tutorial.farms.short" : "tutorial.farms.plain",
        place: site.territoryId,
        pointer: { kind: "place", territoryId: site.territoryId }
      };
    return {
      line: "tutorial.farms.build",
      pointer: {
        detail: context.scenario.index.development.get(site.developmentId)?.name ?? "",
        element: "develop",
        kind: "element",
        territoryId: site.territoryId
      }
    };
  }
};

const manifestOpen: StepDefinition = {
  applies: (context) => unheldGoalCity(context) !== undefined,
  done: (_context, observation) =>
    observation.world === "manifest" || observation.plan.some((order) => order.kind === "manifest"),
  id: "manifest-open",
  scene: "planning",
  show: (context) => ({
    line: "tutorial.manifest.open",
    pointer: { element: "world-manifest", kind: "element" },
    target: cityName(context.scenario, unheldGoalCity(context) as NonNullable<ReturnType<typeof unheldGoalCity>>)
  })
};

const manifestPick: StepDefinition = {
  applies: (context) => unheldGoalCity(context) !== undefined,
  done: (_context, observation) => observation.plan.some((order) => order.kind === "manifest"),
  id: "manifest-pick",
  scene: "planning",
  show: (context, observation) =>
    observation.world === "manifest"
      ? { line: "tutorial.manifest.pick", pointer: { element: "manifest-start", kind: "element" } }
      : {
          line: "tutorial.manifest.open",
          pointer: { element: "world-manifest", kind: "element" },
          target: cityName(context.scenario, unheldGoalCity(context) as NonNullable<ReturnType<typeof unheldGoalCity>>)
        }
};

const won: StepDefinition = {
  applies: (_context, observation) => observation.over?.won === true,
  // Only the player's Done ends it (the guide's `finish`).
  done: () => false,
  id: "won",
  scene: "results",
  show: () => ({
    close: "tutorial.done",
    line: "tutorial.won",
    pointer: { element: "finish", kind: "element" }
  })
};

export const airSteps: readonly StepDefinition[] = [airOpen, airFly];
export const peaceSteps: readonly StepDefinition[] = [peaceOpen, peaceOffer];
export { marchHolds };
export const marchSteps: readonly StepDefinition[] = [marchOpen, marchSend];
export const farmSteps: readonly StepDefinition[] = [farmsOpen, farmsBuild];
export const manifestSteps: readonly StepDefinition[] = [manifestOpen, manifestPick];
export const wonSteps: readonly StepDefinition[] = [won];
