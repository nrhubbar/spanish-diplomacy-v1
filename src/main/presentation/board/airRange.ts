import { findTypeOfUnit } from "../../engine/units/lookup";
import { territoriesWithin } from "../../engine/air/pieces";
import { missionTerritory } from "../../engine/air/validation";
import type { AirMission, GameState, Scenario, TerritoryId, UnitState } from "../../engine/types";

/** What the map's air layer asks about aircraft. The aircraft's card words are in `forecast.ts`. */

/** The territory a mission is flown over. */
export function missionOver(scenario: Scenario, mission: AirMission): TerritoryId | undefined {
  return missionTerritory(scenario, mission);
}

/** The territories an aircraft reaches from its base; undefined for a unit that doesn't fly. */
export function flightRange(
  scenario: Scenario,
  state: Pick<GameState, "raised">,
  unit: UnitState
): readonly TerritoryId[] | undefined {
  const range = findTypeOfUnit(scenario, state.raised, unit.id)?.air?.range;
  return range === undefined ? undefined : [...territoriesWithin(scenario, unit.territoryId, range).keys()];
}
