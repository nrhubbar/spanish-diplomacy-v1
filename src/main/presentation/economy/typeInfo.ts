import { projectCost, projectPrice } from "../../engine/economy/catalogue";
import { recruitPrice } from "../../engine/manifest/effects";
import { requireBuilding, requireDevelopment, requireFaction, requireUnitType } from "../../engine/lookup";
import { baseAllowance, transportBonus } from "../../engine/movement/allowance";
import type {
  BuildingEffect,
  BuildProject,
  FactionId,
  GameState,
  Resources,
  Scenario,
  SiteProject,
  UnitEffect,
  UnitTypeId
} from "../../engine/types";
import { formatNumber, t } from "../../i18n";
import "../../i18n/en/card";
import "../../i18n/en/common";
import "../../i18n/en/info";
import {
  amountText,
  buildingEffectText,
  developmentEffectText,
  projectBaseName,
  signedResourceAmount,
  unlockedTypes
} from "./amounts";
import { actionLabel } from "../card/orderRows";
import { effectText, paysUpkeep, type UnitStat } from "../card/unitFacts";
import { requirementName } from "../words/refusals";
import { listNames } from "../words/names";
import { requireResource } from "../../engine/lookup";

/**
 * The rows of the info pane of a unit type to recruit and of a
 * building (or track, or rail or port) to build, from the scenario's data. Each row is a
 * `UnitStat`, the shape the unit details table draws: its icon, its name, a note for the icon's
 * tooltip, and its figure in words. Nothing here is a number of its own: every figure is read.
 */

/** The effects that change a roll are bonuses; the others are rules. */
const bonusEffects: ReadonlySet<UnitEffect["kind"]> = new Set([
  "roll-bonus-per-points",
  "raid-defence",
  "battle-support",
  "air-battle",
  "command-bonus"
]);

/** What a unit type is and does: its figures, what it costs and needs, how it moves, and every bonus and rule it carries. `price` is what recruiting it costs now, when that is not the catalogue's. */
export function unitTypeStats(scenario: Scenario, unitTypeId: UnitTypeId, price?: Resources): readonly UnitStat[] {
  const type = requireUnitType(scenario, unitTypeId);
  const { recruit } = type;
  const row = (kind: UnitStat["kind"], label: string, note: string, value: string): UnitStat => ({
    kind,
    label,
    note,
    value
  });
  const moves =
    type.air === undefined
      ? [
          row(
            "moves",
            t("info.unitMoves"),
            t("info.unitMovesNote"),
            t("info.unitMovesWithTrucks", { base: baseAllowance, more: transportBonus })
          ),
          row(
            "moves",
            t("info.unitFoot"),
            t("info.unitFootNote"),
            t(type.foot === true ? "info.unitFootYes" : "info.unitFootNo")
          )
        ]
      : [
          row("air", t("card.factRange"), t("card.note.range"), t("info.territories", { count: type.air.range })),
          row("air", t("info.unitMissions"), t("info.unitMissionsNote"), listNames(type.air.missions.map(actionLabel)))
        ];
  const needs =
    type.moveRequires === undefined
      ? []
      : [
          row(
            "works",
            t("info.unitNeeds"),
            t("info.unitNeedsNote"),
            listNames(type.moveRequires.buildingIds.map((id) => requireBuilding(scenario, id).name))
          )
        ];
  const requires =
    recruit === undefined || recruit.requires.length === 0
      ? []
      : [
          row(
            "works",
            t("info.unitRequires"),
            t("info.unitRequiresNote"),
            listNames(recruit.requires.map((each) => requirementName(scenario, each)))
          )
        ];
  const sides =
    recruit?.factionIds === undefined
      ? []
      : [
          row(
            "people",
            t("info.unitSides"),
            t("info.unitSidesNote"),
            listNames(recruit.factionIds.map((id) => requireFaction(scenario, id).name))
          )
        ];
  const effects = type.effects.flatMap((effect) => {
    const text = effectText(effect);
    return text === undefined
      ? []
      : [
          bonusEffects.has(effect.kind)
            ? row("arms", t("info.unitBonus"), t("info.unitBonusNote"), text)
            : row("arms", t("info.unitRule"), t("info.unitRuleNote"), text)
        ];
  });
  return [
    row("attack", t("card.factAttack"), t("card.note.unitAttack"), String(type.attack)),
    row("defence", t("card.factDefence"), t("card.note.unitDefence"), String(type.defence)),
    ...(recruit === undefined
      ? []
      : [
          row("men", t("info.unitMen"), t("info.unitMenNote"), formatNumber(recruit.establishment)),
          row("money", t("info.unitCost"), t("info.unitCostNote"), amountText(scenario, price ?? recruit.cost, ", ")),
          row(
            "fatigue",
            t("info.unitTraining"),
            t("info.unitTrainingNote"),
            t("info.turns", { count: recruit.trainingTurns })
          )
        ]),
    ...(paysUpkeep(scenario, type.upkeep)
      ? [
          row(
            "people",
            t("info.unitUpkeep"),
            t("info.unitUpkeepNote"),
            t("info.perTurn", { amount: amountText(scenario, type.upkeep, ", ") })
          )
        ]
      : []),
    ...moves,
    ...needs,
    ...requires,
    ...sides,
    ...effects
  ];
}

