import { flightRange, onGroundBoard } from "../units/lookup";
import { territoriesWithin } from "../air/pieces";
import { flightProblem } from "../air/validation";
import { placeIds } from "../lookup";
import { holdsGroundIn, moveRequirementProblem } from "../movement/requirements";
import { describeRoute, legsOf, type MoveRoute, railFullRefusal, routeChoices } from "../movement/routes";
import { judgePlannedMoves } from "../movement/transit";
import { isContested } from "../partition/holders";
import type {
  FactionId,
  GameState,
  HeldBackCause,
  MovementRefusal,
  Order,
  Scenario,
  TerritoryId,
  UnitId
} from "../types";
import { legalDestinations } from "../validation";
import { available, canMove, moveOrdersAlong, plannedMoves, refused, unitsOf, withoutUnits } from "./plan";
import type { Availability, RouteChoice, TargetOffer } from "./types";

/**
 * Where units setting out together can go, every way the game allows, each judged
 * as the reveal will judge it beside the plan's other moves (`judgePlannedMoves`: trains,
 * landings, lanes, armies with no unit that can fight), so nothing offered is held back.
 */

/** One destination: its routes, best first, and whether they can be taken now. */
export interface Destination {
  readonly availability: Availability;
  readonly routes: readonly RouteChoice[];
  readonly to: TerritoryId;
}

/** Why step 1 would hold an army back, as a refusal. */
export function heldBackRefusal(cause: HeldBackCause): MovementRefusal {
  switch (cause.reason) {
    case "allowance":
      return { code: "out-of-reach" };
    case "rail-full":
      return railFullRefusal(cause.rail);
    case "port-landings":
      return { code: "port-full" };
    case "amphibious-lane":
      return { code: "lane-used" };
    case "cannot-fight":
      return { code: "cannot-fight-alone" };
    case "fleet-in-the-way":
      return { code: "hostile-fleet-on-the-way" };
  }
}

/** Why the units' moves along `route` would be held back beside the plan's other moves, or undefined. */
function heldBack(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  unitIds: readonly UnitId[],
  route: MoveRoute,
  planned: readonly Order[]
): MovementRefusal | undefined {
  const moves = moveOrdersAlong(factionId, unitIds, route);
  const others = plannedMoves(withoutUnits(planned, unitIds)).filter((order) => order.factionId === factionId);
  const given = new Set(unitIds);
  const judged = judgePlannedMoves(scenario, view, [...others, ...moves]).find(
    ({ army, cause }) => cause !== undefined && army.orders.some((order) => given.has(order.unitId))
  );
  return judged?.cause === undefined ? undefined : heldBackRefusal(judged.cause);
}

/** The routes that pass the reveal's army checks, best first; with none, the first one's refusal. */
function judged(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  unitIds: readonly UnitId[],
  to: TerritoryId,
  routes: readonly MoveRoute[],
  planned: readonly Order[]
): Destination {
  const refusals: MovementRefusal[] = [];
  const kept: RouteChoice[] = [];
  for (const route of routes) {
    const refusal = heldBack(scenario, view, factionId, unitIds, route, planned);
    if (refusal === undefined) kept.push({ modeId: route.mode, route });
    else refusals.push(refusal);
  }
  // A neighbour is one step away; another way there is no real choice.
  const choices = kept[0]?.route.shape === "step" ? kept.slice(0, 1) : kept;
  const [first] = refusals;
  return { availability: choices.length > 0 || first === undefined ? available : refused(first), routes: choices, to };
}

/** Whether these units all fly (aircraft), so a Move of theirs is a rebase within their range. */
export function flies(scenario: Scenario, view: GameState, unitIds: readonly UnitId[]): boolean {
  return unitIds.length > 0 && unitIds.every((id) => flightRange(scenario, view.raised, id) !== undefined);
}

/**
 * Where aircraft can rebase: every territory within the shortest range among them
 * where their side holds ground, in scenario order, with no route (they fly straight there). One is
 * refused while they can't fly, or for want of a building their type needs there (`moveRequires`).
 */
