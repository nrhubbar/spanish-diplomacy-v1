import { carryOf, carryScale } from "../carry";
import { hookedReplenishBonus } from "../hooks";
import { requireUnitType } from "../lookup";
import { isContested } from "../partition/holders";
import { addResources, canAfford, subtractResources } from "../resources";
import type {
  FactionId,
  GameState,
  RecruitmentRefusal,
  ReplenishOrder,
  ResourceId,
  Resources,
  Scenario,
  UnitId,
  UnitState,
  UnitTypeDefinition,
  ValidationResult
} from "../types";
import { requireUnitDefinition } from "../units/lookup";

/*
 * Replenish prices are kept in thousandths of a point. One Manpower point is 1,000
 * men, coarser than most units, so rounding each order up would charge a whole point for a few
 * men. Instead an order adds what it owes to the faction's carry (`engine/carry.ts`) and pays
 * the whole points the carry now owes; the rest waits. Over several orders a faction pays the
 * true price to within one point, and every thousandth is accounted for.
 */

/** What a Replenish order would do for a unit now. */
export interface ReplenishQuote {
  /** Men it restores this turn. */
  readonly men: number;
  /** What the order owes, in thousandths of a point per resource (`carryScale`). */
  readonly owed: Resources;
  /** Whole points it would pay at reveal, given the faction's carry now; refunded if a battle cancels it. */
  readonly cost: Resources;
  /** It clears demoralization. */
  readonly recovers: boolean;
  /** The most men a Replenish restores per turn for this unit here (cap, with building bonuses). */
  readonly perTurn: number;
}

/**
 * One Replenish order paid against a carry: the whole points the carry and the order's debt
 * now owe, and what is left owed. While the carry is a credit, nothing is
 * charged until the debt passes it.
 */
export function chargeReplenish(
  carry: Resources,
  owed: Resources
): { readonly carry: Resources; readonly paid: Resources } {
  const paid: Record<ResourceId, number> = {};
  const left: Record<ResourceId, number> = { ...carry };
  for (const [id, amount] of Object.entries(owed) as [ResourceId, number][]) {
    const total = (carry[id] ?? 0) + amount;
    const whole = Math.max(0, Math.floor(total / carryScale));
    paid[id] = whole;
    left[id] = total - whole * carryScale;
  }
  return { carry: left, paid };
}

/** The carry with a cancelled order taken back out: its debt removed, its whole points refunded. */
export function uncharge(carry: Resources, owed: Resources, paid: Resources): Resources {
  const left: Record<ResourceId, number> = { ...carry };
  for (const [id, amount] of Object.entries(owed) as [ResourceId, number][])
    left[id] = (left[id] ?? 0) - amount + (paid[id] ?? 0) * carryScale;
  return left;
}

/**
 * Men restored are capped per turn at `replenishShare` of the unit's full
 * strength, plus the `replenishBonus` hook's cap share (Hospital: three quarters). What the
 * order owes is `replenishCostShare` of the type's Recruit cost for the share of full strength
 * restored, so each value point costs half as much as recruiting it new, less the hook's
 * discount per resource (Depot: a quarter off Funds). `cost` is what it pays at reveal on its
 * own, given the faction's carry; several orders are priced in turn with `priceReplenishments`.
 */
export function replenishQuote(scenario: Scenario, state: GameState, unit: UnitState): ReplenishQuote | undefined {
  const rules = scenario.recruitment;
  if (rules === undefined) return undefined;
  const basics = unitBasics(scenario, state, unit.id);
  if (basics.type.recruit === undefined) return undefined;
  const bonus = hookedReplenishBonus({ scenario, state, territoryId: unit.territoryId, unitId: unit.id });
  const perTurn = Math.floor((rules.replenishShare + bonus.capShare) * basics.fullStrength);
  const men = Math.max(0, Math.min(perTurn, basics.fullStrength - unit.strength));
  const owed: Record<ResourceId, number> = {};
  for (const [id, amount] of Object.entries(basics.type.recruit.cost) as [ResourceId, number][]) {
    const share = Math.max(0, 1 - (bonus.discount[id] ?? 0));
    owed[id] = Math.round((carryScale * amount * rules.replenishCostShare * share * men) / basics.fullStrength);
  }
  return {
    cost: chargeReplenish(carryOf(state, unit.factionId), owed).paid,
    men,
    owed,
    perTurn,
    recovers: unit.morale.demoralized
  };
}

/**
 * Several Replenish orders of one faction priced in turn against its carry, as reveal pays
 * them when the balance covers each: each entry's whole points, and the total. An order the
 * balance cannot cover is marked unaffordable and leaves the carry alone. Without a balance,
 * every order is taken as paid.
 */
export function priceReplenishments(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  units: readonly UnitState[],
  balance?: Resources
): {
  readonly entries: readonly { readonly affordable: boolean; readonly paid: Resources; readonly unitId: UnitId }[];
  readonly total: Resources;
} {
  let carry = carryOf(state, factionId);
  let left = balance;
  let total: Resources = {};
  const entries = units.flatMap((unit) => {
    const quote = replenishQuote(scenario, state, unit);
    if (quote === undefined) return [];
    const charge = chargeReplenish(carry, quote.owed);
    const affordable = left === undefined || canAfford(left, charge.paid);
    if (affordable) {
      carry = charge.carry;
      total = addResources(total, charge.paid);
      if (left !== undefined) left = subtractResources(left, charge.paid);
    }
    return [{ affordable, paid: charge.paid, unitId: unit.id }];
  });
  return { entries, total };
}

/** Static checks of one Replenish order against the start-of-turn state. */
export function validateReplenishOrder(scenario: Scenario, state: GameState, order: ReplenishOrder): ValidationResult {
  const unit = state.units[order.unitId];
  if (unit === undefined) return { ok: false, refusal: { code: "unknown-unit" } };
  if (unit.factionId !== order.factionId) return { ok: false, refusal: { code: "unit-of-another-faction" } };
  const problem = replenishProblem(scenario, state, unit);
  return problem === undefined ? { ok: true } : { ok: false, refusal: problem };
}

/** Why this unit cannot replenish now, or undefined when it can. */
export function replenishProblem(
  scenario: Scenario,
  state: GameState,
  unit: UnitState
): RecruitmentRefusal | undefined {
  if (scenario.recruitment === undefined) return { code: "replenishing-unavailable" };
  const basics = unitBasics(scenario, state, unit.id);
  if (!basics.type.orders.includes("replenish") || basics.type.recruit === undefined)
    return { code: "type-cannot-replenish", unitTypeId: basics.type.id };
  if (isContested(scenario, state, unit.territoryId))
    return { code: "replenish-contested", territoryId: unit.territoryId };
  const control = state.control[unit.territoryId];
  if (control?.kind !== "controlled" || control.factionId !== unit.factionId) return { code: "replenish-not-held" };
  // Replenish brings men; a demoralized unit at full strength recovers by resting or a general's rally.
  if (unit.strength >= basics.fullStrength)
    return { code: unit.morale.demoralized ? "full-strength-demoralized" : "full-strength" };
  return undefined;
}

/** A unit's type and full strength, which Replenish prices from. */
function unitBasics(
  scenario: Scenario,
  state: Pick<GameState, "raised">,
  unitId: UnitId
): { readonly fullStrength: number; readonly type: UnitTypeDefinition } {
  const definition = requireUnitDefinition(scenario, state.raised, unitId);
  return { fullStrength: definition.fullStrength, type: requireUnitType(scenario, definition.type) };
}
