import type { FactionId, ManifestItem, Resources } from "../../engine/types";
import { bordering, treatyViewFor } from "../diplomacy/facts";
import { hostility } from "../diplomacy/value";
import type { PlanningContext } from "../orders/planner";

/**
 * What the computer thinks an item's trade-offs cost it, in Funds. An item with none costs 0, so
 * its rank is its price alone.
 * - `later-cost`: each payment counts its points, the nearer ones in full and each turn
 *   further off a tenth less (`laterDiscount`), as many turns as the game still has.
 * - `trust-change`: a point of trust counts `fundsPerTrustPoint`, times how much the named side
 *   matters to it: what the diplomacy AI calls hostility sets that (an ally or a warm friend
 *   counts most, an enemy at war or a rival almost nothing), and a neighbour counts half again.
 *   Trust lost is a cost, trust gained is a value. Without a diplomacy block nothing moves.
 * These are the computer player's own tuning, not scenario rules.
 */
export const laterDiscount = 0.9;
export const fundsPerTrustPoint = 0.5;

/** A bundle's worth, every resource counted point for point (as `cost` in `plan.ts` and the treaty scorer do). */
const worth = (amounts: Resources): number => Object.values(amounts).reduce((sum, amount) => sum + amount, 0);

/** How much the faction cares about the named side's trust, in trust points' worth: 0.1 for an enemy up to 1.5 for an ally, 0.5 more if they border. */
export function importanceOf(context: PlanningContext, other: FactionId): number {
  const view = treatyViewFor(context.scenario, context.state, context.factionId);
  const near = bordering(view, context.factionId, other) ? 0.5 : 0;
  return Math.max(0.1, 1 - hostility(view, context.factionId, other)) + near;
}

/** The Funds the item's trade-offs cost the faction now: later costs less trust lost, plus trust gained as a negative cost. */
export function tradeOffCost(context: PlanningContext, item: ManifestItem): number {
  const { scenario, state } = context;
  const left = Math.max(0, (scenario.victory.endTurn ?? Number.POSITIVE_INFINITY) - state.turnNumber);
  let total = 0;
  for (const effect of item.effects) {
    if (effect.kind === "later-cost") {
      let discount = 0;
      for (let turn = 1; turn <= Math.min(effect.turns, left); turn += 1) discount += laterDiscount ** turn;
      total += worth(effect.resources) * discount;
    } else if (effect.kind === "trust-change" && scenario.diplomacy !== undefined) {
      total -= effect.amount * fundsPerTrustPoint * importanceOf(context, effect.factionId);
    }
  }
  return total;
}