/** A building effect's row: the name of what it changes, its note, and the effect in words with its numbers. */
function buildingEffectRow(scenario: Scenario, effect: BuildingEffect): UnitStat {
  const value = buildingEffectText(scenario, effect);
  switch (effect.kind) {
    case "rail-capacity":
      return { kind: "moves", label: t("info.buildRailPlaces"), note: t("info.buildRailPlacesNote"), value };
    case "airbase":
      return { kind: "air", label: t("info.buildAirfield"), note: t("info.buildAirfieldNote"), value };
    case "all-weather-airbase":
      return { kind: "weather", label: t("info.buildWeather"), note: t("info.buildWeatherNote"), value };
    case "defence-roll":
      return { kind: "defence", label: t("info.buildDefence"), note: t("info.buildDefenceNote"), value };
    case "replenish-cap":
    case "replenish-discount":
      return { kind: "men", label: t("info.buildReplenish"), note: t("info.buildReplenishNote"), value };
    case "manifest-slots":
      return { kind: "general", label: t("info.buildManifest"), note: t("info.buildManifestNote"), value };
  }
}

/** What a project costs now and how long it takes: its first two rows. */
function costRows(
  scenario: Scenario,
  view: Pick<GameState, "manifest">,
  factionId: FactionId,
  project: BuildProject
): readonly UnitStat[] {
  const cost = projectCost(scenario, project);
  const price = projectPrice(scenario, view, factionId, project);
  return cost === undefined || price === undefined
    ? []
    : [
        {
          kind: "money",
          label: t("info.buildCost"),
          note: t("info.buildCostNote"),
          value: amountText(scenario, price, ", ")
        },
        {
          kind: "fatigue",
          label: t("info.buildTime"),
          note: t("info.buildTimeNote"),
          value: t("info.turns", { count: cost.turns })
        }
      ];
}

/** The unit types a project lets the side recruit, as a row. */
function unlockRows(scenario: Scenario, project: SiteProject): readonly UnitStat[] {
  const types =
    project.kind === "improvement"
      ? []
      : unlockedTypes(
          scenario,
          project.kind === "building"
            ? { buildingId: project.buildingId, kind: "building" }
            : { developmentId: project.developmentId, kind: "development" }
        );
  return types.length === 0
    ? []
    : [{ kind: "arms", label: t("info.buildUnlocks"), note: t("info.buildUnlocksNote"), value: listNames(types) }];
}

/**
 * What a project is and does: what it costs and how long it takes, each effect with its numbers
 * (income, works, rail places, an airfield, recruiting it unlocks), and what it needs.
 */
export function projectStats(
  scenario: Scenario,
  view: Pick<GameState, "manifest">,
  factionId: FactionId,
  project: SiteProject
): readonly UnitStat[] {
  const rows = costRows(scenario, view, factionId, project);
  switch (project.kind) {
    case "building": {
      const building = requireBuilding(scenario, project.buildingId);
      const where = [
        ...(building.capitalOnly ? [t("info.buildWhereCapital")] : []),
        ...(building.cityOnly ? [t("info.buildWhereCity")] : [])
      ];
      return [
        ...rows,
        ...building.effects.map((effect) => buildingEffectRow(scenario, effect)),
        ...unlockRows(scenario, project),
        ...(building.upgradeOf === undefined
          ? []
          : [
              {
                kind: "works" as const,
                label: t("info.buildNeeds"),
                note: t("info.buildNeedsNote"),
                value: requireBuilding(scenario, building.upgradeOf).name
              }
            ]),
        ...(where.length === 0
          ? []
          : [
              {
                kind: "works" as const,
                label: t("info.buildWhere"),
                note: t("info.buildWhereNote"),
                value: listNames(where)
              }
            ])
      ];
    }
    case "development": {
      const track = requireDevelopment(scenario, project.developmentId);
      const resource = requireResource(scenario, track.resource).name;
      return [
        ...rows,
        {
          kind: "money",
          label: t("info.buildYield"),
          note: t("info.buildYieldNote"),
          value: t("common.effect.yields", {
            amount: signedResourceAmount(scenario, track.resource, track.yieldPerLevel),
            resource
          })
        },
        {
          kind: "works",
          label: t("info.buildLevels"),
          note: t("info.buildLevelsNote"),
          value: t("info.levels", { count: track.maxLevel })
        },
        ...track.effects.map((effect): UnitStat => ({
          kind: "men",
          label: t("info.buildRecruitOrders"),
          note: t("info.buildRecruitOrdersNote"),
          value: developmentEffectText(effect)
        })),
        ...unlockRows(scenario, project),
        ...(track.cityOnly
          ? [
              {
                kind: "works" as const,
                label: t("info.buildWhere"),
                note: t("info.buildWhereNote"),
                value: t("info.buildWhereCity")
              }
            ]
          : [])
      ];
    }
    case "improvement": {
      const levels = scenario.improvements?.[project.improvement].maxLevel;
      const rail = scenario.linkModifiers.rail?.unitsPerLevel;
      const effect: UnitStat =
        project.improvement === "rail"
          ? {
              kind: "moves",
              label: t("info.buildRailPlaces"),
              note: t("info.buildRailPlacesNote"),
              value: t("common.effect.railUnits", { count: rail ?? 0 })
            }
          : {
              kind: "amphibious",
              label: t("info.buildLandings"),
              note: t("info.buildLandingsNote"),
              value: t("info.buildLandingsValue", { count: scenario.movement?.landingsPerPortLevel ?? 1 })
            };
      return [
        ...rows,
        effect,
        ...(levels === undefined
          ? []
          : [
              {
                kind: "works" as const,
                label: t("info.buildLevels"),
                note: t("info.buildLevelsNote"),
                value: t("info.levels", { count: levels })
              }
            ])
      ];
    }
  }
}

/** The name an info pane is headed by. */
export function projectTitle(scenario: Scenario, project: BuildProject): string {
  return projectBaseName(scenario, project);
}

/** A unit type's rows at the price the side pays for it now (its Manifest discounts counted). */
export function recruitStats(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  unitTypeId: UnitTypeId
): readonly UnitStat[] {
  return unitTypeStats(scenario, unitTypeId, recruitPrice(scenario, view, factionId, unitTypeId));
}
