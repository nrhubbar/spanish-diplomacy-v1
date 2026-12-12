import { linkKey } from "../../engine/network/links";
import { linkWorks } from "../../engine/types";
import type {
  D20Rules,
  DiplomacyRules,
  MovementRules,
  BuildableId,
  BuildingDefinition,
  BuildingId,
  CityId,
  DevelopmentDefinition,
  DevelopmentId,
  FactionId,
  GeneralDefinition,
  GeneralId,
  GradeId,
  LinkDefinition,
  LinkModifierRules,
  LinkProjectRules,
  PassRules,
  RailRules,
  RecruitRequirement,
  ResourceId,
  RoadRules,
  Resources,
  Scenario,
  ScenarioIndex,
  SeasonId,
  SubTerritoryDefinition,
  SubTerritoryId,
  TerritoryId,
  TraitId,
  UnitTypeDefinition,
  UnitTypeId,
  WeatherId,
  WeatherRules,
  WeatherZoneId
} from "../../engine/types";
import type { ScenarioDocument } from "../schema/scenarioSchema";
import { citations, factionModifier } from "./convert";
import { indexStart } from "./indexStart";

type SystemFields =
  | "air"
  | "buildings"
  | "diplomacy"
  | "calendar"
  | "d20"
  | "development"
  | "generalRules"
  | "generalTraits"
  | "generals"
  | "improvements"
  | "links"
  | "linkModifiers"
  | "linkProjects"
  | "movement"
  | "recruitment"
  | "resources"
  | "subTerritories"
  | "subTerritoryBorders"
  | "upkeep"
  | "weather";
type SystemIndex =
  | "buildings"
  | "development"
  | "generals"
  | "generalsByFaction"
  | "links"
  | "subTerritories"
  | "subTerritoriesByTerritory"
  | "subTerritoryNeighbors";

export interface ModularParts {
  readonly index: Pick<ScenarioIndex, SystemIndex>;
  readonly scenario: Pick<Scenario, SystemFields>;
}

const resources = (record: Readonly<Record<string, number>>): Resources => record;

/** The rail level of a link, as today's per-sub-territory levels count it: single 1, main 2. */
function linkRail(link: LinkDefinition): number {
  const rail = link.modifiers.find((modifier) => modifier.kind === "rail");
  return rail === undefined ? 0 : rail.level === "main" ? 2 : 1;
}

