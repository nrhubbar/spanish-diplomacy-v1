import { useSyncExternalStore } from "react";

/** The World card's tabs, in the order they are shown. */
export const WORLD_TABS = ["manifest", "diplomacy", "standing"] as const;
export type WorldTab = (typeof WORLD_TABS)[number];

/** The tab World opens on the first time. A game with no Manifest block has no such tab and opens on Standing. */
export const DEFAULT_WORLD_TAB: WorldTab = "manifest";

let current: WorldTab = DEFAULT_WORLD_TAB;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** The selected tab. It is kept for as long as the page is open, so World reopens where it was left. */
export function useWorldTab(): WorldTab {
  return useSyncExternalStore(subscribe, () => current, () => DEFAULT_WORLD_TAB);
}

/**
 * Deep link: selects a World tab, so the card shows it the next time it is open (or at once if it
 * is). Pair it with the screen's `setCard("world")` to open the card on that tab.
 */
export function selectWorldTab(tab: WorldTab): void {
  if (tab === current) return;
  current = tab;
  listeners.forEach((listener) => { listener(); });
}

/** Back to the default tab (a new game, and tests). */
export function resetWorldTab(): void {
  selectWorldTab(DEFAULT_WORLD_TAB);
}
