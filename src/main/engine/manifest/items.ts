import type { FactionId, FactionManifest, GameState, ItemId, ManifestItem, ManifestState, Scenario } from "../types";

/**
 * Manifesting's lookups: items by id, who each applies to, a faction's entry in the state, and how
 * many slots it has. Pure questions over the scenario and a state; the engine's parts, the
 * validator, the view and the computer player all ask them, so none disagrees.
 */

const indexes = new WeakMap<object, ReadonlyMap<ItemId, ManifestItem>>();

/** Every item of the scenario, in scenario order; empty without a `manifest` block. */
export function itemsOf(scenario: Scenario): readonly ManifestItem[] {
  return scenario.manifest?.items ?? [];
}

/** An item by id. A Map, so an id such as "constructor" finds nothing. */
export function itemOf(scenario: Scenario, id: ItemId): ManifestItem | undefined {
  const manifest = scenario.manifest;
  if (manifest === undefined) return undefined;
  let index = indexes.get(manifest);
  if (index === undefined) {
    index = new Map(manifest.items.map((item) => [item.id, item]));
    indexes.set(manifest, index);
  }
  return index.get(id);
}

/** Whether the faction may manifest the item: a common item with no list is every faction's. */
export function appliesTo(item: ManifestItem, factionId: FactionId): boolean {
  return item.factions === undefined || item.factions.includes(factionId);
}

/** The items a faction may manifest, in scenario order. */
export function itemsFor(scenario: Scenario, factionId: FactionId): readonly ManifestItem[] {
  return itemsOf(scenario).filter((item) => appliesTo(item, factionId));
}

export const noManifest: FactionManifest = { done: {}, progress: {}, slots: [] };

/** A faction's manifest entry; an empty one when it has none. */
export function entryOf(state: Pick<GameState, "manifest">, factionId: FactionId): FactionManifest {
  return state.manifest?.factions[factionId] ?? noManifest;
}

/** The starting state: every faction with nothing done and its slots empty. Absent without a block. */
export function initialManifest(scenario: Scenario): ManifestState | undefined {
  const manifest = scenario.manifest;
  if (manifest === undefined) return undefined;
  const slots = Array.from({ length: manifest.slots.max }, () => null);
  return {
    factions: Object.fromEntries(scenario.factions.map((faction) => [faction.id, { done: {}, progress: {}, slots }])),
    held: {}
  };
}

/** Whether the faction has finished the item. */
export function isDone(state: Pick<GameState, "manifest">, factionId: FactionId, itemId: ItemId): boolean {
  return entryOf(state, factionId).done[itemId] !== undefined;
}
