import { adjustTreasury } from "../resources";
import type { Phase } from "../phases/draft";
import { closedBy } from "../manifest/conditions";
import { entryOf, itemOf } from "../manifest/items";
import type { ManifestState } from "../types";
import "./scratch";

/**
 * Training step, after the Manifest's own: the items treaties gave this turn land in the receivers'
 * finished items. They are written here, not at reveal, so their effects stand from the next turn
 * as a finished item's do (the turn's battles were fought without them). The giver keeps its own:
 * an item is knowledge, and nothing in the game takes a finished item away.
 *
 * A traded item is done as a bypassed one is, whatever it requires, but unlike a bypass it gives
 * its effects. If the receiver finished the item itself this very turn, or finished one that
 * closes it, nothing lands. If the receiver had started it, its slot is freed and the price paid
 * comes back (the item is finished, so the work is no longer needed).
 */
export const landItems: Phase = (draft) => {
  const given = draft.scratch.diplomacy?.items ?? [];
  const first = draft.areaState.manifest;
  if (given.length === 0 || first === undefined) return draft;
  const { scenario } = draft.input;
  let manifest: ManifestState = first;
  let { treasuries } = draft.areaState;
  for (const { from, itemId, to } of given) {
    const item = itemOf(scenario, itemId);
    const entry = entryOf({ manifest }, to);
    if (
      item === undefined ||
      entry.done[itemId] !== undefined ||
      closedBy(scenario, { manifest }, to, itemId).length > 0
    )
      continue;
    if (entry.progress[itemId] !== undefined) treasuries = adjustTreasury(treasuries, to, item.cost);
    const progress = Object.fromEntries(Object.entries(entry.progress).filter(([id]) => id !== itemId));
    const slots = entry.slots.map((held) => (held === itemId ? null : held));
    const done = {
      ...entry.done,
      [itemId]: { count: 1, from, traded: true as const, turn: draft.input.start.turnNumber }
    };
    manifest = { ...manifest, factions: { ...manifest.factions, [to]: { ...entry, done, progress, slots } } };
  }
  return { ...draft, areaState: { ...draft.areaState, manifest, treasuries } };
};
