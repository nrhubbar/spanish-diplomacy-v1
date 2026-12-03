import type { HeldBackCause, MoveLeg, MovementTurnOutcome, Scenario, TerritoryId } from "../../engine/types";
import { t } from "../../i18n";
import "../../i18n/en/report";
import { glyphs } from "../glyphs";
import { subTerritoryName } from "../movement";
import { factionLabel, listNames, type ReportLines, territoryLabel, unitsLabel } from "./lines";

/** M1-M5: the movement outcomes as report sentences. All are public: units show on the board. */

/** M3-M5: "Madrid → Valencia (rail) → Aragón". */
function routeText(scenario: Scenario, from: TerritoryId, legs: readonly MoveLeg[]): string {
  return [
    territoryLabel(scenario, from),
    ...legs.map((leg) => (leg.kind === "land" ? territoryLabel(scenario, leg.to) : t("report.leg", { mode: leg.kind, place: territoryLabel(scenario, leg.to) })))
  ].join(` ${glyphs.arrow} `);
}

/** Why a move stayed where it was, in a sentence. */
function heldBackText(scenario: Scenario, cause: HeldBackCause, to: TerritoryId): string {
  const destination = territoryLabel(scenario, to);
  switch (cause.reason) {
    case "allowance":
      return t("report.tooFar", { to: destination });
    case "rail-full": {
      const { boarding, left, places } = cause.rail;
      const station = subTerritoryName(scenario, boarding);
      return left === 0 ? t("report.trainsFull", { station }) : t("report.trainsShort", { left, places, station });
    }
    case "port-landings":
      return t("report.portFull", { to: destination });
    case "amphibious-lane":
      return t("report.laneUsed", { to: destination });
    case "cannot-fight":
      return t("report.cannotFight", { to: destination });
  }
}

export const movementLines: ReportLines<MovementTurnOutcome> = {
  "move-held-back": (outcome, { scenario }) =>
    t("report.stayed", { from: territoryLabel(scenario, outcome.from), reason: heldBackText(scenario, outcome, outcome.to), units: unitsLabel(scenario, outcome.unitIds) }),
  "move-intercepted": (outcome, { scenario }) =>
    t("report.intercepted", {
      at: territoryLabel(scenario, outcome.stoppedAt),
      count: outcome.unitIds.length,
      sides: listNames(outcome.byFactionIds.map((id) => factionLabel(scenario, id))),
      to: territoryLabel(scenario, outcome.to),
      units: unitsLabel(scenario, outcome.unitIds)
    }),
  "move-transit": (outcome, { scenario }) =>
    t("report.travelled", { route: routeText(scenario, outcome.from, outcome.legs), units: unitsLabel(scenario, outcome.unitIds) })
};
