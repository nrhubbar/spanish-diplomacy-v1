import type { JSX } from "react";
import { EconomyIcon } from "../../components/economy/EconomyIcon";
import type { FactionId, IncomeOutcome, Scenario, TurnResolutionResult, UpkeepOutcome } from "../../engine/types";
import { amountText, nothingText } from "../../presentation/economy/amounts";
import { describeSystemOutcome } from "../../presentation/report/system/describe";
import { spentBy } from "../../presentation/economy/treasury";
import "../../i18n/en/summary";
import { useT } from "../../i18n/useT";

/**
 * The viewer's treasury for the turn: income from the territories held whole (after
 * raid cuts), upkeep, then what this turn's orders spent. Private, so it renders only for a report with
 * one viewer, and only from the viewer's own outcomes.
 */
export function Treasury({
  result,
  scenario,
  viewer
}: {
  readonly result: TurnResolutionResult;
  readonly scenario: Scenario;
  readonly viewer: FactionId | undefined;
}): JSX.Element | null {
  const t = useT();
  if (viewer === undefined || scenario.rules.economy === "none") return null;
  const income = result.outcomes.find(
    (outcome): outcome is IncomeOutcome => outcome.kind === "income" && outcome.factionId === viewer
  );
  const upkeep = result.outcomes.find(
    (outcome): outcome is UpkeepOutcome => outcome.kind === "upkeep" && outcome.factionId === viewer
  );
  const spent = amountText(scenario, spentBy(result.outcomes, viewer), " and ");
  if (income === undefined && upkeep === undefined && spent === nothingText()) return null;
  return (
    <section aria-labelledby="treasury-title" className="pane-section treasury">
      <h3 id="treasury-title">{t("summary.treasury")}</h3>
      <ul className="treasury-lines">
        {income === undefined ? null : (
          <li>
            <EconomyIcon name="coin" />
            <span>{describeSystemOutcome(income, { scenario, state: result.finalState, viewer })}</span>
          </li>
        )}
        {upkeep === undefined ? null : (
          <li>
            <EconomyIcon name="people" />
            <span>{describeSystemOutcome(upkeep, { scenario, state: result.finalState, viewer })}</span>
          </li>
        )}
        {spent === nothingText() ? null : (
          <li>
            <EconomyIcon name="crate" />
            <span>{t("summary.spent", { amount: spent })}</span>
          </li>
        )}
      </ul>
    </section>
  );
}
