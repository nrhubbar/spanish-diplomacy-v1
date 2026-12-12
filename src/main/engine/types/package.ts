import type { PriceConstants } from "../economy/pricing";
import type {
  BuildingId,
  CityId,
  DevelopmentId,
  FactionId,
  GeneralId,
  ScenarioId,
  SubTerritoryId,
  TerritoryId,
  UnitId,
  UnitTypeId
} from "../ids";
import type {
  BuildingDefinition,
  DevelopmentDefinition,
  ImprovementRules,
  MovementRules,
  RecruitmentRules,
  UpkeepRules,
  ResourceDefinition,
  SubTerritoryDefinition
} from "./economy";
import type { VoicesRules } from "./chat";
import type { DiplomacyRules } from "./diplomacy";
import type { ManifestRules } from "./manifest";
import type { LinkDefinition, LinkModifierRules, LinkProjectRules } from "./links";
import type { RuleModule } from "../modules";
import type { RulesetId, RulesSelection } from "./rules";
import type {
  CityDefinition,
  CombatRules,
  ConnectionDefinition,
  FactionDefinition,
  Neighbor,
  ScenarioTheme,
  SeaZoneDefinition,
  SourceDefinition,
  TerritoryDefinition,
  UnitDefinition,
  UnitTypeDefinition,
  VictoryRules
} from "./scenario";
import type {
  AiRules,
  AirRules,
  CalendarRules,
  D20Rules,
  GeneralDefinition,
  GeneralRules,
  GeneralTrait,
  WeatherRules
} from "./systems";

export interface ScenarioIndex {
  readonly buildings: ReadonlyMap<BuildingId, BuildingDefinition>;
  readonly cities: ReadonlyMap<CityId, CityDefinition>;
  readonly citiesByTerritory: ReadonlyMap<TerritoryId, readonly CityDefinition[]>;
  readonly development: ReadonlyMap<DevelopmentId, DevelopmentDefinition>;
  readonly factions: ReadonlyMap<FactionId, FactionDefinition>;
  /** Each faction's roster, in scenario order. Empty without generals. */
  readonly generalsByFaction: ReadonlyMap<FactionId, readonly GeneralDefinition[]>;
  readonly generals: ReadonlyMap<GeneralId, GeneralDefinition>;
  /** Every link by its sub-territories, keyed `a|b` with the ids sorted. Empty without sub-territories. */
  readonly links: ReadonlyMap<string, LinkDefinition>;
  /** Each territory's and each sea zone's neighbours, by connection kind. */
  readonly neighbors: ReadonlyMap<TerritoryId, readonly Neighbor[]>;
  /** The sea zones by id. Empty without them. */
  readonly seaZones: ReadonlyMap<TerritoryId, SeaZoneDefinition>;
  /** Sub-territories bordering each sub-territory, inside and across territory borders. */
  readonly subTerritoryNeighbors: ReadonlyMap<SubTerritoryId, readonly SubTerritoryId[]>;
  readonly subTerritories: ReadonlyMap<SubTerritoryId, SubTerritoryDefinition>;
  /** Each territory's sub-territories in scenario order. Empty without sub-territories. */
  readonly subTerritoriesByTerritory: ReadonlyMap<TerritoryId, readonly SubTerritoryDefinition[]>;
  readonly territories: ReadonlyMap<TerritoryId, TerritoryDefinition>;
  readonly unitTypes: ReadonlyMap<UnitTypeId, UnitTypeDefinition>;
  readonly units: ReadonlyMap<UnitId, UnitDefinition>;
}

/**
 * A validated, indexed scenario. Produced only by the scenario loader. Collections of systems
 * the scenario does not use are empty, and their rule blocks are absent; the loader
 * guarantees each block is present when its module is selected.
 */
export interface Scenario {
  readonly ai: AiRules;
  /** Price table constants that override the defaults; the game length comes from `victory.endTurn`. */
  readonly pricing?: Partial<Omit<PriceConstants, "gameTurns" | "tradeRate" | "promiseBaseWeight">>;
  readonly air?: AirRules;
  readonly buildings: readonly BuildingDefinition[];
  readonly calendar?: CalendarRules;
  readonly cities: readonly CityDefinition[];
  readonly combat: CombatRules;
  readonly connections: readonly ConnectionDefinition[];
  readonly d20: D20Rules;
  readonly development: readonly DevelopmentDefinition[];
  /** What treaties may hold and how big they may be. Absent: the scenario has no diplomacy. */
  readonly diplomacy?: DiplomacyRules;
  readonly factions: readonly FactionDefinition[];
  /** How generals come back; absent, the next turn. */
  readonly generalRules?: GeneralRules;
  readonly generalTraits: readonly GeneralTrait[];
  readonly generals: readonly GeneralDefinition[];
  readonly id: ScenarioId;
  /** False: left out of the setup and online pickers and not served online (a tutorial package). Absent means listed. */
  readonly listed?: boolean;
  /** True: still being built, and the pickers say so. Absent means finished. */
  readonly experimental?: boolean;
  readonly improvements?: ImprovementRules;
  readonly index: ScenarioIndex;
  /** One link per sub-territory border, in scenario order. Empty without sub-territories. */
  readonly links: readonly LinkDefinition[];
  readonly linkModifiers: LinkModifierRules;
  /** Link works' prices; absent when the scenario offers none. */
  readonly linkProjects?: LinkProjectRules;
  /** The modules `rules` selects, resolved by the loader, in `ruleAreas` order. */
  /** Absent: the scenario has no Manifesting, and plays exactly as before. */
  readonly manifest?: ManifestRules;
  readonly modules: readonly RuleModule[];
  readonly movement?: MovementRules;
  readonly name: string;
  readonly recruitment?: RecruitmentRules;
  readonly upkeep?: UpkeepRules;
  /** Talk: who speaks with which voice, and the limits of chat. Absent: the scenario has no chat. */
  readonly voices?: VoicesRules;
  readonly resources: readonly ResourceDefinition[];
  readonly rules: RulesSelection;
  readonly ruleset: RulesetId;
  /** Sea zones, in scenario order. Empty in a scenario without them (its sea connections join territories directly). */
  readonly seaZones: readonly SeaZoneDefinition[];
  readonly snapshotLabel: string;
  readonly sources: readonly SourceDefinition[];
  readonly subTerritories: readonly SubTerritoryDefinition[];
  readonly subTerritoryBorders: readonly (readonly [SubTerritoryId, SubTerritoryId])[];
  readonly territories: readonly TerritoryDefinition[];
  /** The scenario's own colours for the game screens; absent keeps the game's. Display only. */
  readonly theme?: ScenarioTheme;
  readonly unitTypes: readonly UnitTypeDefinition[];
  readonly units: readonly UnitDefinition[];
  readonly victory: VictoryRules;
  readonly weather?: WeatherRules;
}
