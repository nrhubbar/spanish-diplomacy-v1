import { findTypeOfUnit } from "../units/lookup";
import { plannedSpend } from "../economy/catalogue";
import type { MoveRoute } from "../movement/routes";
import { priceReplenishments } from "../recruitment/replenish";
import { subtractResources, treasuryOf } from "../resources";
import {
  isMoveOrder,
  isUnitOrder,
  type FactionId,
  type GameState,
  type MoveOrder,
  type Order,
  type Refusal,
  type Resources,
  type Scenario,
  type TerritoryId,
  type UnitId,
  type UnitState
} from "../types";
import type { Availability } from "./types";

/**
 * The plan as the action queries read it: the faction's orders so far. A unit takes one order a
 * turn, so an offer replaces the order its units have; every plan-wide check is judged
 * against the plan without those units' own orders.
 */

export const available: Availability = { ok: true };

export function refused(refusal: Refusal): Availability {
  return { ok: false, refusal };
}

/** The plan without any order of these units. */
export function withoutUnits(planned: readonly Order[], unitIds: Iterable<UnitId>): readonly Order[] {
  const dropped = new Set(unitIds);
  return planned.filter((order) => !isUnitOrder(order) || !dropped.has(order.unitId));
}

/** The plan with `extra` given: each unit in `extra` loses its planned order. */
export function withExtra(planned: readonly Order[], extra: readonly Order[]): readonly Order[] {
  return [
    ...withoutUnits(
      planned,
      extra.filter(isUnitOrder).map((order) => order.unitId)
    ),
    ...extra
  ];
}

export function plannedMoves(planned: readonly Order[]): readonly MoveOrder[] {
  return planned.filter(isMoveOrder);
}

/** The legs a move order carries for a route: none for a plain step. */
export function routeLegs(route: Pick<MoveRoute, "legs" | "shape">): MoveOrder["legs"] {
  return route.shape === "step" ? undefined : route.legs;
}

/** The Move orders that send these units along a route. */
export function moveOrdersAlong(
  factionId: FactionId,
  unitIds: readonly UnitId[],
  route: Pick<MoveRoute, "from" | "legs" | "shape" | "to">
): readonly MoveOrder[] {
  const legs = routeLegs(route);
  return unitIds.map((unitId): MoveOrder => ({
    factionId,
    from: route.from,
    kind: "move",
    ...(legs === undefined ? {} : { legs }),
    to: route.to,
    unitId
  }));
}

/** The unit's type takes Move orders (as `moveBasics` judges it; a type without a list allows it). */
export function canMove(scenario: Scenario, view: GameState, unitId: UnitId): boolean {
  return findTypeOfUnit(scenario, view.raised, unitId)?.orders.includes("move") ?? true;
}

/** The faction's units in a territory, as the view shows them. */
export function unitsIn(view: GameState, factionId: FactionId, territoryId: TerritoryId): readonly UnitState[] {
  return Object.values(view.units).filter((unit) => unit.factionId === factionId && unit.territoryId === territoryId);
}

export function unitsOf(view: GameState, unitIds: readonly UnitId[]): readonly UnitState[] {
  return unitIds.flatMap((id) => view.units[id] ?? []);
}

/**
 * What the faction has left to spend once the plan's Build, Recruit and Replenish
 * orders are paid (Replenish in turn against the carry); undefined without a treasury.
 */
export function balanceAfter(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  planned: readonly Order[]
): Resources | undefined {
  if (view.treasuries[factionId] === undefined) return undefined;
  const own = planned.filter((order) => order.factionId === factionId);
  const replenishing = unitsOf(
    view,
    own.flatMap((order) => (order.kind === "replenish" ? [order.unitId] : []))
  );
  const replenish = priceReplenishments(scenario, view, factionId, replenishing).total;
  return subtractResources(
    subtractResources(treasuryOf(view, factionId), plannedSpend(scenario, own, view)),
    replenish
  );
}
