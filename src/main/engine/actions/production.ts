import {
  allProjects,
  buildableId,
  buildRefusal,
  isCapital,
  projectCost,
  validateBuildOrder,
  withBuildOrders
} from "../economy/catalogue";
import { recruitPrice } from "../manifest/effects";
import { shortfall } from "../economy/resources";
import { upkeepProblem } from "../economy/upkeep";
import { requireBuilding, requireDevelopment, subTerritoriesOf } from "../lookup";
import { recruitSiteProblem, recruitSlots } from "../recruitment/sites";
import { typeLock } from "../recruitment/typeLocks";
import { canAfford } from "../resources";
import type {
  BuildOrder,
  BuildProject,
  FactionId,
  GameState,
  Order,
  QueueItem,
  RecruitOrder,
  ResourceId,
  Resources,
  Scenario,
  SubTerritoryDefinition,
  TerritoryId
} from "../types";
import { available, balanceAfter, refused } from "./plan";
import type { Availability, BuildChoice, RecruitChoice } from "./types";

/** What a place can recruit and build this turn, judged against the plan. */

/** What a balance lacks of a price, as the `resources-short` refusal. */
function shortOf(balance: Resources, price: Resources): Availability {
  const missing = Object.entries(shortfall(balance, price)) as [ResourceId, number][];
  return refused({ code: "resources-short", short: missing.map(([resourceId, amount]) => ({ amount, resourceId })) });
}

/**
 * Each unit type the faction may raise, with why it can't be recruited in the
 * territory now: the site, the type's locks, the territory's slots used by the plan, the money
 * the plan leaves, and next turn's upkeep. Types the faction never raises are left out.
 */
export function recruitChoices(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  territoryId: TerritoryId,
  planned: readonly Order[]
): readonly RecruitChoice[] {
  if (scenario.recruitment === undefined) return [];
  const site = recruitSiteProblem(scenario, view, factionId, territoryId);
  const slots = recruitSlots(scenario, view, territoryId);
  const used = planned.filter(
    (order) => order.kind === "recruit" && order.factionId === factionId && order.territoryId === territoryId
  ).length;
  const left = balanceAfter(scenario, view, factionId, planned);
  return scenario.unitTypes
    .flatMap((type) =>
      type.recruit !== undefined &&
      (type.recruit.factionIds === undefined || type.recruit.factionIds.includes(factionId))
        ? [{ cost: recruitPrice(scenario, view, factionId, type.id), type }]
        : []
    )
    .map(({ cost, type }): RecruitChoice => {
      const choice = (availability: Availability): RecruitChoice => ({ availability, unitTypeId: type.id });
      if (site !== undefined) return choice(refused(site));
      const lock = typeLock(scenario, view, factionId, territoryId, type);
      if (lock.refusals.length > 0) return choice(refused({ code: "recruit-locked", refusals: lock.refusals }));
      if (used >= slots) return choice(refused({ code: "recruit-slots-full", slots }));
      if (left !== undefined && !canAfford(left, cost)) return choice(shortOf(left, cost));
      const order: RecruitOrder = { factionId, kind: "recruit", territoryId, unitTypeId: type.id };
      const upkeep = upkeepProblem(scenario, view, factionId, [...planned, order]);
      return choice(upkeep === undefined ? available : refused(upkeep));
    });
}

/**
 * The state as if the plan's Build orders were queued and paid, with the Recruit and
 * Replenish orders' price also taken from the treasury, so a build is never offered with money
 * the rest of the plan needs.
 */
export function previewState(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  planned: readonly Order[]
): GameState {
  const builds = planned.filter(
    (order): order is BuildOrder => order.kind === "build" && order.factionId === factionId
  );
  const basket = balanceAfter(
    scenario,
    view,
    factionId,
    planned.filter((order) => order.kind !== "build")
  );
  const paid: GameState =
    basket === undefined ? view : { ...view, treasuries: { ...view.treasuries, [factionId]: basket } };
  return withBuildOrders(scenario, paid, builds);
}

/** A project the district could ever take; a capital-only building elsewhere or a city-only one without a city is left out. */
export function possibleHere(scenario: Scenario, sub: SubTerritoryDefinition, project: BuildProject): boolean {
  const hasCity = sub.cityIds.length > 0;
  const id = buildableId(project);
  if (id === undefined || !sub.buildable.includes(id)) return false;
  switch (project.kind) {
    case "building": {
      const building = requireBuilding(scenario, project.buildingId);
      return (!building.capitalOnly || isCapital(scenario, sub)) && (!building.cityOnly || hasCity);
    }
    case "development":
      return hasCity || !requireDevelopment(scenario, project.developmentId).cityOnly;
    default:
      // Improvements: the district's list decides. Link works have no `buildable` id and never get here.
      return true;
  }
}

/**
 * The turn at whose end a project added to this queue would stand. Only the head advances,
 * a turn at the end of each turn from the turn it is queued; the next starts the turn after. A
 * queue paused by contested ground, or a link work waiting on its far end, finishes later.
 */
export function finishTurn(
  scenario: Scenario,
  turnNumber: number,
  queue: readonly QueueItem[],
  project: BuildProject
): number {
  const turns = (item: BuildProject): number => projectCost(scenario, item)?.turns ?? 1;
  const ahead = queue.reduce((sum, item, at) => sum + turns(item.project) - (at === 0 ? item.progress : 0), 0);
  return turnNumber - 1 + ahead + turns(project);
}

/** Each project of a queue, in queue order, with the turn at whose end it stands, counted as `finishTurn` counts. */
export function queueFinishTurns<T extends Pick<QueueItem, "progress" | "project">>(
  scenario: Scenario,
  turnNumber: number,
  queue: readonly T[]
): readonly (T & { readonly finishesOnTurn: number })[] {
  let ahead = 0;
  return queue.map((item, at) => {
    ahead += (projectCost(scenario, item.project)?.turns ?? 1) - (at === 0 ? item.progress : 0);
    return { ...item, finishesOnTurn: turnNumber - 1 + ahead };
  });
}

/**
 * Every project the faction may add to the queues of its districts in the territory,
 * with why it can't be queued now (on its own, then after the plan's other orders) and when it
 * would finish. Builds are paid first at reveal, so one may not leave the plan's Recruit and
 * Replenish orders short of next turn's upkeep. Link works are not offered here.
 */
export function buildChoices(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  territoryId: TerritoryId,
  planned: readonly Order[]
): readonly BuildChoice[] {
  if (scenario.rules.economy === "none") return [];
  const preview = previewState(scenario, view, factionId, planned);
  const paying = planned.some(
    (order) => order.factionId === factionId && (order.kind === "recruit" || order.kind === "replenish")
  );
  return subTerritoriesOf(scenario, territoryId)
    .filter((sub) => view.subTerritories[sub.id]?.holder === factionId)
    .flatMap((sub) =>
      allProjects(scenario)
        .filter((project) => possibleHere(scenario, sub, project))
        .map((project): BuildChoice => {
          const order: BuildOrder = { factionId, kind: "build", project, subTerritoryId: sub.id };
          const alone = validateBuildOrder(scenario, view, order);
          const after = alone.ok
            ? (buildRefusal(scenario, preview, order) ??
              (paying ? upkeepProblem(scenario, view, factionId, [...planned, order]) : undefined))
            : alone.refusal;
          return {
            availability: after === undefined ? available : refused(after),
            finishesOnTurn: finishTurn(scenario, view.turnNumber, preview.subTerritories[sub.id]?.queue ?? [], project),
            project,
            subTerritoryId: sub.id
          };
        })
    );
}
