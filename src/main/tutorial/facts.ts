import { actionsFor, buildChoices, isMissionAction, targetsFor } from "../engine/actions";
import { diplomacyOf, isActive } from "../engine/diplomacy/state";
import { treasuryOf } from "../engine/economy/resources";
import { neighborsOf, requireFaction } from "../engine/lookup";
import { entryOf, itemsFor } from "../engine/manifest/items";
import { slotCount } from "../engine/manifest/slots";
import { manifestRefusal } from "../engine/manifest/status";
import { isContested } from "../engine/partition/holders";
import { recruitableTypes } from "../engine/recruitment/typeLocks";
import { unitKind } from "../engine/units/lookup";
import type {
  CityId,
  DevelopmentId,
  FactionId,
  GameState,
  ResourceId,
  Scenario,
  TerritoryId,
  UnitId
} from "../engine/types";
import type { Context, Observation } from "./machine";

/**
 * What the lessons ask of the board, each as a small pure function of the scenario and the state at
 * the start of the turn (never of the plan, so a lesson's answer holds while the player works).
 * The costly ones are remembered per state. They read the data: the goal, the seat, the unit and
 * development types.
 */

const remembered = new WeakMap<GameState, Map<string, unknown>>();

/** The answer for this state, worked out once. */
function memo<Answer>(state: GameState, key: string, work: () => Answer): Answer {
  let book = remembered.get(state);
  if (book === undefined) {
    book = new Map();
    remembered.set(state, book);
  }
  if (!book.has(key)) book.set(key, work());
  return book.get(key) as Answer;
}

/** The side's soldiers and aircraft: its ships are at sea, not in the fight a lesson is about. */
const sideOf = (scenario: Scenario, state: GameState, factionId: FactionId) =>
  Object.values(state.units).filter(
    (unit) => unit.factionId === factionId && unitKind(scenario, state.raised, unit.id) !== "naval"
  );

/** The side will fight in a place its goal needs this turn: it stands in contested ground there, or the plan moves in. */
export function fightsForGoal(context: Context, observation: Observation): boolean {
  const { factionId, goal, scenario, state } = context;
  return (
    observation.plan.some((order) => order.kind === "move" && goal.territories.includes(order.to)) ||
    goal.territories.some(
      (place) =>
        isContested(scenario, state, place) &&
        sideOf(scenario, state, factionId).some((unit) => unit.territoryId === place)
    )
  );
}

/** An aircraft of the side offered Air Support over a place of its goal: where it stands, and what it could cover. */
export function airOffer(
  context: Context
): { readonly from: TerritoryId; readonly over: TerritoryId; readonly unitId: UnitId } | undefined {
  const { factionId, goal, scenario, state } = context;
  return memo(state, `air:${factionId}`, () => {
    for (const unit of sideOf(scenario, state, factionId)) {
      if (unitKind(scenario, state.raised, unit.id) !== "air") continue;
      const flies = actionsFor(scenario, state, factionId, { kind: "unit", unitId: unit.id }, []).some(
        (offer) => isMissionAction(offer.kind) && offer.kind === "support" && offer.availability.ok
      );
      if (!flies) continue;
      const over = targetsFor(scenario, state, factionId, { kind: "fly", mission: "support", unitId: unit.id }, [])
        .filter((offer) => offer.availability.ok && offer.target.kind === "territory")
        .flatMap((offer) => (offer.target.kind === "territory" ? [offer.target.territoryId] : []))
        .find((place) => goal.territories.includes(place));
      if (over !== undefined) return { from: unit.territoryId, over, unitId: unit.id };
    }
    return undefined;
  });
}

/** A side at war with the viewer has units next to the viewer's seat (or in it): who, and where the seat is. */
export function threat(context: Context): { readonly rival: FactionId; readonly seat: TerritoryId } | undefined {
  const { factionId, scenario, state } = context;
  const seat = requireFaction(scenario, factionId).seatTerritoryId;
  if (seat === undefined) return undefined;
  const near = new Set<TerritoryId>([seat, ...neighborsOf(scenario, seat).map((each) => each.territoryId)]);
  for (const pair of diplomacyOf(state).wars ?? []) {
    if (!pair.includes(factionId)) continue;
    const rival = pair[0] === factionId ? pair[1] : pair[0];
    if (sideOf(scenario, state, rival).some((unit) => near.has(unit.territoryId))) return { rival, seat };
  }
  return undefined;
}

