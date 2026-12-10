import type { JSX } from "react";
import type { Scenario } from "../../engine/types";
import { useAppDispatch } from "../../hooks";
import { useT } from "../../i18n/useT";
import "../../i18n/en/card";
import { type Feedback, feedbackText } from "../../presentation/orders/feedback";
import { undoDrop } from "../../state/gameActions";
import type { PlanningSession } from "../../state/planning";
import { canUndoDrop } from "../../state/planning/dropUndo";

/**
 * What the game said to the player's last change, at the top of the card that made it (coding
 * principles: one feedback boundary). An order just given has Undo, which
 * puts back what those units had before, while the plan still holds what it gave.
 * so do an order given by a drop on an order group, and Change order.
 */
export function FeedbackLine({
  only,
  scenario,
  session
}: {
  readonly only?: readonly Feedback["code"][];
  readonly scenario: Scenario;
  readonly session: PlanningSession;
}): JSX.Element | null {
  const t = useT();
  const dispatch = useAppDispatch();
  const { feedback } = session.draft;
  if (feedback === undefined || (only !== undefined && !only.includes(feedback.code))) return null;
  const refused = feedback.code === "refused" || feedback.code === "held-back";
  // Undo only while the plan still holds what the order gave: never over orders given since.
  const given = "undo" in feedback ? feedback.undo : undefined;
  const undo = given !== undefined && canUndoDrop(session.draft.plan, given) ? given : undefined;
  return (
    <div className="card-feedback" data-tone={refused ? "refused" : "given"}>
      <p role="status">{feedbackText(scenario, feedback)}</p>
      {undo === undefined ? null : (
        <button className="row-button" onClick={() => dispatch(undoDrop(undo))} type="button">
          {t("card.undo")}
        </button>
      )}
    </div>
  );
}
