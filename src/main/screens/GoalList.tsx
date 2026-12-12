import type { JSX } from "react";
import type { FactionId, GameState, Scenario } from "../engine/types";
import type { VictoryMeasure } from "../state/selectors";
import { goalLines } from "../presentation/turn/goals";
import "../i18n/en/app";
import "../i18n/en/goals";
import "../i18n/en/home";
import { useT } from "../i18n/useT";

interface GoalListProps {
  readonly factionId: FactionId;
  readonly scenario: Scenario;
  readonly state: GameState;
}

/** The side's goal, condition by condition, each with a tick when it holds (the turn card). */
export function GoalList({ factionId, scenario, state }: GoalListProps): JSX.Element {
  const t = useT();
  return (
    <ul className="goal-list">
      {goalLines(scenario, state, factionId).map((line, index) => (
        // Keyed by place in the goal's fixed order: two conditions may read the same.
        <li data-held={line.holds} key={index}>
          <span aria-hidden="true" className="goal-tick">
            {line.holds ? "\u2713" : "\u25cb"}
          </span>
          <span className="visually-hidden">{t(line.holds ? "goals.held" : "goals.notHeld")}: </span>
          {line.text}
        </li>
      ))}
    </ul>
  );
}

/** One measure of the standing toward victory, as words and a meter (the turn card). */
export function StandingMeter({
  label,
  measure
}: {
  readonly label: string;
  readonly measure: VictoryMeasure;
}): JSX.Element {
  const t = useT();
  const { held, needed, total } = measure;
  const summary = t("app.briefing.standing", { held, needed, total });
  return (
    <div className="meter">
      <span className="meter-label">
        <strong>{label}</strong>
        {t("app.briefing.meterValue", { standing: summary })}
      </span>
      <meter
        aria-label={t("app.briefing.meter", { label, standing: summary })}
        max={needed}
        min={0}
        value={Math.min(held, needed)}
      />
    </div>
  );
}
