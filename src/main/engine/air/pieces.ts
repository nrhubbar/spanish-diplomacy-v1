import { holdsWhole } from "../partition/holders";
import { neighborsOf, requireBuilding, subTerritoriesOf } from "../lookup";
import { isGroundUnit } from "../units/lookup";
import type { FactionId, GameState, Scenario, SubTerritoryId, TerritoryId, UnitId } from "../types";

/** The territories an aircraft based at `from` reaches, with their distance in territories (land and sea). */
export function territoriesWithin(
  scenario: Scenario,
  from: TerritoryId,
  range: number
): ReadonlyMap<TerritoryId, number> {
  const distance = new Map<TerritoryId, number>([[from, 0]]);
  let frontier: TerritoryId[] = [from];
  for (let step = 1; step <= range && frontier.length > 0; step += 1) {
    const next: TerritoryId[] = [];
    for (const id of frontier) {
      for (const neighbor of neighborsOf(scenario, id)) {
        if (distance.has(neighbor.territoryId)) continue;
        distance.set(neighbor.territoryId, step);
        next.push(neighbor.territoryId);
      }
    }
    frontier = next;
  }
  return distance;
}

/** Whether any building in the sub-territory has one of the given effect kinds. */
function hasBuildingEffect(
  scenario: Scenario,
  state: Pick<GameState, "subTerritories">,
  subTerritoryId: SubTerritoryId,
  kinds: readonly string[]
): boolean {
  const buildings = state.subTerritories[subTerritoryId]?.buildings ?? [];
  return buildings.some((id) => requireBuilding(scenario, id).effects.some((effect) => kinds.includes(effect.kind)));
}

/** A territory is an airbase for a faction when the faction holds a sub-territory there with an airfield (or a paved one), and no other faction controls the territory whole. */
export function isAirbaseFor(
  scenario: Scenario,
  state: Pick<GameState, "control" | "subTerritories">,
  territoryId: TerritoryId,
  factionId: FactionId
): boolean {
  if (heldWholeByAnother(scenario, state, territoryId, factionId)) return false;
  return subTerritoriesOf(scenario, territoryId).some(
    (sub) =>
      state.subTerritories[sub.id]?.holder === factionId &&
      hasBuildingEffect(scenario, state, sub.id, ["airbase", "all-weather-airbase"])
  );
}

/** Aircraft based here fly in every weather (a paved airfield the faction holds). */
export function isAllWeatherAirbaseFor(
  scenario: Scenario,
  state: Pick<GameState, "subTerritories">,
  territoryId: TerritoryId,
  factionId: FactionId
): boolean {
  return subTerritoriesOf(scenario, territoryId).some(
    (sub) =>
      state.subTerritories[sub.id]?.holder === factionId &&
      hasBuildingEffect(scenario, state, sub.id, ["all-weather-airbase"])
  );
}

/** The state with only its ground units, as the ground rules and their estimates see the board. */
export function groundView<State extends Pick<GameState, "raised" | "units">>(scenario: Scenario, state: State): State {
  const units = Object.fromEntries(
    Object.entries(state.units).filter(([id]) => isGroundUnit(scenario, state.raised, id as UnitId))
  );
  return Object.keys(units).length === Object.keys(state.units).length ? state : { ...state, units };
}

/** Another faction holds the whole territory (`holdsWhole`, from the partition's holders). */
export function heldWholeByAnother(
  scenario: Scenario,
  state: Pick<GameState, "control" | "subTerritories">,
  territoryId: TerritoryId,
  factionId: FactionId
): boolean {
  return scenario.factions.some(
    (faction) => faction.id !== factionId && holdsWhole(scenario, state, territoryId, faction.id)
  );
}
