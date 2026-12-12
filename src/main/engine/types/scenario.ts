import type {
  BuildingId,
  CityId,
  FactionId,
  GeneralId,
  SourceId,
  SubTerritoryId,
  TerritoryId,
  UnitId,
  UnitTypeId,
  WeatherZoneId
} from "../ids";
import type { UnitEffect } from "./effects";
import type { RecruitRequirement, Resources } from "./economy";
import type { ManifestCondition } from "./manifest";
import type { AirMissionKind, UnitKind, UnitOrderKind, UnitSymbol } from "./rules";

export type ActorKind = "local-human" | "computer" | "online-human";
export type FormationKind = "regiment" | "battalion" | "column" | "security" | "other";
export type ConnectionKind = "land" | "sea";
export type VictoryCondition = "cities" | "territories";

/** The value an army fights with: its attack when attacking, its defence when defending. */
export type CombatRole = "attack" | "defence";

/** Player-facing briefing text for one faction. */
export interface FactionBriefing {
  readonly firstTurnHint?: string;
  readonly objective: string;
}

/**
 * One layer of a side's flag. Positions and sizes are shares of the flag: x and w of its
 * width, y, h and r of its height.
 */
export type FlagLayer =
  | { readonly kind: "field"; readonly colour: string }
  | {
      readonly kind: "hstripes" | "vstripes";
      readonly colours: readonly string[];
      readonly weights?: readonly number[];
    }
  | {
      readonly kind: "cross";
      readonly colour: string;
      readonly width: number;
      readonly x?: number;
      readonly length?: number;
    }
  | { readonly kind: "saltire"; readonly colour: string; readonly width: number }
  | {
      readonly kind: "burgundy-cross";
      readonly colour: string;
      readonly width: number;
      readonly x: number;
      readonly y: number;
      readonly w: number;
      readonly h: number;
    }
  | {
      readonly kind: "canton";
      readonly colour: string;
      readonly x?: number;
      readonly y?: number;
      readonly w: number;
      readonly h: number;
    }
  | { readonly kind: "disc"; readonly colour: string; readonly cx: number; readonly cy: number; readonly r: number }
  | {
      readonly kind: "crescent";
      readonly colour: string;
      readonly cx: number;
      readonly cy: number;
      readonly r: number;
      readonly star?: boolean;
    }
  | {
      readonly kind: "lozenges";
      readonly colours: readonly [string, string];
      readonly columns: number;
      readonly rows: number;
    };

/** A side's period flag, simplified: its layers, bottom first. */
export interface FlagDefinition {
  readonly layers: readonly FlagLayer[];
  /** Width to height. Absent: 3:2. */
  readonly ratio?: readonly [number, number];
}

export interface FactionDefinition {
  readonly abbreviation: string;
  readonly briefing: FactionBriefing;
  readonly color: string;
  readonly defaultActor: ActorKind;
  /** Absent, the flag is a plain field in `color`. */
  readonly flag?: FlagDefinition;
  readonly id: FactionId;
  readonly motivation: string;
  readonly name: string;
  readonly objectiveTerritoryIds: readonly TerritoryId[];
  /** Where a replacement general appears. Present when the scenario has generals. */
  readonly seatTerritoryId?: TerritoryId;
  /** The treasury on turn 1. Present when the economy module is on. */
  readonly startingStock?: Resources;
}

export type TerritoryControl =
  | { readonly kind: "controlled"; readonly factionId: FactionId }
  | { readonly kind: "contested"; readonly factionIds: readonly FactionId[] };

export interface TerritoryDefinition {
  /** The capital sub-territory. Present when the scenario has sub-territories. */
  readonly capitalSubTerritoryId?: SubTerritoryId;
  readonly countsForVictory: boolean;
  readonly id: TerritoryId;
  readonly initialControl: TerritoryControl;
  readonly isolatedReason?: string;
  readonly name: string;
  /** The attacker of the standing battle in a territory contested at the start. */
  readonly startAttackerFactionId?: FactionId;
  /** The territory's climate zone. Present when the weather module is on. */
  readonly weatherZoneId?: WeatherZoneId;
}

