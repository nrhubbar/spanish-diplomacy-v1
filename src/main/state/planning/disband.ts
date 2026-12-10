import { validateDisbandOrder } from "../../engine/recruitment/disband";
import type { DisbandOrder, Scenario, UnitId } from "../../engine/types";
import { refusedFeedback } from "../../presentation/orders/feedback";
import { omit } from "./cursor";
import { setEntries, unitKey } from "./plan";
import { feedback, type PlanningSession, withPlan } from "./draft";

/**
 * Plans Disband for units, in place of their other orders: one change to the plan, or
 * none when one of them cannot disband. The units leave the selection, so the next order does
 * not replace it, and an open proposal closes. Each is removed like any order (`removeEntries`).
 */
export function planDisband(scenario: Scenario, session: PlanningSession, unitIds: readonly UnitId[]): PlanningSession {
  const planned = unitIds.map((unitId): DisbandOrder => ({ factionId: session.factionId, kind: "disband", unitId }));
  for (const order of planned) {
    const validation = validateDisbandOrder(scenario, session.game.state, order);
    if (!validation.ok) return feedback(session, refusedFeedback(validation.refusal));
  }
  const { cursor, plan } = session.draft;
  const chosen =
    cursor.chosenUnitIds === undefined
      ? {}
      : { chosenUnitIds: cursor.chosenUnitIds.filter((id) => !unitIds.includes(id)) };
  return withPlan(
    session,
    setEntries(
      plan,
      planned.map((order) => ({ key: unitKey(order.unitId), order }))
    ),
    { ...omit(cursor, "chosenUnitIds", "proposal"), ...chosen },
    { code: "disband-planned", unitIds }
  );
}
