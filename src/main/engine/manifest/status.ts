import { canAfford, shortfall, treasuryOf } from "../economy/resources";
import type {
  FactionId,
  FactionManifest,
  GameState,
  ItemId,
  ManifestCondition,
  ManifestItem,
  ManifestRefusal,
  ResourceId,
  Scenario
} from "../types";
import { unmet } from "./conditions";
import { placeNeeds } from "./effects";
import { appliesTo, entryOf, itemOf } from "./items";
import { slotCount } from "./slots";

/**
 * Where an item stands for a faction, in the four states the screen shows and a reason for each
 * state that is not open. One function serves the validator, the planning screen and the
 * computer player, so they never disagree.
 */
export type ItemStatus =
  /** Finished (or counted as done by a bypass). */
  | { readonly state: "done" }
  /** In a slot now. */
  | { readonly progress: number; readonly slot: number; readonly state: "active" }
  /** Started, then switched away from; its progress is kept. */
  | { readonly progress: number; readonly state: "paused" }
  /** May be started now (the price is the player's to meet). */
  | { readonly state: "open" }
  /** Some conditions are not met. */
  | { readonly state: "locked"; readonly unmet: readonly ManifestCondition[] }
  /** An item it is excluded by is finished. */
  | { readonly by: readonly ItemId[]; readonly state: "closed" }
  /** An item that rules it out is being worked on (active or paused), so starting this one would waste one of them. */
  | { readonly by: readonly ItemId[]; readonly state: "ruled-out" }
  /** Another side holds the contested item. */
  | { readonly by: FactionId; readonly state: "taken" }
  /** Not this faction's item. */
  | { readonly state: "foreign" };

/** Whether a slot works on the item now, or it was started and paused. */
export function isWorkedOn(entry: FactionManifest, itemId: ItemId): boolean {
  return entry.progress[itemId] !== undefined || entry.slots.includes(itemId);
}

/** What an item needs besides its own conditions: a setback opens only while an enemy stands next to the seat. */
export function conditionsOf(item: ManifestItem): readonly ManifestCondition[] {
  return item.setback ? [...item.requires, { kind: "enemy-next-to-seat" }] : item.requires;
}

/** The status of one item for a faction against a state. */
export function itemStatus(scenario: Scenario, state: GameState, factionId: FactionId, item: ManifestItem): ItemStatus {
  if (!appliesTo(item, factionId)) return { state: "foreign" };
  const entry = entryOf(state, factionId);
  if (entry.done[item.id] !== undefined && item.kind !== "repeatable") return { state: "done" };
  const slot = entry.slots.indexOf(item.id);
  if (slot >= 0) return { progress: entry.progress[item.id] ?? 0, slot, state: "active" };
  const taker = state.manifest?.held[item.id];
  if (taker !== undefined && taker !== factionId) return { by: taker, state: "taken" };
  const closers = item.excludedBy.filter((excluder) => entry.done[excluder] !== undefined);
  if (closers.length > 0) return { by: closers, state: "closed" };
  const rivals = item.excludedBy.filter((excluder) => isWorkedOn(entry, excluder));
  if (rivals.length > 0) return { by: rivals, state: "ruled-out" };
  const missing = [
    ...unmet(scenario, state, factionId, conditionsOf(item)),
    ...placeNeeds(scenario, state, factionId, item)
  ];
  if (missing.length > 0) return { state: "locked", unmet: missing };
  const progress = entry.progress[item.id];
  return progress === undefined ? { state: "open" } : { progress, state: "paused" };
}

/** The price still to pay to start the item: nothing when it was paid for already (paused). */
export function priceToStart(state: GameState, factionId: FactionId, item: ManifestItem): ManifestItem["cost"] {
  return entryOf(state, factionId).progress[item.id] === undefined ? item.cost : {};
}

/** Why a Manifest order fails against the start-of-turn state, or undefined when it may be given. */
export function manifestRefusal(
  scenario: Scenario,
  state: GameState,
  order: { readonly factionId: FactionId; readonly itemId: ItemId; readonly slot: number }
): ManifestRefusal | undefined {
  const item = itemOf(scenario, order.itemId);
  if (item === undefined) return { code: "manifest-unknown-item" };
  if (!scenario.index.factions.has(order.factionId) || !appliesTo(item, order.factionId))
    return { code: "manifest-not-for-faction" };
  const slots = slotCount(scenario, state, order.factionId);
  if (!Number.isInteger(order.slot) || order.slot < 0 || order.slot >= slots)
    return { code: "manifest-no-such-slot", slots };
  const status = itemStatus(scenario, state, order.factionId, item);
  switch (status.state) {
    case "done":
      return { code: "manifest-already-done" };
    case "active":
      return status.slot === order.slot
        ? { code: "manifest-already-active" }
        : { code: "manifest-in-other-slot", slot: status.slot };
    case "ruled-out":
      return { by: status.by, code: "manifest-rules-out" };
    case "taken":
      return { by: status.by, code: "manifest-taken" };
    case "closed":
      return { by: status.by, code: "manifest-closed" };
    case "locked":
      return { code: "manifest-locked", unmet: status.unmet };
    case "foreign":
      return { code: "manifest-not-for-faction" };
    case "open":
    case "paused":
      break;
  }
  const price = priceToStart(state, order.factionId, item);
  const balance = treasuryOf(state, order.factionId);
  if (!canAfford(balance, price)) {
    const short = Object.entries(shortfall(balance, price)) as [ResourceId, number][];
    return { code: "manifest-short", short: short.map(([resourceId, amount]) => ({ amount, resourceId })) };
  }
  return undefined;
}
