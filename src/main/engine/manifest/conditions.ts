import { unitKindIn } from "../air/pieces";
import { haveFought } from "../fought";
import { holdsBuildingIn } from "../movement/requirements";
import { neighborsOf } from "../lookup";
import type { BuildingId, FactionId, GameState, ManifestCondition, ManifestLeaf, Scenario, TerritoryId, UnitTypeId } from "../types";
import { entryOf, itemOf } from "./items";

/**
 * Manifesting's conditions, judged against a state: the start of the turn for an order, the turn's
 * own draft for a bypass. Each is a fact about the faction and the map, never about chance.
 */

/** Whether the faction controls the territory. */
export function controls(state: Pick<GameState, "control">, factionId: FactionId, territoryId: TerritoryId): boolean {
  const control = state.control[territoryId];
  return control?.kind === "controlled" && control.factionId === factionId;
}

/**
 * Whether the faction holds the territory for Manifest purposes: it holds the capital part, or,
 * where the territory has no parts, controls it. A side that only contests someone else's ground
 * (holds parts but not the capital) does not; a rising that holds its own capital in contested
 * ground does.
 */
export function holdsPlace(scenario: Scenario, state: Pick<GameState, "control" | "subTerritories">, factionId: FactionId, territoryId: TerritoryId): boolean {
  const capital = scenario.index.territories.get(territoryId)?.capitalSubTerritoryId;
  return capital === undefined ? controls(state, factionId, territoryId) : state.subTerritories[capital]?.holder === factionId;
}

/** Whether a sub-territory the faction holds, in the territory (anywhere when absent), has an airbase. */
function holdsAirfield(scenario: Scenario, state: Pick<GameState, "subTerritories">, factionId: FactionId, territoryId: TerritoryId | undefined): boolean {
  const airfields = scenario.buildings.filter((building) => building.effects.some((effect) => effect.kind === "airbase" || effect.kind === "all-weather-airbase"));
  const places = territoryId === undefined ? scenario.territories.map((territory) => territory.id) : [territoryId];
  return places.some((place) => airfields.some((building) => holdsBuildingIn(scenario, state, factionId, place, building.id)));
}

/** Whether the faction holds a sub-territory with the building (or an upgrade of it), in the territory when given. */
function hasBuilding(scenario: Scenario, state: Pick<GameState, "subTerritories">, factionId: FactionId, buildingId: BuildingId, territoryId: TerritoryId | undefined): boolean {
  const places = territoryId === undefined ? scenario.territories.map((territory) => territory.id) : [territoryId];
  return places.some((place) => holdsBuildingIn(scenario, state, factionId, place, buildingId));
}

/** The unit types the faction's finished items unlock. */
export function unlockedTypes(scenario: Scenario, state: Pick<GameState, "manifest">, factionId: FactionId): ReadonlySet<UnitTypeId> {
  const types = new Set<UnitTypeId>();
  for (const itemId of Object.keys(entryOf(state, factionId).done)) {
    for (const effect of itemOf(scenario, itemId as never)?.effects ?? []) if (effect.kind === "unlocks-recruit") types.add(effect.unitTypeId);
  }
  return types;
}

/**
 * A side is hostile to the faction when they have fought each other this game, or when it holds
 * ground that was the faction's at the start. Neutral sides are not.
 */
export function isHostile(scenario: Scenario, state: Pick<GameState, "control" | "fought" | "subTerritories">, factionId: FactionId, other: FactionId): boolean {
  if (other === factionId) return false;
  if (haveFought(state, factionId, other)) return true;
  const partitioned = scenario.subTerritories.length > 0;
  return partitioned
    ? scenario.subTerritories.some((sub) => sub.startHolder === factionId && state.subTerritories[sub.id]?.holder === other)
    : scenario.territories.some((territory) => territory.initialControl.kind === "controlled" && territory.initialControl.factionId === factionId && controlledBy(state, territory.id, other));
}

function controlledBy(state: Pick<GameState, "control">, territoryId: TerritoryId, factionId: FactionId): boolean {
  const control = state.control[territoryId];
  return control?.kind === "controlled" && control.factionId === factionId;
}

/**
 * A ground army of a hostile side stands in the faction's seat territory, or next to it by a land
 * link. Neighbours across the sea and sides it has no quarrel with do not count: setback items are
 * for real trouble.
 */
function enemyNextToSeat(scenario: Scenario, state: Pick<GameState, "control" | "fought" | "raised" | "subTerritories" | "units">, factionId: FactionId): boolean {
  const seat = scenario.index.factions.get(factionId)?.seatTerritoryId;
  if (seat === undefined) return false;
  const near = new Set<TerritoryId>([seat, ...neighborsOf(scenario, seat).filter((neighbor) => neighbor.kind === "land").map((neighbor) => neighbor.territoryId)]);
  return Object.values(state.units).some((unit) => near.has(unit.territoryId) && isHostile(scenario, state, factionId, unit.factionId) && unitKindIn(scenario, state.raised, unit.id) === "ground");
}

/** Whether the item is closed to the faction: one of the items that exclude it is finished. */
export function closedBy(scenario: Scenario, state: Pick<GameState, "manifest">, factionId: FactionId, itemId: string): readonly string[] {
  const item = itemOf(scenario, itemId as never);
  const done = entryOf(state, factionId).done;
  return (item?.excludedBy ?? []).filter((excluder) => done[excluder] !== undefined);
}

/** One leaf condition against a state. */
export function leafMet(scenario: Scenario, state: GameState, factionId: FactionId, leaf: ManifestLeaf): boolean {
  switch (leaf.kind) {
    case "item-done":
      return entryOf(state, factionId).done[leaf.itemId] !== undefined;
    case "item-excluded":
      return closedBy(scenario, state, factionId, leaf.itemId).length > 0;
    case "unlocked":
      return unlockedTypes(scenario, state, factionId).has(leaf.unitTypeId);
    case "holds-territory":
      return holdsPlace(scenario, state, factionId, leaf.territoryId);
    case "holds-city":
      return state.cityControl[leaf.cityId] === factionId;
    case "holds-airfield":
      return holdsAirfield(scenario, state, factionId, leaf.territoryId);
    case "has-building":
      return hasBuilding(scenario, state, factionId, leaf.buildingId, leaf.territoryId);
    case "turn-at-least":
      return state.turnNumber >= leaf.turn;
    case "turn-at-most":
      return state.turnNumber <= leaf.turn;
    case "enemy-next-to-seat":
      return enemyNextToSeat(scenario, state, factionId);
  }
}

/** One condition against a state. */
export function conditionMet(scenario: Scenario, state: GameState, factionId: FactionId, condition: ManifestCondition): boolean {
  return condition.kind === "any-of" ? condition.of.some((leaf) => leafMet(scenario, state, factionId, leaf)) : leafMet(scenario, state, factionId, condition);
}

/** The conditions of the list that do not hold, in order. */
export function unmet(scenario: Scenario, state: GameState, factionId: FactionId, conditions: readonly ManifestCondition[]): readonly ManifestCondition[] {
  return conditions.filter((condition) => !conditionMet(scenario, state, factionId, condition));
}
