import type { ContestedTurnOutcome } from "../../../engine/types";
import { t } from "../../../i18n";
import "../../../i18n/en/report";
import { factionLabel, type ReportLines, subTerritoryLabel, territoryLabel, unitLabel } from "./lines";
import { listNames } from "../../words/names";

/**
 * The contested outcomes as report sentences. All are
 * public: they show on the board. The districts that changed hands are listed in the report's
 * territory changes (`SubTerritoryChanges`).
 */
export const contestedLines: ReportLines<ContestedTurnOutcome> = {
  withdrew: ({ order }, { scenario }) =>
    t("report.withdrew", {
      from: territoryLabel(scenario, order.from),
      to: territoryLabel(scenario, order.to),
      unit: unitLabel(scenario, order.unitId)
    }),
  "path-surrender": (outcome, { scenario }) =>
    t("report.pathSurrender", {
      from: territoryLabel(scenario, outcome.from),
      unit: unitLabel(scenario, outcome.unitId)
    }),
  "rail-damaged": (outcome, { scenario }) =>
    t("report.railDamaged", {
      after: outcome.after,
      before: outcome.before,
      district: subTerritoryLabel(scenario, outcome.subTerritoryId)
    }),
  "pocket-cut": (outcome, { scenario }) =>
    t("report.pocketCut", {
      count: outcome.unitIds.length,
      districts: listNames(outcome.subTerritoryIds.map((id) => subTerritoryLabel(scenario, id))),
      territory: territoryLabel(scenario, outcome.territoryId)
    }),
  "territory-flipped": (outcome, { scenario }) =>
    t("report.territoryFlipped", {
      side: factionLabel(scenario, outcome.factionId),
      territory: territoryLabel(scenario, outcome.territoryId)
    })
};