export function indexSystems(document: ScenarioDocument): ModularParts {
  const links = document.links.map((link): LinkDefinition => ({
    a: link.a as SubTerritoryId,
    b: link.b as SubTerritoryId,
    basis: { sources: citations(link.sources), ...(link.note === undefined ? {} : { note: link.note }) },
    modifiers: link.modifiers
  }));
  // TODO(network-engine): the engine still reads a rail level per sub-territory; until rail moves
  // to the links, a sub-territory's level is the best of its links'.
  const railLevels = new Map<string, number>();
  for (const link of links) {
    for (const end of [link.a, link.b]) railLevels.set(end, Math.max(railLevels.get(end) ?? 0, linkRail(link)));
  }
  const subTerritories = document.subTerritories.map((sub): SubTerritoryDefinition => ({
    basis: { sources: citations(sub.sources), ...(sub.note === undefined ? {} : { note: sub.note }) },
    buildable: sub.buildable as BuildableId[],
    buildings: sub.buildings as BuildingId[],
    cityIds: document.cities.filter((city) => city.subTerritoryId === sub.id).map((city) => city.id as CityId),
    development: sub.development as Record<DevelopmentId, number>,
    id: sub.id as SubTerritoryId,
    name: sub.name,
    port: sub.port,
    rail: railLevels.get(sub.id) ?? 0,
    startHolder: sub.startHolder as FactionId,
    terrain: sub.terrain,
    territoryId: sub.territoryId as TerritoryId
  }));
  const borders = document.subTerritoryBorders.map(([a, b]) => [a as SubTerritoryId, b as SubTerritoryId] as const);
  const development = document.development.map(({ icon, ...track }): DevelopmentDefinition => ({
    ...track,
    ...(icon === undefined ? {} : { icon }),
    id: track.id as DevelopmentId,
    resource: track.resource as ResourceId,
    upgrade: { cost: resources(track.upgrade.cost), turns: track.upgrade.turns }
  }));
  const buildings = document.buildings.map((building): BuildingDefinition => ({
    capitalOnly: building.capitalOnly,
    cityOnly: building.cityOnly,
    cost: resources(building.cost),
    effects: building.effects.map((effect) =>
      effect.kind === "replenish-discount" ? { ...effect, resource: effect.resource as ResourceId } : effect
    ),
    ...(building.excludes.length === 0 ? {} : { excludes: building.excludes as BuildingId[] }),
    ...(building.icon === undefined ? {} : { icon: building.icon }),
    id: building.id as BuildingId,
    name: building.name,
    ...(building.needsPort ? { needsPort: true } : {}),
    turns: building.turns,
    ...(building.upgradeOf === undefined ? {} : { upgradeOf: building.upgradeOf as BuildingId })
  }));
  const generals = (document.generals?.roster ?? []).map((general): GeneralDefinition => ({
    factionId: general.factionId as FactionId,
    id: general.id as GeneralId,
    name: general.name,
    sources: citations(general.sources),
    traitId: general.trait as TraitId
  }));

  const neighbors = new Map<SubTerritoryId, SubTerritoryId[]>(subTerritories.map((sub) => [sub.id, []]));
  for (const [a, b] of borders) {
    neighbors.get(a)?.push(b);
    neighbors.get(b)?.push(a);
  }
  const group = <Item, Key>(items: readonly Item[], key: (item: Item) => Key): Map<Key, Item[]> => {
    const groups = new Map<Key, Item[]>();
    for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
    return groups;
  };

  return {
    index: {
      buildings: new Map(buildings.map((building) => [building.id, building])),
      development: new Map(development.map((track) => [track.id, track])),
      generals: new Map(generals.map((general) => [general.id, general])),
      generalsByFaction: group(generals, (general) => general.factionId),
      links: new Map(links.map((link) => [linkKey(link.a, link.b), link])),
      subTerritories: new Map(subTerritories.map((sub) => [sub.id, sub])),
      subTerritoriesByTerritory: group(subTerritories, (sub) => sub.territoryId),
      subTerritoryNeighbors: neighbors
    },
    scenario: {
      buildings,
      development,
      ...(document.generals === undefined
        ? {}
        : {
            generalRules: {
              deathRoll: document.generals.deathRoll,
              replacementTurns: document.generals.replacementTurns
            }
          }),
      generalTraits: (document.generals?.traits ?? []).map((trait) => ({ ...trait, id: trait.id as TraitId })),
      generals,
      links,
      linkModifiers: linkModifierRules(document),
      resources: document.resources.map((resource) => ({
        ...(resource.display === undefined ? {} : { display: resource.display }),
        id: resource.id as ResourceId,
        name: resource.name
      })),
      subTerritories,
      subTerritoryBorders: borders,
      ...ruleBlocks(document)
    }
  };
}

/** The scenario's link modifier entries, by kind. */
function linkModifierRules(document: ScenarioDocument): LinkModifierRules {
  const rules: { pass?: PassRules; rail?: RailRules; road?: RoadRules } = {};
  for (const { kind, ...entry } of document.linkModifiers) {
    if (kind === "pass") rules.pass = entry as PassRules;
    else if (kind === "rail") rules.rail = entry as RailRules;
    else rules.road = entry as RoadRules;
  }
  return rules;
}

function ruleBlocks(document: ScenarioDocument): Pick<Scenario, "d20"> & Partial<Pick<Scenario, SystemFields>> {
  const { air, calendar, d20, diplomacy, improvements, linkProjects, movement, recruitment, upkeep, weather } =
    document;
  return {
    ...(linkProjects === undefined
      ? {}
      : {
          linkProjects: Object.fromEntries(
            linkWorks.map((work) => [
              work,
              { cost: resources(linkProjects[work].cost), turns: linkProjects[work].turns }
            ])
          ) as LinkProjectRules
        }),
    ...(air === undefined ? {} : { air }),
    ...(calendar === undefined ? {} : { calendar }),
    ...(diplomacy === undefined ? {} : { diplomacy: indexDiplomacy(diplomacy) }),
    d20: {
      ...d20,
      modifiers: d20Modifiers(d20.modifiers),
      factionModifiers: d20.factionModifiers.map(factionModifier),
      grades: d20.grades.map((grade) => ({ ...grade, id: grade.id as GradeId })),
      table: d20.table as GradeId[][]
    },
    ...(improvements === undefined
      ? {}
      : {
          improvements: {
            port: { ...improvements.port, cost: resources(improvements.port.cost) },
            rail: { ...improvements.rail, cost: resources(improvements.rail.cost) },
            railDamageOnContest: improvements.railDamageOnContest
          }
        }),
    ...(movement === undefined ? {} : { movement: movementRules(movement) }),
    ...(recruitment === undefined ? {} : { recruitment }),
    ...(upkeep === undefined ? {} : { upkeep }),
    ...(weather === undefined ? {} : { weather: indexWeather(weather) })
  };
}