export interface ConnectionDefinition {
  readonly between: readonly [TerritoryId, TerritoryId];
  /** On a sea connection between a sea zone and a coastal territory: the sub-territory the zone touches, normally its port. */
  readonly coast?: SubTerritoryId;
  /** The sub-territory entered on each side, in `between` order. Present with sub-territories. */
  readonly entry?: readonly [SubTerritoryId, SubTerritoryId];
  readonly kind: ConnectionKind;
  readonly label?: string;
}

/**
 * A sea zone: a place on the board that nobody holds, that pays nothing and has no
 * sub-territories. Its id is a `TerritoryId` (units stand in it as in a territory), but it is not
 * one of `Scenario.territories`: `isSeaZone` tells them apart.
 */
export interface SeaZoneDefinition {
  readonly id: TerritoryId;
  readonly name: string;
  /** The zone's weather zone. Present when the weather module is on. */
  readonly weatherZoneId?: WeatherZoneId;
}

export interface Neighbor {
  readonly kind: ConnectionKind;
  readonly territoryId: TerritoryId;
}

export interface CityDefinition {
  readonly countsForVictory: boolean;
  readonly id: CityId;
  readonly initialController?: FactionId;
  readonly name: string;
  /** The sub-territory the city is a feature of. Present with sub-territories. */
  readonly subTerritoryId?: SubTerritoryId;
  readonly territoryId: TerritoryId;
}

/** How a unit type is recruited. Present when the recruitment module is on. */
export interface RecruitRules {
  /** A type may be limited to some factions; absent means every faction. */
  readonly factionIds?: readonly FactionId[];
  /** Men in a new unit of the type: its full strength. */
  readonly establishment: number;
  readonly cost: Resources;
  /** The buildings and development tracks a territory needs. */
  readonly requires: readonly RecruitRequirement[];
  readonly trainingTurns: number;
}

export interface UnitTypeDefinition {
  /** Aircraft range in territories and the missions they fly. Present for air types. */
  readonly air?: { readonly missions: readonly AirMissionKind[]; readonly range: number };
  /** Combat value of a full-strength army of this type when it attacks. */
  readonly attack: number;
  /** Combat value of a full-strength army of this type when it defends. */
  readonly defence: number;
  /** Special effects, most types none or one. */
  readonly effects: readonly UnitEffect[];
  /** A foot unit may March across a link with no road. Absent means false. */
  readonly foot?: boolean;
  readonly id: UnitTypeId;
  readonly kind: UnitKind;
  /**
   * What a destination needs for a unit of this type to move there: each building,
   * or an upgrade of it, in a sub-territory there its side holds (aircraft rebase to an airfield).
   * Absent: nothing.
   */
  readonly moveRequires?: { readonly buildingIds: readonly BuildingId[] };
  readonly name: string;
  /** The order kinds a unit of this type may take. */
  readonly orders: readonly UnitOrderKind[];
  readonly recruit?: RecruitRules;
  /** Sea zones a ship of the type sails a turn. Present exactly on naval types. */
  readonly seaMoves?: number;
  /** Points of the amphibious penalty a ship of the type cancels for its side's landing from its zone. Absent: 0. */
  readonly shoreSupport?: number;
  /** Points of each resource a unit costs every turn, to thousandths, at any strength. */
  readonly upkeep: Resources;
  /** The NATO function its counter shows. */
  readonly symbol?: UnitSymbol;
}

/** The colours of the game screens, as `hsla(...)`; each is the stylesheet variable of the same name (`paperDeep` is `--paper-deep`). */
export type ThemeColour =
  | "canvas"
  | "paper"
  | "paperDeep"
  | "ink"
  | "inkSoft"
  | "rule"
  | "accent"
  | "accentDark"
  | "focus"
  | "gold"
  | "goldBright"
  | "goldGlint"
  | "goldWash"
  | "route"
  | "routeHalo"
  | "bounce"
  | "disband"
  | "success"
  | "wood";

