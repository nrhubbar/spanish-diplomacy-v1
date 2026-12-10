import type { RecruitmentTurnOutcome, Resources, Scenario } from "../../../engine/types";
import { t } from "../../../i18n";
import "../../../i18n/en/report";
import { replenishPriceLabel, resourcesLabel, turnsLabel } from "../../economy/recruitment";
import { refusalText } from "../../words/refusals";
import { capitalLabel, type ReportLines, territoryLabel, typeLabel, unitLabel } from "./lines";
import { nothingText } from "../../economy/amounts";

/** A reason, then " 6 Funds refunded." when anything comes back. */
function withRefund(scenario: Scenario, line: string, amount: Resources): string {
  const label = resourcesLabel(scenario, amount);
  return label === nothingText() ? line : `${line} ${t("report.refunded", { amount: label })}`;
}

/**
 * The recruitment outcomes as report sentences, naming the unit, where it trains and
 * what it cost. Every kind but `training-completed` is private, so it reaches only its
 * own faction or a viewer whose recon reveals the territory.
 */
export const recruitmentLines: ReportLines<RecruitmentTurnOutcome> = {
  "training-started": (outcome, { scenario }) =>
    t("report.trainingStarted", {
      place: capitalLabel(scenario, outcome.order.territoryId),
      price: resourcesLabel(scenario, outcome.paid),
      turns: turnsLabel(outcome.turnsLeft),
      unit: unitLabel(scenario, outcome.unitId)
    }),
  "training-completed": (outcome, { scenario }) =>
    t("report.trainingDone", {
      place: capitalLabel(scenario, outcome.territoryId),
      unit: unitLabel(scenario, outcome.unitId)
    }),
  "training-paused": (outcome, { scenario }) =>
    t("report.trainingPaused", {
      place: capitalLabel(scenario, outcome.territoryId),
      territory: territoryLabel(scenario, outcome.territoryId),
      unit: unitLabel(scenario, outcome.unitId)
    }),
  "training-refunded": (outcome, { scenario }) =>
    withRefund(
      scenario,
      t("report.notRaised", {
        place: capitalLabel(scenario, outcome.territoryId),
        reason: refusalText(scenario, outcome.refusal),
        type: typeLabel(scenario, outcome.typeId)
      }),
      outcome.refund
    ),
  "replenish-applied": (outcome, { scenario }) =>
    t(outcome.recovered ? "report.replenishedRecovered" : "report.replenished", {
      men: outcome.men,
      price: replenishPriceLabel(scenario, outcome.paid),
      unit: unitLabel(scenario, outcome.order.unitId)
    }),
  "replenish-cancelled": (outcome, { scenario }) =>
    withRefund(
      scenario,
      t("report.notReplenished", {
        reason: refusalText(scenario, outcome.refusal),
        unit: unitLabel(scenario, outcome.order.unitId)
      }),
      outcome.refund
    ),
  "unit-disbanded": (outcome, { scenario }) =>
    t("report.disbanded", {
      territory: territoryLabel(scenario, outcome.territoryId),
      unit: unitLabel(scenario, outcome.unitId)
    })
};
