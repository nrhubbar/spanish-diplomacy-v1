import type { ManifestOrder, Scenario } from "../../engine/types";
import { refusedFeedback } from "../../presentation/orders/feedback";
import { feedback, type PlanningSession, withPlan } from "./draft";
import { manifestPlanRefusal } from "./manifestRefusal";
import { planOrders, withOrders } from "./plan";

/**
 * Manifesting: the plan's Manifest orders, under `manifest:<slot>` keys, one a slot. An order for
 * a slot replaces the slot's order of this turn; the slot's item in progress is paused at reveal
 * and keeps its progress. Every rule is the engine's (`manifestRefusal`).
 */

/** Plans a Manifest order: the slot's item of this turn, in place of any earlier one. Refused with the engine's words when it would not stand. */
export function planManifestOrder(scenario: Scenario, session: PlanningSession, order: ManifestOrder): PlanningSession {
  const own: ManifestOrder = { ...order, factionId: session.factionId };
  const refusal = manifestPlanRefusal(
    scenario,
    session.game.state,
    session.factionId,
    planOrders(session.draft.plan),
    own
  );
  if (refusal !== undefined) return feedback(session, refusedFeedback(refusal));
  return withPlan(session, withOrders(session.draft.plan, [own]), session.draft.cursor);
}
