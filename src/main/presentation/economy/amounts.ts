import { queuedLevel, sameProject } from "../../engine/economy/catalogue";
import { amountOf } from "../../engine/economy/resources";
import type {
  BuildingEffect,
  BuildProject,
  DevelopmentEffect,
  LinkWork,
  RecruitRequirement,
  ResourceId,
  Resources,
  Scenario,
  SubTerritoryState
} from "../../engine/types";
import { glyphs } from "../words/glyphs";
import { signedTenths, tenths } from "../words/numbers";
import { formatNumber, type MessageKey, t } from "../../i18n";
import "../../i18n/en/common";
import { requireBuilding, requireDevelopment, requireResource } from "../../engine/lookup";

/**
 * Words for the economy: amounts, projects and building effects. Resources are named
 * from the scenario, never from code, and read through their display scale.
 */

const separator = ` ${glyphs.dot} `;

function displayOf(scenario: Scenario, resourceId: ResourceId) {
  return scenario.resources.find((resource) => resource.id === resourceId)?.display;
}

/** An amount of one resource as the header shows it, to a tenth: "18k" for Manpower, "1.5" for Funds. */
export function resourceAmount(scenario: Scenario, resourceId: ResourceId, value: number): string {
  return `${tenths(value)}${displayOf(scenario, resourceId)?.suffix ?? ""}`;
}

/** An amount with its sign, using a true minus: "+9k", "\u22123", "+0". */
export function signedResourceAmount(scenario: Scenario, resourceId: ResourceId, value: number): string {
  return `${signedTenths(value)}${displayOf(scenario, resourceId)?.suffix ?? ""}`;
}

/** An amount in full, points times the display unit: "18,000" for 18 Manpower, "42" for Funds. */
export function resourceAmountInFull(scenario: Scenario, resourceId: ResourceId, value: number): string {
  const full = Math.round(value * (displayOf(scenario, resourceId)?.unit ?? 1));
  return String(full).replace(/\B(?=(\d{3})+(?!\d))/gu, ",");
}

/** What an amount of nothing reads as. Callers compare against it, so they never test for the English word. */
export function nothingText(): string {
  return t("common.nothing");
}

/** "6 Funds \u00b7 3k Manpower"-style list; zeros left out; "nothing" when empty. */
export function amountText(scenario: Scenario, amount: Resources, joiner = separator): string {
  const parts = scenario.resources.flatMap((resource) => {
    const value = amount[resource.id] ?? 0;
    return value === 0 ? [] : [`${resourceAmount(scenario, resource.id, value)} ${resource.name}`];
  });
  return parts.length === 0 ? nothingText() : parts.join(joiner);
}

/** "+6 Funds \u00b7 +1k Manpower"; zeros left out; "nothing" when empty. */
export function signedAmountText(scenario: Scenario, amount: Resources): string {
  const parts = scenario.resources.flatMap((resource) => {
    const value = amount[resource.id] ?? 0;
    return value === 0 ? [] : [`${signedResourceAmount(scenario, resource.id, value)} ${resource.name}`];
  });
  return parts.length === 0 ? nothingText() : parts.join(separator);
}

/** The link works as the build lists name them. */
const linkWorkNames = {
  "new-rail": "common.work.newRail",
  "rail-upgrade": "common.work.railUpgrade",
  "road-upgrade": "common.work.roadUpgrade"
} as const satisfies Readonly<Record<LinkWork, MessageKey>>;

/** The project's base name: the building, the track, Rail or Port, or the link work. */
export function projectBaseName(scenario: Scenario, project: BuildProject): string {
  switch (project.kind) {
    case "building":
      return requireBuilding(scenario, project.buildingId).name;
    case "development":
      return requireDevelopment(scenario, project.developmentId).name;
    case "improvement":
      return t(project.improvement === "rail" ? "common.work.rail" : "common.work.port");
    case "link":
      return t(linkWorkNames[project.work]);
  }
}

