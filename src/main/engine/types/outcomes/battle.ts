import type {
  BuildingId,
  FactionId,
  GeneralId,
  GradeId,
  ItemId,
  SubTerritoryId,
  TerritoryId,
  TraitId,
  UnitId,
  UnitTypeId,
  WeatherId
} from "../../ids";
import type { CombatRole } from "../scenario";

/** Battle outcomes for the d20, owned by the combat phases. */

/** A named change to the attacker's die roll. `roll` is signed: negative favours the defender. */
export type CombatModifier =
  /** The defender's works. `roll` is `-level`. */
  | { readonly kind: "dug-in"; readonly level: number; readonly roll: number }
  /** A scenario faction modifier, such as popular resistance. */
  | {
      readonly factionId: FactionId;
      readonly kind: "faction";
      readonly modifierId: string;
      readonly name: string;
      readonly role: CombatRole;
      readonly roll: number;
    }
  /** Odds above 6:1: each step beyond the last column adds one to the roll. */
  | { readonly kind: "odds-overflow"; readonly roll: number }
  /** Below 1:1, the penalty for each halving of the odds. */
  | { readonly halvings: number; readonly kind: "odds-halving"; readonly roll: number }
  /** The best general on a side, +1 for his side. */
  | {
      readonly factionId: FactionId;
      readonly generalId: GeneralId;
      readonly kind: "general";
      readonly role: CombatRole;
      readonly roll: number;
    }
  /** The trait of the general whose bonus counts. */
  | {
      readonly generalId: GeneralId;
      readonly kind: "trait";
      readonly role: CombatRole;
      readonly roll: number;
      readonly traitId: TraitId;
    }
  /** City barricades for the defender (negative). */
  | { readonly kind: "barricades"; readonly roll: number }
  /** A unit type's per-points bonus, such as artillery or tanks, for one side. */
  | {
      readonly kind: "unit-bonus";
      readonly points: number;
      readonly role: CombatRole;
      readonly roll: number;
      readonly unitTypeId: UnitTypeId;
    }
  /** A fatigued side (negative for the attacker, positive when the defender is fatigued). */
  | { readonly factionId: FactionId; readonly kind: "fatigue"; readonly role: CombatRole; readonly roll: number }
  /** The battle zone's weather. */
  | { readonly kind: "weather"; readonly roll: number; readonly weatherId: WeatherId }
  /** An amphibious assault. */
  | { readonly kind: "amphibious"; readonly roll: number }
  /** An army at sea attacked by a fleet: the attacker's roll gains the army's at-sea penalty. */
  | { readonly kind: "at-sea"; readonly roll: number }
  /** Every attacking ground unit crossed a mountain pass, named `name`, into the territory. */
  | { readonly kind: "pass"; readonly name: string; readonly roll: number }
  /** Aircraft on Air Support for the side that won the air (or flew unopposed). */
  | {
      readonly factionId: FactionId;
      readonly kind: "air-support";
      readonly role: CombatRole;
      readonly roll: number;
      readonly unitIds: readonly UnitId[];
    }
  /** Manifesting: a finished item of the faction changes the roll (`roll-modifier`, `defence-roll`, `command-bonus`). */
  | {
      readonly factionId: FactionId;
      readonly itemId: ItemId;
      readonly kind: "item";
      readonly role: CombatRole;
      readonly roll: number;
    }
  /** A defending building, such as Fortifications, in a sub-territory the defender holds. */
  | {
      readonly buildingId: BuildingId;
      readonly kind: "building";
      readonly roll: number;
      readonly subTerritoryId: SubTerritoryId;
    };

/** One army's contribution to a battle side. */
export interface BattleArmy {
  /** Its morale as it fought; a demoralized army's value counts at the scenario's reduced share. */
  readonly demoralized: boolean;
  readonly factionId: FactionId;
  /** Where the army fought from: its origin when it moved this turn, else the battle territory. */
  readonly from: TerritoryId;
  /** Its men at full strength, and the men it fought with. `value` is rounded from their share. */
  readonly fullMen: number;
  readonly men: number;
  readonly unitId: UnitId;
  /** Its combat value in this battle: attack or defence, after strength and morale. */
  readonly value: number;
}

export interface BattleSide {
  readonly armies: readonly BattleArmy[];
  /** Sum of the armies' values. */
  readonly value: number;
}

/** Who holds a fought-over territory once every battle there is resolved. */
export type Occupation =
  | { readonly kind: "held" }
  | { readonly factionId: FactionId; readonly kind: "taken" }
  | { readonly kind: "left-empty" };

