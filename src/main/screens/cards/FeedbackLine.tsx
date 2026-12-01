import type { JSX } from "react";
import type { Scenario } from "../../engine/types";
import { type Feedback, feedbackText } from "../../presentation/feedback";
import type { PlanningSession } from "../../state/planning";

/** What the game said to the player's last change, at the top of the card that made it (coding principles: one feedback boundary). */
export function FeedbackLine({ only, scenario, session }: { readonly only?: readonly Feedback["code"][]; readonly scenario: Scenario; readonly session: PlanningSession }): JSX.Element | null {
  const { feedback } = session.draft;
  if (feedback === undefined || (only !== undefined && !only.includes(feedback.code))) return null;
  const refused = feedback.code === "refused" || feedback.code === "held-back";
  return <p className="card-feedback" data-tone={refused ? "refused" : "given"} role="status">{feedbackText(scenario, feedback)}</p>;
}
