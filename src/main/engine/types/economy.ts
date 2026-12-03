import type {
  BuildingId,
  CityId,
  DevelopmentId,
  FactionId,
  ResourceId,
  SubTerritoryId,
  TerritoryId
} from "../ids";
import type { BuildingEffect, DevelopmentEffect } from "./effects";
import type { BuildingIcon, TerrainKind } from "./rules";
import type { SourceCitation } from "./scenario";

/** $1: an amount of each resource, keyed by resource id. Missing ids are zero. */
export type Resources = Readonly<Record<ResourceId, number>>;

/**
 * EB-12: how a resource's amounts read. One point stands for `unit` of the real thing (Spain: one
 * Manpower is about 1,000 men); amounts show as points followed by `suffix` ("18k"), and in full
 * (points times `unit`, "18,000") where there is room.
 */
export interface ResourceDisplay {
  readonly suffix: string;
  readonly unit: number;
}

export interface ResourceDefinition {
  /** EB-12: absent means plain numbers ("42"). */
  readonly display?: ResourceDisplay;
  readonly id: ResourceId;
  readonly name: string;
}

/** $3: one development track (Farms, Mines, Factory), levels 0 to `maxLevel`. */
export interface DevelopmentDefinition {
  /** The Factory may be developed only in a sub-territory with a city. */
  readonly cityOnly: boolean;
  /** What each level does beyond its yield. */
  readonly effects: readonly DevelopmentEffect[];
  /** Its picture in the Build list; the plain development picture when left out. */
  readonly icon?: BuildingIcon;
  readonly id: DevelopmentId;
  readonly maxLevel: number;
  readonly name: string;
  /** The resource each level yields per turn. */
  readonly resource: ResourceId;
  /** Price and build time of one level, queued like a building ($5). */
  readonly upgrade: BuildCost;
  readonly yieldPerLevel: number;
}

export interface BuildCost {
  readonly cost: Resources;
  readonly turns: number;
}

/** $4: a building a sub-territory may hold. Buildings are captured intact ($5). */
export interface BuildingDefinition extends BuildCost {
  /** Only a territory's capital sub-territory may build it. */
  readonly capitalOnly: boolean;
  /** Only a sub-territory with a city may build it. */
  readonly cityOnly: boolean;
  readonly effects: readonly BuildingEffect[];
  /** Its picture in the Build list; the plain building picture when left out. */
  readonly icon?: BuildingIcon;
  readonly id: BuildingId;
  readonly name: string;
  /** An upgrade (the paved airfield) needs this building first. */
  readonly upgradeOf?: BuildingId;
}

/**
 * R3: what recruiting a type needs: a building in the territory's capital, or level 1 of a
 * development track anywhere in the territory the recruiter holds.
 */
export type RecruitRequirement =
  | { readonly buildingId: BuildingId; readonly kind: "building" }
  | { readonly developmentId: DevelopmentId; readonly kind: "development" };

/** $4: the levelled improvements every sub-territory has. Rail 0-3, port 0-2. */
export interface ImprovementRules {
  readonly port: BuildCost & { readonly maxLevel: number };
  readonly rail: BuildCost & { readonly maxLevel: number };
  /** $8: levels lost by rail in attacker-held sub-territories when a territory becomes contested. */
  readonly railDamageOnContest: number;
}

/** Where a sub-territory's numbers come from (every number has a source or a design note). */
export interface DataBasis {
  readonly note?: string;
  readonly sources: readonly SourceCitation[];
}

/** W2: a province, or a scenario override. Units never stand in one. */
/** D4: what a sub-territory may build: a building id, a development track id, or an improvement. */
export type BuildableId = BuildingId | DevelopmentId | "port" | "rail";

export interface SubTerritoryDefinition {
  readonly basis: DataBasis;
  /** D4: everything it may build, listed in data; there are no rule defaults. */
  readonly buildable: readonly BuildableId[];
  readonly buildings: readonly BuildingId[];
  readonly cityIds: readonly CityId[];
  readonly development: Readonly<Record<DevelopmentId, number>>;
  readonly id: SubTerritoryId;
  readonly name: string;
  readonly port: number;
  /**
   * The starting station level, read from the sub-territory's links (D3, declog D6): 2 when any
   * of them has main rail, 1 when any has single rail, else 0. Rail range and connectivity are
   * the links' (R5); the station level sets its rail capacity and takes damage (`engine/network/links.ts`).
   */
  readonly rail: number;
  /** P1: the holder on the scenario's start date, whatever the territory's controller. */
  readonly startHolder: FactionId;
  readonly terrain: TerrainKind;
  readonly territoryId: TerritoryId;
}

/** R2, R5, D7: the numbers of the Recruit and Replenish orders. */
export interface RecruitmentRules {
  /** Recruit orders a territory may take per turn, before a Factory's bonus. */
  readonly maxPerTerritory: number;
  /** Replenish price per value point, as a share of the Recruit price per point. */
  readonly replenishCostShare: number;
  /** Most men a Replenish order restores per turn, as a share of establishment. */
  readonly replenishShare: number;
}

/** D1: what happens when upkeep cannot be paid. */
export interface UpkeepRules {
  /** Most men a unit loses in a turn, as a share of full strength. */
  readonly maxLossShare: number;
  /** No unit falls below this share of full strength. */
  readonly minStrengthShare: number;
}

/** M1-M5, D7: the numbers of the movement module. */
export interface MovementRules {
  /** M5: armies a friendly port lands per turn, per port level. */
  readonly landingsPerPortLevel: number;
  /** The players' word for each move mode (`engine/network/reach.ts` names them); a mode left out keeps the game's own word. */
  readonly modeNames?: Readonly<Partial<Record<"march" | "motor" | "rail" | "sea", string | undefined>>> | undefined;
}
