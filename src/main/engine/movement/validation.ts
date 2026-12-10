import { findTypeOfUnit, flightRange, onGroundBoard } from "../units/lookup";
import { territoriesWithin } from "../air/pieces";
import { flightProblem } from "../air/validation";
import type { OrderValidationContext } from "../hooks";
import { isNeighbor } from "../lookup";
import type { MoveOrder, ValidationResult } from "../types";
import { holdsGroundIn, moveRequirementProblem } from "./requirements";
import { validateRoute } from "./routes";

/**
 * The movement modules' Move validation (`RuleHooks.validateOrder.move`). Both
 * modules run the same checks around their own leg rule, in this order: the unit and its
 * origin, the buildings its type needs at the destination (`moveRequires`), the legs (one step
 * under `single-step`, a route under `allowance`; a unit that flies goes straight there within its
 * range), then the demoralized rule. A module's `orderVerdict` is applied afterwards by the engine.
 */

type MoveContext = OrderValidationContext<"move">;

/** The unit exists, is the faction's, stands at the origin, may move, and goes somewhere else. */
function moveBasics({ order, scenario, state }: MoveContext): ValidationResult {
  const unit = state.units[order.unitId];
  if (unit === undefined) return { ok: false, refusal: { code: "unknown-unit" } };
  if (unit.factionId !== order.factionId) return { ok: false, refusal: { code: "unit-of-another-faction" } };
  if (unit.territoryId !== order.from) return { ok: false, refusal: { code: "unit-elsewhere" } };
  // A unit takes only the order kinds its type allows (aircraft fly missions, they do not march).
  if (!(findTypeOfUnit(scenario, state.raised, unit.id)?.orders.includes("move") ?? true))
    return { ok: false, refusal: { code: "unit-cannot-move" } };
  if (order.from === order.to) return { ok: false, refusal: { code: "same-destination" } };
  return { ok: true };
}

/** The destination has every building the unit's type needs there (aircraft: an airfield of their side). */
function buildingsRule({ order, scenario, state }: MoveContext): ValidationResult {
  const refusal = moveRequirementProblem(scenario, state, order.factionId, [order.unitId], order.to);
  return refusal === undefined ? { ok: true } : { ok: false, refusal };
}

/**
 * A unit whose type flies (an aircraft) rebases straight to a territory within its
 * range where its side holds ground (`holdsGroundIn`, as the offer lists them), with no legs, when
 * it can fly this turn; any other unit takes the module's leg rule.
 */
function flightOr(legs: (context: MoveContext) => ValidationResult): (context: MoveContext) => ValidationResult {
  return (context) => {
    const { order, scenario, state } = context;
    const range = flightRange(scenario, state.raised, order.unitId);
    if (range === undefined) return legs(context);
    if (order.legs !== undefined) return { ok: false, refusal: { code: "route-shape" } };
    if (!territoriesWithin(scenario, order.from, range).has(order.to))
      return { ok: false, refusal: { code: "target-out-of-range" } };
    if (!holdsGroundIn(scenario, state, order.factionId, order.to))
      return { ok: false, refusal: { code: "rebase-needs-own-ground" } };
    const unit = state.units[order.unitId];
    const grounded = unit === undefined ? undefined : flightProblem(scenario, state, unit);
    return grounded === undefined ? { ok: true } : { ok: false, refusal: grounded };
  };
}

/** A demoralized army cannot attack, so it may not enter where another faction has ground units (aircraft hold no ground). */
function demoralizedRule({ order, scenario, state }: MoveContext): ValidationResult {
  const unit = state.units[order.unitId];
  const blocked =
    unit?.morale.demoralized === true &&
    Object.values(state.units).some(
      (other) =>
        other.territoryId === order.to &&
        other.factionId !== unit.factionId &&
        onGroundBoard(scenario, state.raised, other.id)
    );
  return blocked ? { ok: false, refusal: { code: "demoralized-attack" } } : { ok: true };
}

function withLegRule(legs: (context: MoveContext) => ValidationResult): (context: MoveContext) => ValidationResult {
  return (context) => {
    for (const check of [moveBasics, buildingsRule, flightOr(legs), demoralizedRule]) {
      const result = check(context);
      if (!result.ok) return result;
    }
    return { ok: true };
  };
}

/** One step along a connection under `single-step`; rail and multi-leg routes are not part of it. */
export const validateSingleStepMove = withLegRule(({ order, scenario }: MoveContext): ValidationResult => {
  if (!isNeighbor(scenario, order.from, order.to)) return { ok: false, refusal: { code: "not-connected" } };
  if (
    order.legs !== undefined &&
    !(order.legs.length === 1 && order.legs[0]?.kind !== "rail" && order.legs[0]?.to === order.to)
  ) {
    return { ok: false, refusal: { code: "order-unavailable" } };
  }
  return { ok: true };
});

/** Multi-leg routes (rail, sea, marches) under `allowance`. */
export const validateAllowanceMove = withLegRule(({ order, scenario, state }: MoveContext): ValidationResult => {
  const route = validateRoute(scenario, state, order satisfies MoveOrder);
  return route.ok ? { ok: true } : { ok: false, refusal: route.refusal };
});
