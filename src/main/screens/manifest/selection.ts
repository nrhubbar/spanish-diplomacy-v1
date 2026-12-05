import { useSyncExternalStore } from "react";
import type { ItemId } from "../../engine/types";
import { selectWorldTab } from "../shell/worldTab";

/**
 * The item the Manifest screen has open. A store of its own, so a line of the turn report can
 * open an item: `openManifestItem` selects it and the World tab Manifest, and the screen that
 * owns the cards opens World. Kept for as long as the page is open.
 */

let selected: ItemId | undefined;
/** Counts each time an item is asked for, so the screen can bring it into view even when it was already selected. */
let asked = 0;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const tell = (): void => { listeners.forEach((listener) => { listener(); }); };

export interface Selection {
  readonly asked: number;
  readonly itemId: ItemId | undefined;
}

let snapshot: Selection = { asked, itemId: selected };

const getSnapshot = (): Selection => snapshot;

/** The open item, and how many times one was asked for. */
export function useSelection(): Selection {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** Opens an item in the screen's panel, or closes the panel (undefined). */
export function selectManifestItem(itemId: ItemId | undefined): void {
  if (itemId === selected) return;
  selected = itemId;
  snapshot = { asked, itemId };
  tell();
}

/** Deep link: the item, selected and brought into view, on World's Manifest tab. Open the World card as well. */
export function openManifestItem(itemId: ItemId): void {
  asked += 1;
  selected = itemId;
  snapshot = { asked, itemId };
  selectWorldTab("manifest");
  tell();
}

/** Forget the selection (a new game, and tests). */
export function resetManifestSelection(): void {
  selected = undefined;
  asked = 0;
  snapshot = { asked, itemId: selected };
  tell();
}
