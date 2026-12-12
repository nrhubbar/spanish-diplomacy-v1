import { type ModuleRegistry, selectModules } from "../../engine/modules";
import type {
  AiProfile,
  AiRules,
  ChatIntent,
  CityDefinition,
  CityId,
  ConnectionDefinition,
  FactionDefinition,
  FlagDefinition,
  FlagLayer,
  FactionId,
  GeneralId,
  ManifestRules,
  VictoryRules,
  VoicesRules,
  Neighbor,
  Scenario,
  ScenarioTheme,
  ScenarioId,
  SeaZoneDefinition,
  SourceId,
  SubTerritoryId,
  TerritoryDefinition,
  TerritoryId,
  UnitDefinition,
  UnitId,
  UnitTypeId,
  WeatherZoneId
} from "../../engine/types";
import type { ScenarioDocument } from "../schema/scenarioSchema";
import { stampIds } from "./branded";
import { citations } from "./convert";
import { indexSystems, indexUnitTypes } from "./indexModular";
import { seatProfile } from "./personas";

/** Indexes a validated package. */
export function indexScenario(document: ScenarioDocument, modules: ModuleRegistry): Scenario {
  const parts = indexSystems(document);
  const factions = document.factions.map((faction): FactionDefinition => ({
    abbreviation: faction.abbreviation,
    briefing: {
      ...(faction.briefing.firstTurnHint === undefined ? {} : { firstTurnHint: faction.briefing.firstTurnHint }),
      objective: faction.briefing.objective
    },
    color: faction.color,
    defaultActor: faction.defaultActor,
    ...(faction.flag === undefined ? {} : { flag: flagOf(faction.flag) }),
    id: faction.id as FactionId,
    motivation: faction.motivation,
    name: faction.name,
    objectiveTerritoryIds: faction.objectiveTerritoryIds as TerritoryId[],
    ...(faction.seatTerritoryId === undefined ? {} : { seatTerritoryId: faction.seatTerritoryId as TerritoryId }),
    ...(faction.startingStock === undefined ? {} : { startingStock: faction.startingStock })
  }));
  const territories = document.territories.map((territory): TerritoryDefinition => ({
    countsForVictory: territory.countsForVictory,
    id: territory.id as TerritoryId,
    initialControl:
      territory.initialControl.kind === "controlled"
        ? { factionId: territory.initialControl.factionId as FactionId, kind: "controlled" }
        : { factionIds: territory.initialControl.factionIds as FactionId[], kind: "contested" },
    name: territory.name,
    ...(territory.initialControl.kind === "contested"
      ? { startAttackerFactionId: territory.initialControl.attackerFactionId as FactionId }
      : {}),
    ...(territory.isolated === undefined ? {} : { isolatedReason: territory.isolated.reason }),
    ...(territory.capitalSubTerritoryId === undefined
      ? {}
      : { capitalSubTerritoryId: territory.capitalSubTerritoryId as SubTerritoryId }),
    ...(territory.weatherZone === undefined ? {} : { weatherZoneId: territory.weatherZone as WeatherZoneId })
  }));
  const cities = document.cities.map((city): CityDefinition => ({
    countsForVictory: city.countsForVictory,
    id: city.id as CityId,
    name: city.name,
    territoryId: city.territoryId as TerritoryId,
    ...(city.initialController === undefined ? {} : { initialController: city.initialController as FactionId }),
    ...(city.subTerritoryId === undefined ? {} : { subTerritoryId: city.subTerritoryId as SubTerritoryId })
  }));
  const units = document.units.map((unit): UnitDefinition => ({
    factionId: unit.factionId as FactionId,
    formationKind: unit.formationKind,
    fullStrength: unit.fullStrength,
    id: unit.id as UnitId,
    name: unit.name,
    sources: citations(unit.sources),
    strength: unit.strength,
    territoryId: unit.territoryId as TerritoryId,
    type: unit.type as UnitTypeId,
    ...(unit.cityId === undefined ? {} : { cityId: unit.cityId as CityId }),
    ...(unit.historicalNote === undefined ? {} : { historicalNote: unit.historicalNote }),
    ...(unit.designation === undefined ? {} : { designation: unit.designation }),
    ...(unit.generalId === undefined ? {} : { generalId: unit.generalId as GeneralId })
  }));
  const unitTypes = indexUnitTypes(document);
  const seaZones = document.seaZones.map((zone): SeaZoneDefinition => ({
    id: zone.id as TerritoryId,
    name: zone.name,
    ...(zone.weatherZone === undefined ? {} : { weatherZoneId: zone.weatherZone as WeatherZoneId })
  }));
  const connections = document.connections.map((connection): ConnectionDefinition => {
    const { entry } = connection;
    return {
      between: connection.between as [TerritoryId, TerritoryId],
      ...(connection.coast === undefined ? {} : { coast: connection.coast as SubTerritoryId }),
      kind: connection.kind,
      ...(connection.label === undefined ? {} : { label: connection.label }),
      ...(entry === undefined ? {} : { entry: entry as [SubTerritoryId, SubTerritoryId] })
    };
  });

  const neighbors = new Map<TerritoryId, Neighbor[]>([...territories, ...seaZones].map((place) => [place.id, []]));
  for (const connection of connections) {
    const [a, b] = connection.between;
    neighbors.get(a)?.push({ kind: connection.kind, territoryId: b });
    neighbors.get(b)?.push({ kind: connection.kind, territoryId: a });
  }
  const citiesByTerritory = new Map<TerritoryId, CityDefinition[]>();
  for (const city of cities)
    citiesByTerritory.set(city.territoryId, [...(citiesByTerritory.get(city.territoryId) ?? []), city]);

  return {
    ...parts.scenario,
    ai: aiRules(document.ai),
    cities,
    combat: document.combat,
    connections,
    factions,
    id: document.id as ScenarioId,
    index: {
      ...parts.index,
      cities: new Map(cities.map((city) => [city.id, city])),
      citiesByTerritory,
      factions: new Map(factions.map((faction) => [faction.id, faction])),
      neighbors,
      seaZones: new Map(seaZones.map((zone) => [zone.id, zone])),
      territories: new Map(territories.map((territory) => [territory.id, territory])),
      unitTypes: new Map(unitTypes.map((type) => [type.id, type])),
      units: new Map(units.map((unit) => [unit.id, unit]))
    },
    ...(document.listed === undefined ? {} : { listed: document.listed }),
    ...(document.experimental === true ? { experimental: true } : {}),
    name: document.name,
    ...(document.pricing === undefined ? {} : { pricing: pricingOf(document.pricing) }),
    ...(document.manifest === undefined ? {} : { manifest: stampIds<ManifestRules>(document.manifest) }),
    modules: selectModules(modules, document.rules),
    rules: document.rules,
    ruleset: document.ruleset,
    seaZones,
    snapshotLabel: document.snapshotLabel,
    sources: document.sources.map((source) => ({
      id: source.id as SourceId,
      title: source.title,
      ...(source.url === undefined ? {} : { url: source.url })
    })),
    territories,
    ...(document.theme === undefined ? {} : { theme: themeOf(document.theme) }),
    unitTypes,
    ...(document.voices === undefined ? {} : { voices: voicesRules(document.voices) }),
    units,
    victory: victoryRules(document.victory)
  };
}

