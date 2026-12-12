import { itemOf } from "../../../engine/manifest/items";
import type { ManifestTurnOutcome } from "../../../engine/types";
import { t } from "../../../i18n";
import "../../../i18n/en/manifest";
import { amountText } from "../../economy/amounts";
import { itemName, manifestRefusalText } from "../../manifest/items";
import { factionLabel, type ReportLines, subTerritoryLabel, territoryLabel, unitsLabel } from "./lines";
import { listNames } from "../../words/names";

/**
 * Manifest outcomes as report sentences. The engine's outcomes carry codes and ids; the item's
 * name and the amounts are written here. Starts, progress and refunds are the faction's own
 * (`engine/visibility.ts`); finished items and tie rolls are public.
 */
export const manifestLines: ReportLines<ManifestTurnOutcome> = {
  "manifest-started": (outcome, { scenario }) => {
    const item = itemName(scenario, outcome.itemId);
    const started = Object.values(outcome.paid).some((amount) => amount !== 0)
      ? t("manifest.report.started", { amount: amountText(scenario, outcome.paid, " and "), item })
      : t("manifest.report.resumed", { item });
    return outcome.pausedItemId === undefined
      ? started
      : `${started} ${t("manifest.report.paused", { item: itemName(scenario, outcome.pausedItemId) })}`;
  },
  "manifest-refused": (outcome, { scenario }) =>
    t("manifest.report.notStarted", {
      item: itemName(scenario, outcome.order.itemId),
      reason: manifestRefusalText(scenario, outcome.refusal, outcome.order.factionId)
    }),
  "manifest-progressed": (outcome, { scenario }) =>
    t("manifest.report.progressed", {
      done: outcome.progress,
      item: itemName(scenario, outcome.itemId),
      turns: outcome.turns
    }),
  "manifest-completed": (outcome, { scenario }) =>
    t(outcome.bypassed === true ? "manifest.report.bypassed" : "manifest.report.completed", {
      item: itemName(scenario, outcome.itemId),
      side: factionLabel(scenario, outcome.factionId)
    }),
  "manifest-waiting": (outcome, { scenario }) =>
    t("manifest.report.waiting", {
      item: itemName(scenario, outcome.itemId),
      places: listNames(outcome.territoryIds.map((id) => territoryLabel(scenario, id)))
    }),
  "manifest-slot-lost": (outcome, { scenario }) =>
    t("manifest.report.slotLost", { item: itemName(scenario, outcome.itemId) }),
  "manifest-tie": (outcome, { scenario }) =>
    t("manifest.report.tie", {
      item: itemName(scenario, outcome.itemId),
      rolls: listNames(outcome.rolls.map((roll) => `${factionLabel(scenario, roll.factionId)} ${String(roll.die)}`)),
      sides: listNames(outcome.rolls.map((roll) => factionLabel(scenario, roll.factionId))),
      winner: factionLabel(scenario, outcome.winnerFactionId)
    }),
  "manifest-lost": (outcome, { scenario }) =>
    t("manifest.report.lost", {
      amount: amountText(scenario, outcome.refund, " and "),
      item: itemName(scenario, outcome.itemId),
      winner: factionLabel(scenario, outcome.winnerFactionId)
    }),
  "manifest-closed": (outcome, { scenario }) =>
    t("manifest.report.closed", {
      amount: amountText(scenario, outcome.refund, " and "),
      by: listNames(outcome.by.map((id) => itemName(scenario, id))),
      item: itemName(scenario, outcome.itemId)
    }),
  "manifest-rallied": (outcome, { scenario }) =>
    t("manifest.report.rallied", {
      item: itemName(scenario, outcome.itemId),
      units: unitsLabel(scenario, outcome.unitIds)
    }),
  "manifest-aid": (outcome, { scenario }) =>
    t("manifest.report.aid", {
      change: t(
        outcome.change > 0
          ? "manifest.report.aidMore"
          : outcome.change < 0
            ? "manifest.report.aidFewer"
            : "manifest.report.aidAsStated"
      ),
      die: outcome.die,
      item: itemName(scenario, outcome.itemId)
    }),
  "manifest-granted": (outcome, { scenario }) => {
    const gifts: string[] = [];
    if (outcome.unitIds.length > 0)
      gifts.push(
        t("manifest.report.grantedUnits", {
          place: territoryLabel(scenario, outcome.territoryId ?? scenario.territories[0]?.id ?? ("" as never)),
          units: unitsLabel(scenario, outcome.unitIds)
        })
      );
    if (outcome.buildings.length > 0) {
      gifts.push(
        t("manifest.report.grantedBuildings", {
          building: scenario.index.buildings.get(outcome.buildings[0]?.buildingId as never)?.name ?? "",
          districts: listNames(outcome.buildings.map((entry) => subTerritoryLabel(scenario, entry.subTerritoryId)))
        })
      );
    }
    if (Object.values(outcome.stock).some((amount) => amount !== 0))
      gifts.push(amountText(scenario, outcome.stock, " and "));
    return t("manifest.report.granted", {
      gifts: listNames(gifts),
      item: itemOf(scenario, outcome.itemId)?.name ?? ""
    });
  },
  "manifest-trust": (outcome, { scenario }) =>
    t(
      outcome.change > 0
        ? "manifest.report.trustUp"
        : outcome.change < 0
          ? "manifest.report.trustDown"
          : "manifest.report.trustSame",
      {
        item: itemName(scenario, outcome.itemId),
        points: Math.abs(outcome.change),
        side: factionLabel(scenario, outcome.toward)
      }
    ),
  "manifest-owed": (outcome, { scenario }) => {
    const short = Object.values(outcome.short).some((amount) => amount > 0);
    return t(short ? "manifest.report.owedShort" : "manifest.report.owed", {
      amount: amountText(scenario, outcome.paid, " and "),
      item: itemName(scenario, outcome.itemId),
      left: outcome.turnsLeft,
      short: amountText(scenario, outcome.short, " and ")
    });
  }
};