function flights(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  from: TerritoryId,
  unitIds: readonly UnitId[],
  target?: TerritoryId
): readonly Destination[] {
  const range = Math.min(...unitIds.map((id) => flightRange(scenario, view.raised, id) ?? 0));
  const reach = territoriesWithin(scenario, from, range);
  const [grounded] = unitsOf(view, unitIds).flatMap((unit) => flightProblem(scenario, view, unit) ?? []);
  return scenario.territories.flatMap(({ id }): Destination[] => {
    if (
      id === from ||
      !reach.has(id) ||
      (target !== undefined && id !== target) ||
      !holdsGroundIn(scenario, view, factionId, id)
    )
      return [];
    const refusal = grounded ?? moveRequirementProblem(scenario, view, factionId, unitIds, id);
    return [{ availability: refusal === undefined ? available : refused(refusal), routes: [], to: id }];
  });
}

/** A destination whose buildings the units' types need is refused for want of them, whatever its routes. */
function withBuildings(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  unitIds: readonly UnitId[],
  destination: Destination
): Destination {
  if (!destination.availability.ok) return destination;
  const refusal = moveRequirementProblem(scenario, view, factionId, unitIds, destination.to);
  return refusal === undefined ? destination : { ...destination, availability: refused(refusal) };
}

/**
 * Every destination the faction's units standing in `from`, all of types that move, can reach together this turn, in
 * scenario order, with its routes; a destination only full trains keep them from is listed
 * refused, and so is one without the buildings their type needs there. Under `single-step` a
 * move is one step to a legal destination. Aircraft fly (`flights`).
 */
export function destinations(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  from: TerritoryId,
  unitIds: readonly UnitId[],
  planned: readonly Order[],
  target?: TerritoryId
): readonly Destination[] {
  if (
    unitIds.length === 0 ||
    !unitIds.every(
      (id) =>
        view.units[id]?.factionId === factionId && view.units[id].territoryId === from && canMove(scenario, view, id)
    )
  )
    return [];
  if (flies(scenario, view, unitIds)) return flights(scenario, view, factionId, from, unitIds, target);
  if (unitIds.some((id) => flightRange(scenario, view.raised, id) !== undefined)) return [];
  const checked = (destination: Destination): Destination =>
    withBuildings(scenario, view, factionId, unitIds, destination);
  if (scenario.rules.movement !== "allowance") {
    return legalDestinations(scenario, view, factionId, unitIds)
      .filter((to) => target === undefined || to === target)
      .map((to): Destination => {
        const check = describeRoute(scenario, view, factionId, from, legsOf(scenario, { from, to }), {
          allMobile: true,
          unitIds
        });
        return checked({
          availability: available,
          routes: check.ok ? [{ modeId: check.route.mode, route: check.route }] : [],
          to
        });
      });
  }
  const offers = routeChoices(scenario, view, factionId, from, unitIds, plannedMoves(planned), target);
  return placeIds(scenario).flatMap((id): Destination[] => {
    const routes = offers.routes.get(id);
    if (routes !== undefined) return [checked(judged(scenario, view, factionId, unitIds, id, routes, planned))];
    const full = offers.full.get(id);
    return full === undefined ? [] : [{ availability: refused(railFullRefusal(full)), routes: [], to: id }];
  });
}

/**
 * What a move into `to` is. It reinforces when the faction controls it or keeps an
 * army there; in contested ground that army fights, so the move joins the battle. Else it attacks.
 */
export function relationTo(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  to: TerritoryId,
  moving: readonly UnitId[]
): TargetOffer["relation"] {
  const control = view.control[to];
  const leaving = new Set(moving);
  const staying = Object.values(view.units).some(
    (unit) =>
      unit.territoryId === to &&
      unit.factionId === factionId &&
      !leaving.has(unit.id) &&
      onGroundBoard(scenario, view.raised, unit.id)
  );
  if (!staying && !(control?.kind === "controlled" && control.factionId === factionId)) return "attack";
  return isContested(scenario, view, to) ? "join-battle" : "reinforce";
}
