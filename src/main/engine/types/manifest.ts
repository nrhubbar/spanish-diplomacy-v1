import type {
  BranchId,
  BuildingId,
  CityId,
  FactionId,
  GradeId,
  ItemId,
  ResourceId,
  TerritoryId,
  UnitTypeId
} from "../ids";
import type { Resources } from "./economy";
import type { ClauseType } from "./diplomacy";
import type { CombatRole, SourceCitation } from "./scenario";

/**
 * Manifesting: each faction works through a tree of items, one slot at a time (two
 * with the slot building). Items are scenario data (`Scenario.manifest`); a faction's progress is
 * game state (`GameState.manifest`). The engine explains in codes; `presentation` words them.
 */

/** A leaf condition: a fact about the faction and the map. Items list these in `requires` and `bypass`. */
export type ManifestLeaf =
  /** The faction has finished the item. */
  | { readonly itemId: ItemId; readonly kind: "item-done" }
  /** The item is closed to the faction: something it finished excludes it. */
  | { readonly itemId: ItemId; readonly kind: "item-excluded" }
  /** A finished item unlocked the unit type for the faction (`unlocks-recruit`). */
  | { readonly kind: "unlocked"; readonly unitTypeId: UnitTypeId }
  | { readonly kind: "holds-territory"; readonly territoryId: TerritoryId }
  | { readonly cityId: CityId; readonly kind: "holds-city" }
  /** The faction holds a sub-territory with an airbase, in the territory if one is named. */
  | { readonly kind: "holds-airfield"; readonly territoryId?: TerritoryId }
  /** The faction holds a sub-territory with the building, in the territory if one is named. */
  | { readonly buildingId: BuildingId; readonly kind: "has-building"; readonly territoryId?: TerritoryId }
  | { readonly kind: "turn-at-least"; readonly turn: number }
  | { readonly kind: "turn-at-most"; readonly turn: number }
  /** An enemy army stands in a territory bordering the faction's seat. */
  | { readonly kind: "enemy-next-to-seat" }
  /** The faction holds at least `count` whole territories of `of` (absent: every territory that counts for victory). */
  | { readonly count: number; readonly kind: "holds-count"; readonly of?: readonly TerritoryId[] }
  /** The named side holds at most `count` whole territories of `of` (absent: every territory that counts for victory). */
  | {
      readonly count: number;
      readonly faction: FactionId;
      readonly kind: "side-holds-at-most";
      readonly of?: readonly TerritoryId[];
    }
  /** The side (absent: the faction itself) holds any ground: a territory or a part of one. */
  | { readonly faction?: FactionId; readonly kind: "side-alive" }
  /** The side holds no ground at all. */
  | { readonly faction: FactionId; readonly kind: "side-gone" }
  /** A treaty in force between the faction and `with` has a clause of this type that binds both of them. */
  | { readonly clause: ClauseType; readonly kind: "treaty-in-force"; readonly with: FactionId }
  /** The trust `with` has in the faction (the ledger's `with>faction`) is at least `value`. */
  | { readonly kind: "trust-at-least"; readonly value: number; readonly with: FactionId };

export type ManifestCondition = ManifestLeaf | { readonly kind: "any-of"; readonly of: readonly ManifestLeaf[] };

/** `air`: added to the air battle roll of each of the faction's fighters (aircraft that can fly Patrol). */
export type ManifestRole = CombatRole | "air";

export const manifestEffectKinds = [
  "roll-modifier",
  "defence-roll",
  "command-bonus",
  "rally",
  "replenish-discount",
  "recruit-slots",
  "grant-units",
  "grant-stock",
  "grant-building",
  "unlocks-recruit",
  "cost-modifier",
  "battle-grade-modifier",
  "trust-change",
  "later-cost"
] as const;

