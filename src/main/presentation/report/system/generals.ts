import { requireGeneral } from "../../../engine/lookup";
import type { GeneralId, GeneralsTurnOutcome, Scenario } from "../../../engine/types";
import { t } from "../../../i18n";
import "../../../i18n/en/report";
import { type ReportLines, territoryLabel } from "./lines";

/** The generals outcomes as report sentences. All are public: generals show on the board. */

function general(scenario: Scenario, id: GeneralId): string {
  return requireGeneral(scenario, id).name;
}

export const generalsLines: ReportLines<GeneralsTurnOutcome> = {
  "general-died": (outcome, { scenario }) =>
    t("report.generalDied", {
      general: general(scenario, outcome.generalId),
      territory: territoryLabel(scenario, outcome.territoryId)
    }),
  "general-sacked": (outcome, { scenario }) =>
    t("report.generalSacked", { general: general(scenario, outcome.generalId) }),
  "replacement-due": (outcome, { scenario }) =>
    t("report.generalDue", { general: general(scenario, outcome.generalId), turn: outcome.arrivesOnTurn }),
  "replacement-arrived": (outcome, { scenario }) =>
    t("report.generalArrived", {
      general: general(scenario, outcome.generalId),
      territory: territoryLabel(scenario, outcome.territoryId)
    })
};
