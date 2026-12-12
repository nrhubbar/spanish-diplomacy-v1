import { linkBetween, passName } from "./network/links";
import type {
  AiProfile,
  BuildingDefinition,
  BuildingId,
  CityDefinition,
  DevelopmentDefinition,
  DevelopmentId,
  FactionDefinition,
  FactionId,
  GameState,
  GeneralDefinition,
  GeneralId,
  Neighbor,
  ResourceDefinition,
  ResourceId,
  Scenario,
  SubTerritoryDefinition,
  SubTerritoryId,
  TerritoryDefinition,
  TerritoryId,
  UnitId,
  UnitState,
  UnitTypeDefinition,
  UnitTypeId,
  WeatherZoneId
} from "./types";

/**
 * Lookups for ids the loader has already verified. A miss means engine state and scenario
 * disagree, which is a programming error rather than a user error, so these throw.
 */
export function requireFaction(scenario: Scenario, id: FactionId): FactionDefinition {
  return required(scenario.index.factions.get(id), "faction", id);
}

export function requireTerritory(scenario: Scenario, id: TerritoryId): TerritoryDefinition {
  return required(scenario.index.territories.get(id), "territory", id);
}

/** Whether a place is a sea zone rather than a territory. */
export function isSeaZone(scenario: Scenario, id: TerritoryId): boolean {
  return scenario.index.seaZones.has(id);
}

/** The weather zone of a territory or of a sea zone, when the scenario has weather. */
export function weatherZoneOf(scenario: Scenario, id: TerritoryId): WeatherZoneId | undefined {
  return (scenario.index.seaZones.get(id) ?? scenario.index.territories.get(id))?.weatherZoneId;
}

/** Every place a unit may stand: the territories in scenario order, then the sea zones. */
export function placeIds(scenario: Scenario): readonly TerritoryId[] {
  return [...scenario.territories.map((territory) => territory.id), ...scenario.seaZones.map((zone) => zone.id)];
}

/** A territory's or a sea zone's name. */
export function placeName(scenario: Scenario, id: TerritoryId): string {
  return scenario.index.seaZones.get(id)?.name ?? requireTerritory(scenario, id).name;
}

export function requireSubTerritory(scenario: Scenario, id: SubTerritoryId): SubTerritoryDefinition {
  return required(scenario.index.subTerritories.get(id), "sub-territory", id);
}

export function requireBuilding(scenario: Scenario, id: BuildingId): BuildingDefinition {
  return required(scenario.index.buildings.get(id), "building", id);
}

export function requireDevelopment(scenario: Scenario, id: DevelopmentId): DevelopmentDefinition {
  return required(scenario.index.development.get(id), "development", id);
}

export function requireResource(scenario: Scenario, id: ResourceId): ResourceDefinition {
  return required(
    scenario.resources.find((resource) => resource.id === id),
    "resource",
    id
  );
}

export function requireGeneral(scenario: Scenario, id: GeneralId): GeneralDefinition {
  return required(scenario.index.generals.get(id), "general", id);
}

/** The name of the pass the link between two sub-territories crosses. */
export function requirePassName(scenario: Scenario, a: SubTerritoryId, b: SubTerritoryId): string {
  const link = linkBetween(scenario, a, b);
  return required(link === undefined ? undefined : passName(link), "pass", `${a}|${b}`);
}

export function requireUnitType(scenario: Scenario, id: UnitTypeId): UnitTypeDefinition {
  return required(scenario.index.unitTypes.get(id), "unit type", id);
}

/** The computer player's weights for a faction; the loader gives every faction one. */
export function requireAiProfile(scenario: Scenario, id: FactionId): AiProfile {
  return required(scenario.ai.profiles[id], "AI profile", id);
}

export function requireUnitState(state: GameState, id: UnitId): UnitState {
  return required(state.units[id], "army", id);
}

export function neighborsOf(scenario: Scenario, id: TerritoryId): readonly Neighbor[] {
  return scenario.index.neighbors.get(id) ?? [];
}

export function isNeighbor(scenario: Scenario, from: TerritoryId, to: TerritoryId): boolean {
  return neighborsOf(scenario, from).some((neighbor) => neighbor.territoryId === to);
}

/** A territory's sub-territories in scenario order; none when the scenario does not divide it. */
export function subTerritoriesOf(scenario: Scenario, id: TerritoryId): readonly SubTerritoryDefinition[] {
  return scenario.index.subTerritoriesByTerritory.get(id) ?? [];
}

/**
 * The territory's capital sub-territory, where it recruits and boards trains; undefined without
 * sub-territories, or for an id that names no territory (a map label the scenario has no data for).
 */
export function capitalOf(scenario: Scenario, id: TerritoryId): SubTerritoryId | undefined {
  return scenario.index.territories.get(id)?.capitalSubTerritoryId;
}

export function citiesIn(scenario: Scenario, id: TerritoryId): readonly CityDefinition[] {
  return scenario.index.citiesByTerritory.get(id) ?? [];
}

function required<Value>(value: Value | undefined, kind: string, id: string): Value {
  if (value === undefined) {
    throw new Error(`Invariant violated: unknown ${kind} "${id}".`);
  }
  return value;
}