/** The d20 modifiers, the optional at-sea defence left out when the data has none. */
function d20Modifiers({ atSeaDefence, ...modifiers }: ScenarioDocument["d20"]["modifiers"]): D20Rules["modifiers"] {
  return { ...modifiers, ...(atSeaDefence === undefined ? {} : { atSeaDefence }) };
}

/** The movement block, optional parts left out when the data has none. */
function movementRules({
  armyAtSea,
  landingsPerPortLevel,
  modeNames
}: NonNullable<ScenarioDocument["movement"]>): MovementRules {
  return {
    landingsPerPortLevel,
    ...(armyAtSea === undefined ? {} : { armyAtSea }),
    ...(modeNames === undefined ? {} : { modeNames })
  };
}

function indexWeather(weather: NonNullable<ScenarioDocument["weather"]>): WeatherRules {
  return {
    outcomes: weather.outcomes.map((outcome) => ({
      attackRoll: outcome.attackRoll,
      effects: outcome.effects,
      id: outcome.id as WeatherId,
      name: outcome.name
    })),
    seasons: weather.seasons.map((season) => ({ ...season, id: season.id as SeasonId })),
    zones: weather.zones.map((zone) => ({
      coastal: zone.coastal,
      id: zone.id as WeatherZoneId,
      name: zone.name,
      tables: Object.fromEntries(
        Object.entries(zone.tables).map(([season, bands]) => [
          season,
          bands.map((band) => ({ outcome: band.outcome as WeatherId, upTo: band.upTo }))
        ])
      ) as WeatherRules["zones"][number]["tables"]
    }))
  };
}

export function indexUnitTypes(document: ScenarioDocument): UnitTypeDefinition[] {
  const tracks = new Set(document.development.map((track) => track.id));
  return document.unitTypes.map((type): UnitTypeDefinition => ({
    attack: type.attack,
    defence: type.defence,
    effects: type.effects.map((effect) =>
      effect.kind === "roll-bonus-per-points"
        ? { ...effect, exceptWeather: effect.exceptWeather as WeatherId[] }
        : effect
    ),
    id: type.id as UnitTypeId,
    foot: type.foot,
    kind: type.kind,
    ...(type.moveRequires === undefined
      ? {}
      : { moveRequires: { buildingIds: type.moveRequires.buildings.map((id) => id as BuildingId) } }),
    name: type.name,
    orders: type.orders,
    ...(type.seaMoves === undefined ? {} : { seaMoves: type.seaMoves }),
    ...(type.shoreSupport === undefined ? {} : { shoreSupport: type.shoreSupport }),
    symbol: type.symbol,
    upkeep: resources(type.upkeep),
    ...(type.air === undefined ? {} : { air: type.air }),
    ...(type.recruit === undefined
      ? {}
      : {
          recruit: {
            cost: resources(type.recruit.cost),
            establishment: type.recruit.establishment,
            requires: type.recruit.requires.map((id): RecruitRequirement =>
              tracks.has(id)
                ? { developmentId: id as DevelopmentId, kind: "development" }
                : { buildingId: id as BuildingId, kind: "building" }
            ),
            trainingTurns: type.recruit.trainingTurns,
            ...(type.recruit.factionIds === undefined ? {} : { factionIds: type.recruit.factionIds as FactionId[] })
          }
        })
  }));
}

function indexDiplomacy(diplomacy: NonNullable<ScenarioDocument["diplomacy"]>): DiplomacyRules {
  return {
    clauses: diplomacy.clauses,
    crisisTurns: diplomacy.crisisTurns,
    ...(diplomacy.consent === undefined
      ? {}
      : {
          consent: {
            cost: diplomacy.consent.cost,
            turns: diplomacy.consent.turns,
            ...(diplomacy.consent.turnsByFaction === undefined
              ? {}
              : { turnsByFaction: diplomacy.consent.turnsByFaction })
          }
        }),
    giftCap: diplomacy.giftCap,
    limits: diplomacy.limits,
    ...(diplomacy.start === undefined ? {} : { start: indexStart(diplomacy.start) }),
    trade: {
      link: diplomacy.trade.link,
      maxPerFaction: diplomacy.trade.maxPerFaction,
      percent: diplomacy.trade.percent,
      resourceId: diplomacy.trade.resourceId as ResourceId,
      ...(diplomacy.trade.commercial === undefined
        ? {}
        : {
            commercial: {
              buildingId: diplomacy.trade.commercial.buildingId as BuildingId,
              percent: diplomacy.trade.commercial.percent
            }
          })
    },
    trust: {
      ...diplomacy.trust,
      rivals: diplomacy.trust.rivals.map(([a, b]) => [a as FactionId, b as FactionId] as const),
      start: diplomacy.trust.start.map((entry) => ({
        from: entry.from as FactionId,
        to: entry.to as FactionId,
        value: entry.value
      }))
    }
  };
}