/** A project as the queue shows it: "Barracks", or "Farms 1 \u2192 2" for a level after those queued ahead. */
export function projectName(
  scenario: Scenario,
  site: SubTerritoryState | undefined,
  project: BuildProject,
  levelBefore?: number
): string {
  const base = projectBaseName(scenario, project);
  if (project.kind === "building" || project.kind === "link" || site === undefined) return base;
  const from = levelBefore ?? queuedLevel(site, project);
  return `${base} ${String(from)} ${glyphs.arrow} ${String(from + 1)}`;
}

/** What a development track's level does beyond its yield, in a few words. */
export function developmentEffectText(effect: DevelopmentEffect): string {
  return t("common.effect.recruitOrders", { count: effect.extra });
}

/** What a building effect does, in a few words. */
export function buildingEffectText(scenario: Scenario, effect: BuildingEffect): string {
  switch (effect.kind) {
    case "replenish-cap":
      return t("common.effect.replenishMore", { share: formatNumber(effect.share, { style: "percent" }) });
    case "replenish-discount":
      return t("common.effect.replenishCheaper", {
        resource: requireResource(scenario, effect.resource).name,
        share: formatNumber(effect.share, { style: "percent" })
      });
    case "rail-capacity":
      return t("common.effect.railUnits", { count: effect.units });
    case "airbase":
      return t("common.effect.basesAircraft");
    case "all-weather-airbase":
      return t("common.effect.allWeather");
    case "defence-roll":
      return t("common.effect.defence", { roll: String(effect.roll) });
    case "manifest-slots":
      return t("common.effect.manifestSlots", { count: effect.slots });
  }
}

/** The names of the unit types whose recruitment needs the project (a building, or a development track's first level). */
export function unlockedTypes(scenario: Scenario, project: RecruitRequirement): readonly string[] {
  return scenario.unitTypes
    .filter((type) => type.recruit?.requires.some((requirement) => sameProject(requirement, project)) === true)
    .map((type) => type.name);
}

/** The unit types whose recruitment needs the project, as "recruits Infantry, Cavalry". */
function unlocksText(scenario: Scenario, project: RecruitRequirement): string | undefined {
  const types = unlockedTypes(scenario, project);
  return types.length === 0
    ? undefined
    : t("common.effect.recruits", {
        types: `${types.slice(0, 3).join(", ")}${types.length > 3 ? glyphs.ellipsis : ""}`
      });
}

/** What finishing the project gives: yield, effects, or what it unlocks. */
export function projectEffectText(scenario: Scenario, project: BuildProject): string | undefined {
  switch (project.kind) {
    case "development": {
      const track = scenario.index.development.get(project.developmentId);
      if (track === undefined) return undefined;
      const yields = t("common.effect.yields", {
        amount: signedResourceAmount(scenario, track.resource, track.yieldPerLevel),
        resource: requireResource(scenario, track.resource).name
      });
      const unlocks = unlocksText(scenario, project);
      return [yields, ...track.effects.map(developmentEffectText), ...(unlocks === undefined ? [] : [unlocks])].join(
        ", "
      );
    }
    case "improvement":
      return t(project.improvement === "rail" ? "common.effect.longerRail" : "common.effect.moreLandings");
    case "link":
      return t(project.work === "road-upgrade" ? "common.effect.truckRoad" : "common.effect.longerRail");
    case "building": {
      const building = scenario.index.buildings.get(project.buildingId);
      if (building === undefined) return undefined;
      const unlocks = unlocksText(scenario, project);
      const parts = [
        ...building.effects.map((effect) => buildingEffectText(scenario, effect)),
        ...(unlocks === undefined ? [] : [unlocks])
      ];
      return parts.length === 0 ? undefined : parts.join(", ");
    }
  }
}

/** How much of one resource an amount holds, as the header shows it. */
export function amountHeld(scenario: Scenario, amount: Resources, resourceId: ResourceId): string {
  return resourceAmount(scenario, resourceId, amountOf(amount, resourceId));
}
