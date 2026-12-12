import { placeName, requireFaction, requireGeneral, requireUnitType } from "../../engine/lookup";
import { unitIdentityFromId } from "../../engine/units/lookup";
import type { FactionId, MoveOrder, Scenario, TerritoryControl, TerritoryId, UnitId } from "../../engine/types";
import { glyphs } from "./glyphs";
import { formatList, t } from "../../i18n";
import "../../i18n/en/common";

/**
 * Player-facing wording for engine data: names, routes and control. The engine itself produces
 * no prose. The turn report's lines are in `report/describe.ts`, which loads with the report.
 */

export function factionName(scenario: Scenario, id: FactionId): string {
  return requireFaction(scenario, id).name;
}

/** A territory's name, or a sea zone's. */
export function territoryName(scenario: Scenario, id: TerritoryId): string {
  return placeName(scenario, id);
}

/** Names joined as a list in the current language: "A", "A and B", "A, B and C". */
export function listNames(names: readonly string[]): string {
  return formatList(names);
}

export function route(scenario: Scenario, order: MoveOrder): string {
  const legs = order.legs ?? [];
  // A route of several legs, or by rail or sea, names each leg: "Madrid \u2192 Valencia (rail) \u2192 Arag\u00f3n".
  if (legs.length > 1 || legs.some((leg) => leg.kind !== "land")) {
    return [
      territoryName(scenario, order.from),
      ...legs.map((leg) =>
        leg.kind === "land" ? territoryName(scenario, leg.to) : `${territoryName(scenario, leg.to)} (${leg.kind})`
      )
    ].join(` ${glyphs.arrow} `);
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
  const words =
    name
      .replace(/\b(?:Infantry|Regiment|Battalion|Column|Security|Guard|Detachment|Barracks|No)\.?\b/gi, " ")
      // Any letter, so accented names ("Arag\u00f3n") stay one word.
      .match(/\p{L}+/gu) ?? [];
  const initials = words
    .slice(0, number === "" ? 3 : 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join("");
  return `${initials}${number}`.slice(0, 4);
}

/**
 * A scenario unit's own name, a recruited unit's made from its type and number ("Truck column
 * No. 1", or "Truck column (new)" while it trains), or a replacement general's.
 */
export function unitName(scenario: Scenario, id: UnitId): string {
  const own = scenario.index.units.get(id);
  if (own !== undefined) return own.name;
  const { generalId, serial, type } = unitIdentityFromId(scenario, id);
  if (generalId !== undefined) return requireGeneral(scenario, generalId).name;
  const typeName = requireUnitType(scenario, type).name;
  return serial === undefined ? `${typeName} (new)` : `${typeName} No. ${String(serial)}`;
}
