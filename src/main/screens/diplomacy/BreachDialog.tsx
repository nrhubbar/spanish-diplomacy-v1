import type { JSX } from "react";
import { useAppDispatch } from "../../hooks";
import { useT } from "../../i18n/useT";
import "../../i18n/en/diplomacyScreen";
import type { Scenario } from "../../engine/types";
import { confirmBreach, dismissBreach } from "../../state/gameActions";
import type { PlanningSession } from "../../state/planning";
import { BreachNote } from "./BreachNote";

/**
 * The warning before an order that would break a promise (`state/planning/breach.ts` holds the
 * order back). It stands over the map; "Give it anyway" adds the order, "Cancel" leaves it out.
 * Loaded when first needed, so a game with no treaties never fetches it.
 */
export default function BreachDialog({
  scenario,
  session
}: {
  readonly scenario: Scenario;
  readonly session: PlanningSession;
}): JSX.Element | null {
  const dispatch = useAppDispatch();
  const t = useT();
  const held = session.draft.breach;
  if (held === undefined) return null;
  return (
    <div className="dip-breach-host">
      <BreachNote
        breaches={held.breaches}
        confirm={t("diplomacyScreen.breachGive")}
        onCancel={() => {
          dispatch(dismissBreach());
        }}
        onGive={() => {
          dispatch(confirmBreach());
        }}
        scenario={scenario}
        state={session.game.state}
      />
    </div>
  );
}
