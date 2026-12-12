import type { FactionId, ItemId, SubTerritoryId, TerritoryId, UnitId } from "../../ids";
import type { Resources } from "../economy";
import type { ManifestOrder, ManifestRefusal } from "../manifest";

/** Manifest outcomes, owned by `engine/manifest/`. Codes and ids only; `presentation` words them. */

/** Reveal: the order was paid (or resumed free) and the slot works on the item. */
export interface ManifestStartedOutcome {
  readonly factionId: FactionId;
  readonly itemId: ItemId;
  readonly kind: "manifest-started";
  /** What the item cost now; empty when a paused item resumed. */
  readonly paid: Resources;
  /** The item the slot paused to make room, if it worked on one. */
  readonly pausedItemId?: ItemId;
  readonly slot: number;
}

/** Reveal: a valid order could not be carried out at reveal (the stock fell short, or the item was taken meanwhile). */
export interface ManifestRefusedOutcome {
  readonly kind: "manifest-refused";
  readonly order: ManifestOrder;
  readonly refusal: ManifestRefusal;
}

/** Training: the item gained a turn of progress. */
export interface ManifestProgressedOutcome {
  readonly factionId: FactionId;
  readonly itemId: ItemId;
  readonly kind: "manifest-progressed";
  readonly progress: number;
  readonly turns: number;
}

/** Training: the item is finished and its effects stand from next turn. `bypassed`: the map already gave it. */
export interface ManifestCompletedOutcome {
  readonly bypassed?: true;
  readonly factionId: FactionId;
  readonly itemId: ItemId;
  readonly kind: "manifest-completed";
}

/** Training: a finished item waits because the place it would grant to is no longer held. */
export interface ManifestWaitingOutcome {
  readonly factionId: FactionId;
  readonly itemId: ItemId;
  readonly kind: "manifest-waiting";
  readonly territoryIds: readonly TerritoryId[];
}

/** Training: a slot's item was paused because the faction lost the building that gave the slot. */
export interface ManifestSlotLostOutcome {
  readonly factionId: FactionId;
  readonly itemId: ItemId;
  readonly kind: "manifest-slot-lost";
}

/** Training: several sides finished a contested item together; the roll shows who holds it. */
export interface ManifestTieOutcome {
  readonly itemId: ItemId;
  readonly kind: "manifest-tie";
  readonly rolls: readonly { readonly die: number; readonly factionId: FactionId }[];
  readonly winnerFactionId: FactionId;
}

/** Training: a side lost a contested item to another; its price comes back. */
export interface ManifestLostOutcome {
  readonly factionId: FactionId;
  readonly itemId: ItemId;
  readonly kind: "manifest-lost";
  readonly refund: Resources;
  readonly winnerFactionId: FactionId;
}

/** Training: an item the faction had paid for closed because it finished one that excludes it; its price comes back. */
export interface ManifestClosedOutcome {
  readonly by: readonly ItemId[];
  readonly factionId: FactionId;
  readonly itemId: ItemId;
  readonly kind: "manifest-closed";
  readonly refund: Resources;
}

/** Morale step: an item rallied the faction's demoralized armies. */
export interface ManifestRalliedOutcome {
  readonly factionId: FactionId;
  readonly itemId: ItemId;
  readonly kind: "manifest-rallied";
  readonly unitIds: readonly UnitId[];
}

/** Training: the aid roll of a foreign-aid item changed the units sent by `change`. */
export interface ManifestAidOutcome {
  readonly change: number;
  readonly die: number;
  readonly factionId: FactionId;
  readonly itemId: ItemId;
  readonly kind: "manifest-aid";
}

/** Training: what a finished item handed over. */
export interface ManifestGrantedOutcome {
  readonly buildings: readonly { readonly buildingId: string; readonly subTerritoryId: SubTerritoryId }[];
  readonly factionId: FactionId;
  readonly itemId: ItemId;
  readonly kind: "manifest-granted";
  readonly stock: Resources;
  readonly territoryId?: TerritoryId;
  readonly unitIds: readonly UnitId[];
}

/** Training: a finished item moved a side's trust in the faction (`trust-change`). `change` is what the ledger took, after its limits. */
export interface ManifestTrustOutcome {
  readonly change: number;
  readonly factionId: FactionId;
  readonly itemId: ItemId;
  readonly kind: "manifest-trust";
  /** The side whose trust moved. */
  readonly toward: FactionId;
}

/** Reveal: a `later-cost` payment of a finished item. `short` is what the stock could not cover; it became a debt the next income pays first. */
export interface ManifestOwedOutcome {
  readonly factionId: FactionId;
  readonly itemId: ItemId;
  readonly kind: "manifest-owed";
  readonly paid: Resources;
  readonly short: Resources;
  readonly turnsLeft: number;
}

export type ManifestTurnOutcome =
  | ManifestStartedOutcome
  | ManifestRefusedOutcome
  | ManifestProgressedOutcome
  | ManifestCompletedOutcome
  | ManifestWaitingOutcome
  | ManifestSlotLostOutcome
  | ManifestTieOutcome
  | ManifestLostOutcome
  | ManifestClosedOutcome
  | ManifestRalliedOutcome
  | ManifestAidOutcome
  | ManifestGrantedOutcome
  | ManifestTrustOutcome
  | ManifestOwedOutcome;
