import { useSyncExternalStore } from "react";
import type { FactionId } from "../../engine/types";

/**
 * Where the Diplomacy tab is: the list of sides, one side's card, the builder, or a waiting draft.
 * Kept for as long as the page is open, so the tab reopens where it was left; a report's line
 * opens a side's card through `openSide`. Small and free of game code: the report imports it.
 */
export type Place =
  | { readonly note?: "sent"; readonly view: "list" }
  | { readonly id: FactionId; readonly view: "side" }
  | { readonly view: "build" }
  | { readonly id: string; readonly view: "draft" };

const list: Place = { view: "list" };
let current: Place = list;
const listeners = new Set<() => void>();

function set(next: Place): void {
  current = next;
  listeners.forEach((listener) => { listener(); });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useDiplomacyPlace(): Place {
  return useSyncExternalStore(subscribe, () => current, () => list);
}

export const openSide = (id: FactionId): void => { set({ id, view: "side" }); };
export const openBuilder = (): void => { set({ view: "build" }); };
export const openDraft = (id: string): void => { set({ id, view: "draft" }); };
export const openList = (note?: "sent"): void => { set(note === undefined ? list : { note, view: "list" }); };

/** Back to the list, and nothing remembered (a new game, and tests). */
export function resetDiplomacy(): void {
  set(list);
}
