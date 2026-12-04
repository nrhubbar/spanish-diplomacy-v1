import { type JSX, useId } from "react";
import type { FactionId, GameState, Scenario } from "../../engine/types";
import { requireFaction } from "../../engine/lookup";
import { cssVariables } from "../../components/style";
import { casualtiesView, menInFull } from "../../presentation/casualties";
import { turnLabel } from "../../presentation/turn";
import { endRuleText, goalLines, playsForShare } from "../../presentation/goals";
import { selectVictoryStanding } from "../../state/selectors";
import { StandingMeter } from "../BriefingView";
import type { CardContent } from "./CardHost";
import "../../i18n/en/app";
import "../../i18n/en/goals";
import "../../i18n/en/shell";
import { useT } from "../../i18n/useT";
import { WorldTabs } from "./WorldTabs";

interface TopCardProps {
  readonly scenario: Scenario;
  readonly state: GameState;
  readonly viewer: FactionId | undefined;
}

/**
 * The men lost since the first turn: the total, then each side that has lost any (twenty-two
 * sides in Europe would be a long column of noughts).
 */
function Casualties({ scenario, state }: Omit<TopCardProps, "viewer">): JSX.Element {
  const t = useT();
  const id = useId();
  const { sides, total } = casualtiesView(scenario, state);
  const losing = sides.filter((side) => side.men > 0);
  return (
    <section aria-labelledby={id} className="pane-section turn-casualties">
      <h3 id={id}>{t("shell.turn.casualties")}</h3>
      <p className="turn-casualties-total">{total === 0 ? t("shell.turn.noCasualties") : t("shell.turn.men", { men: menInFull(total) })}</p>
      {losing.length === 0 ? null : (
        <table aria-labelledby={id} className="casualty-table">
          <tbody>
            {losing.map((side) => (
              <tr key={side.factionId} style={cssVariables({ "--faction-color": requireFaction(scenario, side.factionId).color })}>
                <th scope="row">{side.name}</th>
                <td>{menInFull(side.men)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><th scope="row">{t("shell.turn.allSides")}</th><td>{menInFull(total)}</td></tr>
          </tfoot>
        </table>
      )}
    </section>
  );
}

/**
 * The viewer's goal: the objective in the scenario's words, then each condition of the goal with a
 * tick when it holds, and when the game ends. A side playing for the share rule also sees its
 * territories and cities against what victory needs.
 */
function Goal({ scenario, state, viewer }: Omit<TopCardProps, "viewer"> & { readonly viewer: FactionId }): JSX.Element {
  const t = useT();
  const id = useId();
  const faction = requireFaction(scenario, viewer);
  const standing = selectVictoryStanding(scenario, state, viewer);
  const lines = goalLines(scenario, state, viewer);
  return (
    <section aria-labelledby={id} className="pane-section turn-goal">
      <h3 id={id}>{t("shell.turn.goal")}</h3>
      <p className="briefing-text">{faction.briefing.objective}</p>
      <ul className="goal-list">
        {lines.map((line) => (
          <li data-held={line.holds} key={line.text}>
            <span aria-hidden="true" className="goal-tick">{line.holds ? "\u2713" : "\u25cb"}</span>
            <span className="visually-hidden">{t(line.holds ? "goals.held" : "goals.notHeld")}: </span>
            {line.text}
          </li>
        ))}
      </ul>
      <p className="pane-hint">{endRuleText(scenario)}</p>
      {playsForShare(scenario, viewer) ? (
        <div className="briefing-progress" style={cssVariables({ "--faction-color": faction.color })}>
          <StandingMeter label={t("app.briefing.territories")} measure={standing.territories} />
          <StandingMeter label={t("app.briefing.cities")} measure={standing.cities} />
        </div>
      ) : null}
    </section>
  );
}

/** The turn chip's card, titled with the turn and its date: the casualties so far, then the viewer's goal (a shared report has none). */
export function turnCard({ scenario, state, viewer }: TopCardProps): CardContent {
  return {
    body: (
      <>
        <Casualties scenario={scenario} state={state} />
        {viewer === undefined ? null : <Goal scenario={scenario} state={state} viewer={viewer} />}
      </>
    ),
    bodyFocusable: true,
    title: turnLabel(scenario, state.turnNumber)
  };
}

/** World: three tabs, Manifest, Diplomacy and Standing (every side's standing toward the win, the viewer's first). */
export function worldCard({ scenario, state, viewer }: TopCardProps, title: string): CardContent {
  return { body: <WorldTabs scenario={scenario} state={state} viewer={viewer} />, tall: true, title };
}
