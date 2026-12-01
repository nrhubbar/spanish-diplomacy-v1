import { requireGeneral } from "../../engine/lookup";
import type { FatigueOutcome, MoraleTurnOutcome } from "../../engine/types";
import { t } from "../../i18n";
import "../../i18n/en/report";
import { type ReportLines, territoryLabel, unitLabel } from "./lines";

/** C4-C7, U5: the morale outcomes as report sentences. Owners: m3r1-d20-combat (fatigue) and m3r1-air-generals (rally). Both are public. */

/** C6: one unit's fatigue, in a sentence; `unit` is its name. */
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
