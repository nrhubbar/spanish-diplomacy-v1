import { currentLevel } from "../../../engine/economy/catalogue";
import type { EconomyTurnOutcome } from "../../../engine/types";
import { t } from "../../../i18n";
import "../../../i18n/en/report";
import { amountText, nothingText, projectBaseName, signedAmountText } from "../../economy/amounts";
import { refusalText } from "../../words/refusals";
import { factionLabel, type ReportLines, subTerritoryLabel } from "./lines";

/**
 * The economy outcomes as report sentences, naming the project, the district and
 * the amounts. Income, queued, progressing and refunded builds are private; a forfeit
 * reaches both holders, and only the previous holder reads what it paid.
 */
export const economyLines: ReportLines<EconomyTurnOutcome> = {
  "build-queued": (outcome, { scenario }) => {
    const values = {
      ahead: outcome.position,
      amount: amountText(scenario, outcome.paid, " and "),
      district: subTerritoryLabel(scenario, outcome.order.subTerritoryId),
      project: projectBaseName(scenario, outcome.order.project)
    };
    return t(outcome.position === 0 ? "report.buildStarts" : "report.buildWaits", values);
  },
  "build-progressed": (outcome, { scenario }) =>
    t("report.buildProgressed", {
      district: subTerritoryLabel(scenario, outcome.subTerritoryId),
      done: outcome.progress,
      project: projectBaseName(scenario, outcome.project),
      turns: outcome.turns
    }),
  "build-completed": ({ project, subTerritoryId }, { scenario, state }) => {
    const values = {
      district: subTerritoryLabel(scenario, subTerritoryId),
      project: projectBaseName(scenario, project)
    };
    if (project.kind === "building") return t("report.built", values);
    // The level is read from the board, when the report has it.
    const site = state?.subTerritories[subTerritoryId];
    return site === undefined
      ? t("report.raisedOne", values)
      : t("report.raisedTo", { ...values, level: currentLevel(site, project) });
  },
  "build-forfeited": (outcome, { scenario, viewer }) => {
    const forfeited = t("report.forfeited", {
      district: subTerritoryLabel(scenario, outcome.subTerritoryId),
      next: factionLabel(scenario, outcome.newHolder),
      previous: factionLabel(scenario, outcome.previousHolder),
      project: projectBaseName(scenario, outcome.project)
    });
    return viewer === outcome.previousHolder
      ? `${forfeited} ${t("report.forfeitedPaid", { amount: amountText(scenario, outcome.lost, " and ") })}`
      : forfeited;
  },
  "build-refunded": (outcome, { scenario }) => {
    const refund = amountText(scenario, outcome.refund, " and ");
    const line = t("report.notBuilt", {
      district: subTerritoryLabel(scenario, outcome.subTerritoryId),
      project: projectBaseName(scenario, outcome.project),
      reason: refusalText(scenario, outcome.refusal)
    });
    return refund === nothingText() ? line : `${line} ${t("report.refunded", { amount: refund })}`;
  },
  income: (outcome, { scenario }) => {
    const income = t("report.income", { amount: signedAmountText(scenario, outcome.paid) });
    const cut = amountText(scenario, outcome.cut, " and ");
    return cut === nothingText() ? income : `${income} ${t("report.incomeRaids", { amount: cut })}`;
  },
  upkeep: (outcome, { scenario }) => {
    const due = t("report.upkeep", { amount: amountText(scenario, outcome.due, " and ") });
    const short = amountText(scenario, outcome.short, " and ");
    if (short === nothingText()) return due;
    const men = outcome.left.reduce((sum, entry) => sum + entry.men, 0);
    return `${due} ${t("report.upkeepShort", { amount: short })} ${t("report.menLeft", { men })}`;
  }
};
