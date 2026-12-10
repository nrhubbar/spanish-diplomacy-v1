import { applyBuildOrder, plannedSpend, validateBuildOrder, withBuildOrders } from "../../engine/economy/catalogue";
import { addResources, subtractResources, treasuryOf } from "../../engine/resources";
import { upkeepProblem } from "../../engine/economy/upkeep";
import type { BuildOrder, GameState, Order, Scenario } from "../../engine/types";
import { refusedFeedback } from "../../presentation/orders/feedback";
import { withoutProposal } from "./cursor";
import {
  type Draft,
  entriesOfKind,
  ordersOfKind,
  type Plan,
  type PlanKey,
  planOrders,
  removeKeys,
  unitKey,
  withOrders
} from "./plan";
import { basketCost } from "./recruitment";
import { feedback, type PlanningSession, withPlan } from "./draft";

/**
 * Build orders planned this turn, in the plan under `build:<site>:<slot>` keys. They are paid
 * at reveal, before Recruit and Replenish orders; the pane previews them as queued and paid,
 * against what the Recruit basket leaves.
 */

export function plannedBuilds(session: { readonly draft: Draft }): readonly BuildOrder[] {
  return ordersOfKind(session.draft.plan, "build");
}

/**
 * The state as if this turn's planned Build orders were already queued and paid, with the
 * Recruit and Replenish basket's cost and the Manifest items' price also taken from the treasury,
 * so a build is never planned with money the rest of the plan needs.
 */
export function previewState(scenario: Scenario, session: PlanningSession): GameState {
  const { state } = session.game;
  const balance = treasuryOf(state, session.factionId);
  const afterBasket: GameState =
    state.treasuries[session.factionId] === undefined
      ? state
      : {
          ...state,
          treasuries: {
            ...state.treasuries,
            [session.factionId]: subtractResources(
              balance,
              addResources(
                basketCost(scenario, session),
                plannedSpend(scenario, ordersOfKind(session.draft.plan, "manifest"), state)
              )
            )
          }
        };
  return withBuildOrders(scenario, afterBasket, plannedBuilds(session));
}

/**
 * Plans a Build order. It must be valid on its own against the start of the turn (the engine's
 * gateway) and fit after everything already planned.
 */
export function planBuild(scenario: Scenario, session: PlanningSession, order: BuildOrder): PlanningSession {
  const own = { ...order, factionId: session.factionId };
  const alone = validateBuildOrder(scenario, session.game.state, own);
  if (!alone.ok) return feedback(session, refusedFeedback(alone.refusal));
  const after = applyBuildOrder(scenario, previewState(scenario, session), own);
  if (!after.ok) return feedback(session, refusedFeedback(after.refusal));
  return withPlan(session, withOrders(session.draft.plan, [own]), session.draft.cursor, { code: "build-queued" });
}

/**
 * The plan without these keys. When a Build order goes, those planned after it that no longer
 * fit go too (a later level needs the one before it). When a Disband goes, the Recruit and
 * Replenish orders that only its saved upkeep paid for go too.
 */
export function withoutEntries(scenario: Scenario, session: PlanningSession, keys: readonly PlanKey[]): Plan {
  const removed = new Set(keys);
  const disbandGone = session.draft.plan.entries.some(
    (entry) => removed.has(entry.key) && entry.order.kind === "disband"
  );
  const plan = disbandGone
    ? withoutUnpaidBasket(scenario, session, removeKeys(session.draft.plan, keys))
    : removeKeys(session.draft.plan, keys);
  if (!keys.some((key) => key.startsWith("build:"))) return plan;
  return withoutUnfittedBuilds(scenario, session, plan);
}

/** The plan without the Recruit and Replenish orders that next turn's upkeep can no longer pay for, the latest first to go. */
function withoutUnpaidBasket(scenario: Scenario, session: PlanningSession, plan: Plan): Plan {
  const basket = (order: Order): boolean => order.kind === "recruit" || order.kind === "replenish";
  const kept: Order[] = planOrders(plan).filter((order) => !basket(order));
  const misfits: PlanKey[] = [];
  for (const { key, order } of plan.entries) {
    if (!basket(order)) continue;
    if (upkeepProblem(scenario, session.game.state, session.factionId, [...kept, order]) === undefined)
      kept.push(order);
    else misfits.push(key);
  }
  return removeKeys(plan, misfits);
}

function withoutUnfittedBuilds(scenario: Scenario, session: PlanningSession, plan: Plan): Plan {
  const builds = entriesOfKind(plan, "build");
  let state = previewState(scenario, {
    ...session,
    draft: {
      ...session.draft,
      plan: removeKeys(
        plan,
        builds.map((entry) => entry.key)
      )
    }
  });
  const misfits: PlanKey[] = [];
  for (const { key, order } of builds) {
    const applied = applyBuildOrder(scenario, state, order);
    if (applied.ok) state = applied.state;
    else misfits.push(key);
  }
  return removeKeys(plan, misfits);
}

/**
 * Remove. The one way to take orders out of the plan, by their keys, for
 * every kind (a group move's row removes every key in it). An open proposal about one of the
 * units closes, and what was said goes.
 */
export function removeEntries(scenario: Scenario, session: PlanningSession, keys: readonly PlanKey[]): PlanningSession {
  const { cursor } = session.draft;
  const touched = cursor.proposal?.unitIds.some((id) => keys.includes(unitKey(id))) === true;
  return withPlan(session, withoutEntries(scenario, session, keys), touched ? withoutProposal(cursor) : cursor);
}
