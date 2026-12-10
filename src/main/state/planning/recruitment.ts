import { balanceAfter } from "../../engine/actions/plan";
import { shortfall } from "../../engine/economy/resources";
import { upkeepProblem } from "../../engine/economy/upkeep";
import { recruitPrice } from "../../engine/manifest/effects";
import { priceReplenishments } from "../../engine/recruitment/replenish";
import { recruitSiteProblem, recruitSlots } from "../../engine/recruitment/sites";
import { typeLock } from "../../engine/recruitment/typeLocks";
import { addResources } from "../../engine/resources";
import type {
  FactionId,
  GameState,
  RecruitOrder,
  ReplenishOrder,
  ResourceId,
  Resources,
  Scenario,
  TerritoryId,
  UnitState,
  UnitTypeId
} from "../../engine/types";
import { refusedFeedback } from "../../presentation/orders/feedback";
import { feedback, type PlanningSession, withPlan } from "./draft";
import { entriesOfKind, ordersOfKind, type Plan, planOrders, removeKeys, withOrders } from "./plan";

/**
 * The plan's Recruit basket and Replenish orders. The engine answers every rule
 * question (`engine/recruitment/rules.ts`); these functions keep the plan consistent: a unit
 * has at most one order (its key), and a territory's basket never exceeds its limit of orders.
 */

/** The plan's Recruit orders for one type at one territory. */
export function recruitQuantity(plan: Plan, territoryId: TerritoryId, typeId: UnitTypeId): number {
  return ordersOfKind(plan, "recruit").filter(
    (order) => order.territoryId === territoryId && order.unitTypeId === typeId
  ).length;
}

/** What the draft's Recruit and Replenish orders will cost at reveal; Replenish orders in turn against the carry. */
export function basketCost(scenario: Scenario, session: PlanningSession): Resources {
  const recruits = ordersOfKind(session.draft.plan, "recruit").reduce<Resources>(
    (sum, order) => addResources(sum, recruitPrice(scenario, session.game.state, session.factionId, order.unitTypeId)),
    {}
  );
  return addResources(
    recruits,
    replenishmentCost(scenario, session.game.state, session.factionId, ordersOfKind(session.draft.plan, "replenish"))
  );
}

/** What these Replenish orders pay at reveal, priced in turn against the faction's carry. */
function replenishmentCost(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  orders: readonly ReplenishOrder[]
): Resources {
  const units = orders.flatMap((order): UnitState[] => {
    const unit = state.units[order.unitId];
    return unit === undefined ? [] : [unit];
  });
  return priceReplenishments(scenario, state, factionId, units).total;
}

/**
 * Sets how many units of a type the plan recruits at a territory this turn. Refused, with
 * feedback, when the site or the type is locked, the territory's limit would be passed, or
 * next turn's stock would not cover the upkeep.
 */
export function setRecruitQuantity(
  scenario: Scenario,
  session: PlanningSession,
  territoryId: TerritoryId,
  typeId: UnitTypeId,
  quantity: number
): PlanningSession {
  const { state } = session.game;
  const type = scenario.index.unitTypes.get(typeId);
  if (type === undefined) return session;
  const wanted = Math.max(0, Math.floor(quantity));
  const { plan } = session.draft;
  const current = recruitQuantity(plan, territoryId, typeId);
  if (wanted > current) {
    const site = recruitSiteProblem(scenario, state, session.factionId, territoryId);
    if (site !== undefined) return feedback(session, refusedFeedback(site));
    const lock = typeLock(scenario, state, session.factionId, territoryId, type);
    if (lock.refusals.length > 0) return feedback(session, refusedFeedback(...lock.refusals));
    const others = ordersOfKind(plan, "recruit").filter((order) => order.territoryId === territoryId).length - current;
    const slots = recruitSlots(scenario, state, territoryId);
    if (others + wanted > slots) return feedback(session, { code: "recruit-slots", slots });
    // Manifest orders pay after Recruit orders at reveal: a recruit that would leave a planned item unpaid is refused here.
    if (ordersOfKind(plan, "manifest").length > 0) {
      const price = recruitPrice(scenario, state, session.factionId, typeId);
      const left = balanceAfter(scenario, state, session.factionId, planOrders(plan));
      const missing = left === undefined ? [] : (Object.entries(shortfall(left, price)) as [ResourceId, number][]);
      if (missing.length > 0)
        return feedback(
          session,
          refusedFeedback({
            code: "resources-short",
            short: missing.map(([resourceId, amount]) => ({ amount, resourceId }))
          })
        );
    }
  }
  // Every order that stays keeps its place: only the last of this type go, and new ones join at the end.
  const last = entriesOfKind(plan, "recruit")
    .filter(({ order }) => order.territoryId === territoryId && order.unitTypeId === typeId)
    .slice(wanted);
  const added: RecruitOrder[] = Array.from({ length: Math.max(0, wanted - current) }, () => ({
    factionId: session.factionId,
    kind: "recruit",
    territoryId,
    unitTypeId: typeId
  }));
  const next = withOrders(
    removeKeys(
      plan,
      last.map((entry) => entry.key)
    ),
    added
  );
  const short = wanted > current ? upkeepProblem(scenario, state, session.factionId, planOrders(next)) : undefined;
  return short === undefined ? withPlan(session, next) : feedback(session, refusedFeedback(short));
}