/** What a finished item does. The first six are standing modifiers; the rest are new to the engine. */
export type ManifestEffect =
  /** The faction's side gains `roll` on the d20 when it takes `role` (negative favours the other side). */
  | { readonly kind: "roll-modifier"; readonly roll: number; readonly role: ManifestRole }
  /** The faction gains `roll` as defender in the listed territories. */
  | { readonly kind: "defence-roll"; readonly roll: number; readonly territoryIds: readonly TerritoryId[] }
  /** +`roll` for the faction's side in a battle with a general, as a general's command bonus. */
  | { readonly kind: "command-bonus"; readonly roll: number }
  /** The faction's armies recover from demoralization as if a general rallied them. */
  | { readonly kind: "rally" }
  /** Replenish costs `share` less of `resource`. */
  | { readonly kind: "replenish-discount"; readonly resource: ResourceId; readonly share: number }
  /** `extra` more Recruit orders a turn, in the listed territories (every one the faction holds when none is listed). */
  | { readonly extra: number; readonly kind: "recruit-slots"; readonly territoryIds: readonly TerritoryId[] }
  /** `count` units of the type arrive, at the first listed territory the faction holds. */
  | {
      readonly count: number;
      readonly kind: "grant-units";
      readonly at: readonly TerritoryId[];
      readonly unitTypeId: UnitTypeId;
    }
  | { readonly amount: Resources; readonly kind: "grant-stock" }
  /** The building appears in each sub-territory the faction holds in the listed territories that lacks it. */
  /** `at` names territories, districts (sub-territories) or cities, tried in order. */
  | {
      readonly at: readonly string[];
      readonly buildingId: BuildingId;
      readonly each?: boolean;
      readonly kind: "grant-building";
    }
  /** The faction may recruit the type. A type some item unlocks is locked to every faction until one does. */
  | { readonly kind: "unlocks-recruit"; readonly unitTypeId: UnitTypeId }
  /** A unit type's Recruit price or a building's Build price falls by `amount` points, or by `share` of it. */
  | {
      readonly amount?: number;
      readonly id: string;
      readonly kind: "cost-modifier";
      readonly resource: ResourceId;
      readonly share?: number;
      readonly target: "building" | "unit";
    }
  /** When the faction takes `side` in a battle whose result is `gradeId`, that side's row changes. It never moves the roll. */
  | {
      readonly demoralized?: "none" | "half" | "all";
      readonly gradeId: GradeId;
      readonly kind: "battle-grade-modifier";
      readonly lossPercent?: number;
      readonly side: "attacker" | "defender";
    }
  /** When the item lands, `factionId`'s trust in the item's faction moves by `amount` (ledger `factionId>owner`), once. */
  | { readonly amount: number; readonly factionId: FactionId; readonly kind: "trust-change" }
  /** `resources` leave the faction's stock at the start of each of the `turns` turns after the item lands. */
  | { readonly kind: "later-cost"; readonly resources: Resources; readonly turns: number };

export const itemKinds = ["unique", "common", "contested", "repeatable"] as const;
export type ItemKind = (typeof itemKinds)[number];

/** An aid roll: a d20 read against the bands decides whether one unit more or fewer arrives. */
export interface AidTable {
  readonly table: readonly { readonly change: -1 | 0 | 1; readonly upTo: number }[];
}

export interface ManifestItem {
  readonly aid?: AidTable;
  /** When every condition holds the item counts as done, with its children open, and gives nothing. */
  readonly bypass: readonly ManifestCondition[];
  readonly branch: BranchId;
  readonly cost: Resources;
  readonly description: string;
  readonly effects: readonly ManifestEffect[];
  /** Finishing any of these closes this item. */
  readonly excludedBy: readonly ItemId[];
  /** Who may manifest it; absent means every faction. */
  readonly factions?: readonly FactionId[];
  readonly id: ItemId;
  readonly kind: ItemKind;
  readonly name: string;
  readonly note?: string;
  readonly requires: readonly ManifestCondition[];
  /** Opens only while an enemy stands next to the seat; costs little and takes one turn. */
  readonly setback: boolean;
  readonly sources: readonly SourceCitation[];
  /** A common item may be given in a treaty. */
  readonly tradeable: boolean;
  /** Turns of progress from the order, 1 to 3. */
  readonly turns: number;
}