/** The voices block as the engine reads it: the keyword table keyed by the chat engine's intents, every one of which the checks required. */
function voicesRules(voices: NonNullable<ScenarioDocument["voices"]>): VoicesRules {
  const { keywords } = voices.understand;
  const byIntent = (intent: ChatIntent): VoicesRules["understand"]["keywords"][ChatIntent] =>
    keywords[intent] ?? { strong: [], weak: [] };
  return stampIds<VoicesRules>({
    ...voices,
    understand: {
      ...voices.understand,
      keywords: {
        attack: byIntent("attack"),
        fear: byIntent("fear"),
        friend: byIntent("friend"),
        join: byIntent("join"),
        keep: byIntent("keep"),
        pact: byIntent("pact"),
        take: byIntent("take"),
        want: byIntent("want"),
        why: byIntent("why")
      }
    }
  });
}

/** The victory block as the engine reads it: optional parts left out when the data has none. */
function victoryRules({ endTurn, goals, ...shares }: ScenarioDocument["victory"]): VictoryRules {
  return {
    ...shares,
    ...(endTurn === undefined ? {} : { endTurn }),
    ...(goals === undefined ? {} : { goals: stampIds<NonNullable<VictoryRules["goals"]>>(goals) })
  };
}

/** The profiles as the engine reads them, each seat's persona merged in; a profile without a Build budget leaves the key out. */
function aiRules(ai: ScenarioDocument["ai"]): AiRules {
  const profiles = Object.fromEntries(
    Object.keys(ai.profiles).map((id) => {
      const { builds, ...weights } = seatProfile(ai, id) as AiProfile;
      return [id, builds === undefined ? weights : { ...weights, builds }];
    })
  );
  const diplomacy = ai.diplomacy as AiRules["diplomacy"];
  return {
    profiles,
    ...(diplomacy === undefined ? {} : { diplomacy }),
    ...(Object.keys(ai.seats ?? {}).length === 0 ? {} : { seats: ai.seats as Readonly<Record<FactionId, string>> })
  };
}

/** The parsed flag without its note, optional fields the data left out dropped. */
function flagOf(flag: NonNullable<ScenarioDocument["factions"][number]["flag"]>): FlagDefinition {
  const layers = flag.layers.map(
    (layer) => Object.fromEntries(Object.entries(layer).filter(([, value]) => value !== undefined)) as FlagLayer
  );
  return flag.ratio === undefined ? { layers } : { layers, ratio: flag.ratio };
}

/** The scenario's look: its colours, and the attack lines' bands where it has them. */
function themeOf(theme: NonNullable<ScenarioDocument["theme"]>): ScenarioTheme {
  return { ...(theme.forecastBands === undefined ? {} : { forecastBands: theme.forecastBands }), ui: theme.ui };
}

/** The price constants a document names, without the keys it left out. */
function pricingOf(block: NonNullable<ScenarioDocument["pricing"]>): NonNullable<Scenario["pricing"]> {
  return Object.fromEntries(Object.entries(block).filter(([, value]) => value !== undefined));
}