/** Where a battle was fought. */
export type BattleSite =
  /** A defended territory. */
  | { readonly kind: "assault"; readonly occupation: Occupation; readonly territoryId: TerritoryId }
  /** An empty territory entered by several factions. */
  | { readonly kind: "entry"; readonly occupation: Occupation; readonly territoryId: TerritoryId }
  /** A head-on swap on the road between two territories. `winner` continues its move. */
  | { readonly between: readonly [TerritoryId, TerritoryId]; readonly kind: "meeting"; readonly winner?: FactionId }
  /** The fixed attacker of a contested territory fights its defender where they stand. */
  | { readonly kind: "standing"; readonly occupation: Occupation; readonly territoryId: TerritoryId };

export interface ArmyLoss {
  readonly destroyed: boolean;
  readonly men: number;
  readonly unitId: UnitId;
}

export interface Retreat {
  readonly from: TerritoryId;
  readonly to: TerritoryId;
  readonly unitId: UnitId;
}

/**
 * One battle on the d20 table. `losses` (men lost and units destroyed, per unit)
 * and `demoralizedUnitIds` are the one record of what a battle did to units; the harness reads them.
 */
export interface BattleOutcome {
  readonly attacker: BattleSide;
  readonly attackerFactionId: FactionId;
  /** The odds column, 0 (below 1:1) to 6 (6:1). */
  readonly column: number;
  readonly defender: BattleSide;
  readonly demoralizedUnitIds: readonly UnitId[];
  /** The die as rolled, 1 to 20. */
  readonly die: number;
  /**
   * A battle with several attacking sides split the defence: the defence this roll's group faced,
   * its share of `defender.value` in proportion to its attack, rounded up (in the defender's
   * favour). The odds, column and score were read against it. Absent: the roll faced the whole defence.
   */
  readonly defenceShare?: number;
  readonly grade: GradeId;
  /** Sub-territories that changed hands: 0, 1, 2 or the whole territory. */
  readonly ground: 0 | 1 | 2 | "all";
  readonly kind: "battle";
  readonly losses: readonly ArmyLoss[];
  readonly modifiers: readonly CombatModifier[];
  /** The odds as players read them, for example "2:1" or "1:3". */
  readonly oddsLabel: string;
  readonly retreats: readonly Retreat[];
  /** The table score used: the die plus every modifier, clamped to 0..20. */
  readonly score: number;
  readonly site: BattleSite;
  /**
   * A combined operation: the sides that attacked as one in this roll, the lead
   * (`attackerFactionId`, the side that brought the most attack) first. Its result applied to every
   * unit in it alike. Absent: one side attacked.
   */
  readonly combined?: readonly FactionId[];
  /** Manifesting: the finished items whose `battle-grade-modifier` changed this result's row, one per side. Absent: none. */
  readonly softenedBy?: readonly {
    readonly factionId: FactionId;
    readonly itemId: ItemId;
    readonly side: "attacker" | "defender";
  }[];
  /** The men who surrendered with each unit of `surrenderedUnitIds`, beyond its battle losses. Absent: none surrendered. */
  readonly surrenderedMen?: Readonly<Record<UnitId, number>>;
  readonly surrenderedUnitIds: readonly UnitId[];
}

/**
 * Battles with several sides (the rule of 4 December 2026). Attacking sides are grouped: two sides
 * are in one group unless they are formally at war. A group of several sides is a combined
 * operation. With two or more groups the defence is split across them in proportion to their
 * attack, and each group rolls against its share. `BattleStoryOutcome` tells the whole battle at one
 * place, side by side and army by army; each roll is still its own `BattleOutcome`.
 */

/** One group of attacking sides and its roll. */
export interface BattleGroupStory {
  /** The attack it brought: the sum of its sides' attack. */
  readonly attack: number;
  /** Its attack left after its own losses: among the groups that won, the most holds the place. */
  readonly attackLeft: number;
  /**
   * Its roll: the index of its `BattleOutcome` among the turn's battles (the order the report lists
   * them). Absent when it rolled nothing: it walked into an empty place, or could not attack.
   */
  readonly battleIndex?: number;
  /** The defence it faced: the whole defence, or its share when the defence was split. */
  readonly defence: number;
  /** Its sides, the one that brought the most attack (the lead) first. Two or more: a combined operation. */
  readonly factionIds: readonly FactionId[];
  /** Its roll's odds, die, score and result. Absent with no roll. */
  readonly roll?: {
    readonly column: number;
    readonly die: number;
    readonly grade: GradeId;
    readonly ground: 0 | 1 | 2 | "all";
    readonly oddsLabel: string;
    readonly score: number;
  };
  /** It won its share: the whole place, or no defender left to hold it. A walk into an empty place wins. */
  readonly won: boolean;
}

