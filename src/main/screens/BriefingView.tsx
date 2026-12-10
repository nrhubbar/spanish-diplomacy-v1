import { type JSX, useId } from "react";
import { MapControlsHelp } from "../components/MapControlsHelp";
import { requireFaction } from "../engine/lookup";
import type { FactionId, GameState, Scenario } from "../engine/types";
import { cssVariables } from "../components/style";
import { selectVictoryStanding, type VictoryMeasure } from "../state/selectors";
import { goalLines, playsForShare } from "../presentation/turn/goals";
import "../i18n/en/app";
import "../i18n/en/goals";
import "../i18n/en/home";
import { useT } from "../i18n/useT";

interface BriefingViewProps {
  readonly factionId: FactionId;
  readonly scenario: Scenario;
  readonly state: GameState;
}

/**
 * The Briefing pane body: the faction's objective, live progress toward victory, the
 * turn-1 intelligence report, and the map controls. The rules are on the Rules page.
 */
export function BriefingView({ factionId, scenario, state }: BriefingViewProps): JSX.Element {
  const t = useT();
  const ids = useId();
  const faction = requireFaction(scenario, factionId);
  const standing = selectVictoryStanding(scenario, state, factionId);
  const share = playsForShare(scenario, factionId);
  return (
    <>
      <section aria-labelledby={`${ids}-objective`} className="pane-section">
        <h3 id={`${ids}-objective`}>{t("app.briefing.objective")}</h3>
        <p className="briefing-text">{faction.briefing.objective}</p>
      </section>
      <section aria-labelledby={`${ids}-progress`} className="pane-section">
        <h3 id={`${ids}-progress`}>{t("app.briefing.progress")}</h3>
        {share ? null : <GoalList factionId={factionId} scenario={scenario} state={state} />}
        <div className="briefing-progress" style={cssVariables({ "--faction-color": faction.color })}>
          <StandingMeter label={t("app.briefing.territories")} measure={standing.territories} />
          {/* Cities win only under the share rule; a side with a goal of its own sees the goal's parts instead. */}
          {share ? <StandingMeter label={t("app.briefing.cities")} measure={standing.cities} /> : null}
        </div>
      </section>
      {state.turnNumber === 1 ? (
        <section aria-labelledby={`${ids}-report`} className="pane-section">
          <h3 id={`${ids}-report`}>{t("app.briefing.report")}</h3>
          <blockquote className="briefing-report">
            <p>{faction.briefing.firstTurnHint}</p>
          </blockquote>
        </section>
      ) : null}
      <section aria-labelledby={`${ids}-controls`} className="pane-section">
        <h3 id={`${ids}-controls`}>{t("home.settingsScreen.mapControls")}</h3>
        <MapControlsHelp />
      </section>
    </>
  );
}

/** The side's goal, condition by condition, each with a tick when it holds (the Briefing, the turn card). */
export function GoalList({ factionId, scenario, state }: BriefingViewProps): JSX.Element {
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

/** One measure of the standing toward victory, as words and a meter (the Briefing, the turn card). */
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