/** How a scenario looks. Display only: the rules never read it. */
export interface ScenarioTheme {
  /** Notes 1 and 6: planned attack lines coloured by the chance to take the place. Absent: they keep the route colour. */
  readonly forecastBands?: ForecastBands;
  readonly ui: Readonly<Record<ThemeColour, string>>;
}

/** An attack's chance to take a place, read at a glance: 0%, below `evenFrom`, below `likelyFrom`, and the rest. */
export type ForecastBand = "impossible" | "unlikely" | "even" | "likely";

/** Notes 1 and 6: where the bands start, as shares, and each band's line colour (`hsla(...)`). */
export interface ForecastBands {
  readonly colours: Readonly<Record<ForecastBand, string>>;
  readonly evenFrom: number;
  readonly likelyFrom: number;
}

export interface SourceDefinition {
  readonly id: SourceId;
  readonly title: string;
  readonly url?: string;
}

export interface SourceCitation {
  readonly reference?: string;
  readonly sourceId: SourceId;
}

export interface UnitDefinition {
  readonly cityId?: CityId;
  /** Short counter label; derived from the name when absent. Display only. */
  readonly designation?: string;
  readonly factionId: FactionId;
  readonly formationKind: FormationKind;
  /** The roster entry a general unit stands for. Present exactly on units of a `general` type. */
  readonly generalId?: GeneralId;
  /** Men at full establishment; the type's values apply at this strength. */
  readonly fullStrength: number;
  readonly historicalNote?: string;
  readonly id: UnitId;
  readonly name: string;
  readonly sources: readonly SourceCitation[];
  /** Men at the scenario snapshot. Never greater than `fullStrength`. */
  readonly strength: number;
  readonly territoryId: TerritoryId;
  readonly type: UnitTypeId;
}

/**
 * A side's goal: every condition of `requires` holds at the end of a turn. A goal that
 * `ends` the game ends it at the end of the first turn it holds; one that does not (survive, hold
 * out) never ends it, but its side wins with the others when the game ends while it holds.
 */
export interface Goal {
  readonly ends: boolean;
  readonly requires: readonly ManifestCondition[];
}

export interface VictoryRules {
  /** The goal of a side with no goal of its own: this share of the territories, or of the cities, that count. */
  readonly cityShare: number;
  /** The game ends after this turn at the latest; whoever's goal holds then wins, and nobody may. */
  readonly endTurn?: number;
  /** Each side's own goal, by faction id. A side without one has the share rule as its goal (it ends the game). */
  readonly goals?: Readonly<Partial<Record<FactionId, Goal>>>;
  readonly territoryShare: number;
  /** The order the winners are listed in: the most cities first, then the most territories. */
  readonly tieBreak: readonly VictoryCondition[];
}

/** When a faction modifier applies. */
export type ModifierCondition = "holds-controlled-city" | "always";

/**
 * A named roll modifier for one faction, such as a designed edge. `attack` applies when the
 * faction attacks and `defence` when it defends, each only while `when` holds.
 */
export interface FactionModifier {
  readonly attack: number;
  readonly defence: number;
  readonly factionId: FactionId;
  readonly id: string;
  /** Player-facing name shown in battle breakdowns. */
  readonly name: string;
  readonly when: ModifierCondition;
}

/**
 * The seven battle results, from worst to best for the attacker. The scenario schema repeats
 * this list as a literal (it may import only zod); a unit test keeps the copies identical.
 */
export const battleResults = [
  "attacker-eliminated",
  "attacker-attrition",
  "attacker-demoralized",
  "both-demoralized",
  "defender-demoralized",
  "defender-exchange",
  "defender-eliminated"
] as const;
export type BattleResult = (typeof battleResults)[number];

/** The scenario's `combat` block: digging in and demoralization. */
export interface CombatRules {
  /** Multiplier applied to a demoralized army's values. */
  readonly demoralizationFactor: number;
  /** Defence roll bonus a held territory gains each turn one of its holder's armies entrenches, and its cap. */
  readonly diggingIn: { readonly max: number; readonly perTurn: number };
}