/** Why the holder holds the place. */
export type HolderReason =
  /** The defenders held: no group won. */
  | "defended"
  /** One group won, and its lead (the side that brought the most attack) holds. */
  | "only-winner"
  /** Several groups won: the one with the most attack left holds, its lead in front. */
  | "most-attack-left"
  /** Several groups won with equal attack left: the side holding the capital, else the last holder, else the first in id order. */
  | "tie-broken";

/** One side in a battle with several sides. */
export interface BattleSideStory {
  /** The attack it brought (an attacker), or the defence it stood with (a defender). */
  readonly value: number;
  /** In a combined operation: the other sides of its group. Empty: it fought alone. */
  readonly combinedWith: readonly FactionId[];
  /** Its armies destroyed or broken up in the battle, and those that surrendered after it. */
  readonly armiesLost: number;
  /** Its armies demoralized in the battle. */
  readonly demoralized: number;
  readonly factionId: FactionId;
  /** An attacker's group, by index into `groups`. */
  readonly group?: number;
  /** Men it lost in the battle, surrenders included. */
  readonly menLost: number;
  /** `guest`: it stood in the place under the holder's Military Access and defended with it. */
  readonly role: "attacker" | "defender" | "guest";
  /** An attacker whose group faced only a share of the defence (the defence was split). */
  readonly split: boolean;
}

/** Where one army ended up after a battle with several sides. */
export type ArmyEnding =
  /** It holds the place (or its side does, and it stayed). */
  | { readonly kind: "held" }
  /** It stays as the holder's guest under Military Access: no battle, no contest. */
  | { readonly kind: "guest" }
  /** It stays and the place is contested: a standing battle next turn, or a crisis to settle (`crises`). */
  | { readonly kind: "contested" }
  /** It went back to where it came from (`to`). */
  | { readonly kind: "home"; readonly to: TerritoryId }
  /** It was pushed back out of the place to `to`. */
  | { readonly kind: "pushed-back"; readonly to: TerritoryId }
  | { readonly kind: "destroyed" }
  | { readonly kind: "surrendered" };

export interface ArmyStory {
  readonly ending: ArmyEnding;
  readonly factionId: FactionId;
  readonly unitId: UnitId;
}

/**
 * Military Access and the crisis: inside a winning combined operation, a side that stays in the
 * place without Military Access from the holder makes the place contested between them. Unsettled
 * by `deadlineTurn` (the holder grants Military Access to the other, or one side moves every army
 * out), the two sides are at war in that turn's resolution and fight there. Public.
 */
export interface Crisis {
  /** Set when a treaty handing the place over began it: the holder may not have entered the place yet. */
  readonly cause?: "hand-over";
  /** The last turn to settle it: unsettled when that turn resolves, the two are at war and fight there. */
  readonly deadlineTurn: number;
  /** The side holding the place: it may grant the other Military Access. */
  readonly holder: FactionId;
  /** The side that stayed there without Military Access. */
  readonly other: FactionId;
  readonly territoryId: TerritoryId;
  /** The turn whose battle began it. */
  readonly turn: number;
}

/** A battle with several sides, told whole: emitted after its rolls' `BattleOutcome`s. Public, like the battles. */
export interface BattleStoryOutcome {
  /** Every army that took part, defenders first, then each group's, in the order of `sides`. */
  readonly armies: readonly ArmyStory[];
  /** The place is contested after the battle (winners at war stay, or a crisis began). */
  readonly contested: boolean;
  /** The crises this battle began, one for each side that stayed beside the holder without Military Access; absent when none. */
  readonly crises?: readonly Crisis[];
  /** The defence before any split. On an entry: the leading group's attack, standing as its defence. */
  readonly defence: number;
  /** The groups of attacking sides, in the order they rolled. */
  readonly groups: readonly BattleGroupStory[];
  /** Who holds the place after it, and why. Absent: nobody does (everyone left it, or a tie left it empty). */
  readonly holder?: { readonly factionId: FactionId; readonly reason: HolderReason };
  readonly kind: "battle-story";
  /** Defenders first, then the attackers by group. */
  readonly sides: readonly BattleSideStory[];
  /** Where it was fought: a defended place, an empty place entered by several sides, or a contested place. */
  readonly site: "assault" | "entry" | "standing";
  /** The defence was split: two or more groups attacked. */
  readonly split: boolean;
  readonly territoryId: TerritoryId;
}
