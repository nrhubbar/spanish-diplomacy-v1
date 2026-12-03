import { listNames } from "./systemText/lines";
import { requireFaction, requireTerritory } from "../engine/lookup";
import type { FactionId, MoveOrder, Scenario, TerritoryControl, TerritoryId } from "../engine/types";
import { glyphs } from "./glyphs";
import { unitName } from "./unitName";
import { t } from "../i18n";
import "../i18n/en/common";

/**
 * Player-facing wording for engine data: names, routes and control. The engine itself produces
 * no prose. The turn report's lines are in `reportText.ts`, which loads with the report.
 */

export function factionName(scenario: Scenario, id: FactionId): string {
  return requireFaction(scenario, id).name;
}

export function territoryName(scenario: Scenario, id: TerritoryId): string {
  return requireTerritory(scenario, id).name;
}

export { listNames, unitName };

export function route(scenario: Scenario, order: MoveOrder): string {
  const legs = order.legs ?? [];
  // M4, M5: a route of several legs, or by rail or sea, names each leg: "Madrid \u2192 Valencia (rail) \u2192 Arag\u00f3n".
  if (legs.length > 1 || legs.some((leg) => leg.kind !== "land")) {
    return [territoryName(scenario, order.from), ...legs.map((leg) => (leg.kind === "land" ? territoryName(scenario, leg.to) : `${territoryName(scenario, leg.to)} (${leg.kind})`))].join(` ${glyphs.arrow} `);
  }
  return `${territoryName(scenario, order.from)} ${glyphs.arrow} ${territoryName(scenario, order.to)}`;
}

/** Short controller name for change lists: a faction or "Contested". */
export function controllerName(scenario: Scenario, control: TerritoryControl): string {
  return control.kind === "controlled" ? factionName(scenario, control.factionId) : t("common.contested");
}

/** Short counter designation: initials plus number, e.g. "Wad-Ras Infantry Regiment No. 1" -> "WR1". */
export function unitDesignation(name: string): string {
  const number = /(?:No\.\s*)?(\d+)\b/.exec(name)?.[1] ?? "";
  const words = name
    .replace(/\b(?:Infantry|Regiment|Battalion|Column|Security|Guard|Detachment|Barracks|No)\.?\b/gi, " ")
    // Any letter, so accented names ("Arag\u00f3n") stay one word.
    .match(/\p{L}+/gu) ?? [];
  const initials = words.slice(0, number === "" ? 3 : 2).map((word) => word.charAt(0).toUpperCase()).join("");
  return `${initials}${number}`.slice(0, 4);
}