/** Peace with the side, as a treaty in force or a draft the viewer has sent. */
export function peaceWith(context: Context, rival: FactionId, drafts: boolean): boolean {
  const { factionId, state } = context;
  const { treaties, drafts: sent } = diplomacyOf(state);
  const peace = (clauses: readonly { readonly type: string }[]): boolean =>
    clauses.some((clause) => clause.type === "non-aggression");
  return (
    treaties.some(
      (treaty) =>
        isActive(treaty, state.turnNumber) &&
        treaty.parties.includes(factionId) &&
        treaty.parties.includes(rival) &&
        peace(treaty.clauses)
    ) ||
    (drafts &&
      sent.some((draft) => draft.author === factionId && draft.parties.includes(rival) && peace(draft.clauses)))
  );
}

/** A treaty in force with another side that keeps the peace: the other sides it holds with. */
export function peaceHolds(context: Context): boolean {
  const { factionId, state } = context;
  return diplomacyOf(state).treaties.some(
    (treaty) =>
      isActive(treaty, state.turnNumber) &&
      treaty.parties.includes(factionId) &&
      treaty.clauses.some((clause) => clause.type === "non-aggression")
  );
}

/** For each resource the side's recruits cost, the most a unit it may recruit costs of it. */
function dearestRecruits(context: Context): ReadonlyMap<ResourceId, number> {
  const { factionId, scenario } = context;
  const dearest = new Map<ResourceId, number>();
  for (const type of recruitableTypes(scenario)) {
    if (type.recruit === undefined) continue;
    if (type.recruit.factionIds !== undefined && !type.recruit.factionIds.includes(factionId)) continue;
    for (const [resource, amount] of Object.entries(type.recruit.cost) as [ResourceId, number][])
      dearest.set(resource, Math.max(dearest.get(resource) ?? 0, amount));
  }
  return dearest;
}

/**
 * The resource the farms lesson is about: of those the side's recruits cost and a development
 * yields, the one that pays for the fewest of its dearest recruit (Manpower in the tutorial).
 */
export function scarceResource(context: Context): ResourceId | undefined {
  const { factionId, scenario, state } = context;
  const yielded = new Set([...scenario.index.development.values()].map((development) => development.resource));
  const stock = treasuryOf(state, factionId);
  let scarcest: { readonly resource: ResourceId; readonly recruits: number } | undefined;
  for (const [resource, dearest] of dearestRecruits(context)) {
    if (!yielded.has(resource) || dearest === 0) continue;
    const recruits = (stock[resource] ?? 0) / dearest;
    if (scarcest === undefined || recruits < scarcest.recruits) scarcest = { recruits, resource };
  }
  return scarcest?.resource;
}

/** The side has less of the scarce resource than its dearest recruit costs. */
export function shortOfMen(context: Context): boolean {
  const resource = scarceResource(context);
  if (resource === undefined) return false;
  return (treasuryOf(context.state, context.factionId)[resource] ?? 0) < (dearestRecruits(context).get(resource) ?? 0);
}

/** The first place of the side where it may queue a development that yields the scarce resource. */
export function farmSite(
  context: Context
): { readonly developmentId: DevelopmentId; readonly territoryId: TerritoryId } | undefined {
  const { factionId, scenario, state } = context;
  return memo(state, `farm:${factionId}`, () => {
    const resource = scarceResource(context);
    if (resource === undefined) return undefined;
    for (const { id } of scenario.territories) {
      for (const choice of buildChoices(scenario, state, factionId, id, [])) {
        if (
          choice.availability.ok &&
          choice.project.kind === "development" &&
          scenario.index.development.get(choice.project.developmentId)?.resource === resource
        )
          return { developmentId: choice.project.developmentId, territoryId: id };
      }
    }
    return undefined;
  });
}

/** A city of the goal the side does not hold. */
export function unheldGoalCity(context: Context): CityId | undefined {
  return context.goal.cities.find((city) => context.state.cityControl[city] !== context.factionId);
}

/** The side has an empty Manifest slot and a card it may start in it now. */
export function manifestChoice(context: Context): boolean {
  const { factionId, scenario, state } = context;
  return memo(state, `manifest:${factionId}`, () => {
    const slots = slotCount(scenario, state, factionId);
    const entry = entryOf(state, factionId);
    const free = Array.from({ length: slots }, (_, slot) => slot).find((slot) => (entry.slots[slot] ?? null) === null);
    return (
      free !== undefined &&
      itemsFor(scenario, factionId).some(
        (item) => manifestRefusal(scenario, state, { factionId, itemId: item.id, slot: free }) === undefined
      )
    );
  });
}

/** The scenario for a name. */
export const cityName = (scenario: Scenario, id: CityId): string => scenario.index.cities.get(id)?.name ?? "";
