import { dieFaces } from "../dice";
import { requireTerritory, requireUnitType } from "../lookup";
import { requireUnitDefinition } from "../units/lookup";
import type {
  CombatRole,
  GameState,
  Scenario,
  TerritoryId,
  UnitId,
  UnitState,
  WeatherId,
  WeatherState
} from "../types";

/**
 * The battle rules' lookups. Rule logic for the d20 lives in this folder;
 * the numbers come from the scenario's `d20` block.
 */

/** The die's faces, 1 up, and the highest table score. */
export const d20Faces: readonly number[] = Array.from({ length: dieFaces }, (_, index) => index + 1);
export const lastScore = dieFaces;

/**
 * On the d20: type value x strength / full strength, x the demoralization factor when
 * demoralized, rounded once. A type with value 0 (trucks, generals) counts 0; any other
 * unit counts at least 1.
 */
export function fightingValue(
  scenario: Scenario,
  raised: GameState["raised"],
  unit: UnitState,
  role: CombatRole
): number {
  const definition = requireUnitDefinition(scenario, raised, unit.id);
  const type = requireUnitType(scenario, definition.type);
  const base = role === "attack" ? type.attack : type.defence;
  if (base <= 0) return 0;
  const morale = unit.morale.demoralized ? scenario.combat.demoralizationFactor : 1;
  return Math.max(1, Math.round(((base * unit.strength) / definition.fullStrength) * morale));
}

/** The weather in a territory's zone this turn, if the scenario has weather. */
export function weatherIn(
  scenario: Scenario,
  weather: WeatherState | undefined,
  territoryId: TerritoryId | undefined
): WeatherId | undefined {
  if (weather === undefined || territoryId === undefined) return undefined;
  const zone = requireTerritory(scenario, territoryId).weatherZoneId;
  return zone === undefined ? undefined : weather.outcomes[zone];
}

/** Scenario order for units, tolerant of raised units, which come after, by id. */
export function unitRank(scenario: Scenario): (id: UnitId) => number {
  const order = new Map(scenario.units.map((unit, index) => [unit.id, index]));
  return (id) => order.get(id) ?? scenario.units.length;
}
