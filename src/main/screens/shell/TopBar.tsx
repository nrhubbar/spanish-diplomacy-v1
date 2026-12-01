import type { JSX } from "react";
import { requireFaction } from "../../engine/lookup";
import type { FactionId, GameState, Scenario } from "../../engine/types";
import { cssVariables } from "../../components/style";
import { ResourceChips } from "../../components/header/ResourceChips";
import { TimerChip } from "../../components/header/TimerChip";
import { turnLabel } from "../../presentation/turn";
import { selectVictoryStanding } from "../../state/selectors";
import "../../i18n/en/shell";
import { useT } from "../../i18n/useT";

interface TopBarProps {
  readonly scenario: Scenario;
  /** The visible state of the player at the screen. */
  readonly state: GameState;
  /** The side whose bar this is; without one (a shared report) only the turn shows. */
  readonly viewer?: FactionId;
}

/**
 * The one-row top bar: whose turn it is, the turn timer when the game has one, then a chip for each
 * resource (named by the scenario: Funds, Manpower) and the Goal, territories held of those needed.
 */
export function TopBar({ scenario, state, viewer }: TopBarProps): JSX.Element {
  const t = useT();
  const faction = viewer === undefined ? undefined : requireFaction(scenario, viewer);
  // The territories the viewer holds of those victory needs ("6 of 10").
  const goal = viewer === undefined ? undefined : selectVictoryStanding(scenario, state, viewer).territories;
  const turn = turnLabel(scenario, state.turnNumber);
  return (
    <header aria-label={faction === undefined ? turn : t("shell.top.label", { side: faction.name, turn })} className="top-bar">
      <div className="top-side" {...(faction === undefined ? {} : { style: cssVariables({ "--faction-color": faction.color }) })}>
        {faction === undefined ? null : <strong className="top-side-name">{faction.abbreviation}</strong>}
        <span className="top-side-turn">{t("shell.top.turn", { turn: state.turnNumber })}</span>
      </div>
      <TimerChip scenario={scenario} state={state} />
      <ResourceChips scenario={scenario} state={state} {...(viewer === undefined ? {} : { viewer })} />
      {goal === undefined ? null : (
        <div aria-label={t("shell.top.goalSpoken", { held: goal.held, needed: goal.needed })} className="top-chip top-goal" role="group">
          <span aria-hidden="true" className="top-chip-name">{t("shell.top.goal")}</span>
          <span aria-hidden="true" className="top-chip-value">{t("shell.top.goalValue", { held: goal.held, needed: goal.needed })}</span>
        </div>
      )}
    </header>
  );
}
