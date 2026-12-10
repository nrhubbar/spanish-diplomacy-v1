import { requireGeneral } from "../../../engine/lookup";
import type { FatigueOutcome, MoraleTurnOutcome } from "../../../engine/types";
import { t } from "../../../i18n";
import "../../../i18n/en/report";
import { type ReportLines, territoryLabel, unitLabel } from "./lines";

/** The morale outcomes as report sentences. Fatigue and rally are both public. */

/** One unit's fatigue, in a sentence; `unit` is its name. */
function fatigueSentence(outcome: FatigueOutcome, unit: string): string {
  if (outcome.fatigue === 0) return t("report.rested", { unit });
  return t(outcome.demoralized ? "report.exhausted" : "report.tiring", { fatigue: outcome.fatigue, unit });
}

export const moraleLines: ReportLines<MoraleTurnOutcome> = {
  fatigue: (outcome, { scenario }) => fatigueSentence(outcome, unitLabel(scenario, outcome.unitId)),
  rallied: (outcome, { scenario }) =>
    t("report.rallied", {
      count: outcome.unitIds.length,
      general: requireGeneral(scenario, outcome.generalId).name,
      territory: territoryLabel(scenario, outcome.territoryId)
    })
};