export interface ManifestBranch {
  readonly id: BranchId;
  readonly name: string;
}

/** A computer player's plan: Manifest items in the order it wants them. */
export interface ManifestPlan {
  readonly factionId: FactionId;
  readonly id: string;
  readonly items: readonly ItemId[];
}

export interface ManifestRules {
  readonly branches: readonly ManifestBranch[];
  readonly items: readonly ManifestItem[];
  readonly note?: string;
  readonly plans: readonly ManifestPlan[];
  readonly slots: { readonly base: number; readonly max: number };
  readonly sources: readonly SourceCitation[];
}

/** The most items in a requirement chain, counting the item itself. */
export const maxChainDepth = 5;

/** One faction's finished item. */
export interface DoneItem {
  /** The item's requirement was met by the map already; nothing was given. */
  readonly bypassed?: true;
  /** Times finished; above 1 only for a repeatable item. */
  readonly count: number;
  /** The side that gave it, when a treaty handed it over (`traded`). Private to the owner: a secret clause must not name its giver. */
  readonly from?: FactionId;
  /** Given by a treaty, not manifested. Private to the owner, like `from`. */
  readonly traded?: true;
  /** The turn it landed: its effects stand from the start of the next. */
  readonly turn: number;
}

/** A `later-cost` of a finished item: `resources` a turn for `turnsLeft` more turns. */
export interface LaterCost {
  readonly itemId: ItemId;
  readonly resources: Resources;
  readonly turnsLeft: number;
}

/** One faction's manifesting. Private to it: other seats see only `done` (see `game/projection.ts`). */
export interface FactionManifest {
  readonly done: Readonly<Record<ItemId, DoneItem>>;
  /** `later-cost` payments still to make, oldest first. Absent while there are none. Private to the owner. */
  readonly owing?: readonly LaterCost[];
  /** Turns of progress of every item started and not finished; an item here has been paid for. */
  readonly progress: Readonly<Record<ItemId, number>>;
  /** What each slot works on; `null` is an empty slot. Its length is the scenario's `slots.max`. */
  readonly slots: readonly (ItemId | null)[];
}

export interface ManifestState {
  readonly factions: Readonly<Record<FactionId, FactionManifest>>;
  /** Contested items taken, by the faction that finished first. Public. */
  readonly held: Readonly<Record<ItemId, FactionId>>;
}

/** The order: start `itemId` in slot `slot`, replacing (and pausing) what the slot worked on. */
export interface ManifestOrder {
  readonly factionId: FactionId;
  readonly itemId: ItemId;
  readonly kind: "manifest";
  readonly slot: number;
}

/** Why an item is not open to manifest now, as data. */
export type ManifestRefusal =
  | { readonly code: "manifest-unavailable" }
  | { readonly code: "manifest-unknown-item" }
  | { readonly code: "manifest-not-for-faction" }
  | { readonly code: "manifest-no-such-slot"; readonly slots: number }
  | { readonly code: "manifest-already-done" }
  | { readonly code: "manifest-already-active" }
  | { readonly code: "manifest-in-other-slot"; readonly slot: number }
  | { readonly by: readonly ItemId[]; readonly code: "manifest-rules-out" }
  | { readonly code: "manifest-slot-used" }
  | { readonly code: "manifest-unlock-needed"; readonly unitTypeId: UnitTypeId }
  | { readonly code: "manifest-closed"; readonly by: readonly ItemId[] }
  | { readonly code: "manifest-taken"; readonly by: FactionId }
  | { readonly code: "manifest-locked"; readonly unmet: readonly ManifestCondition[] }
  | {
      readonly code: "manifest-short";
      readonly short: readonly { readonly amount: number; readonly resourceId: ResourceId }[];
    };
