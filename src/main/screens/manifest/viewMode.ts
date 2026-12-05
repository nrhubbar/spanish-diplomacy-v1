import { useSyncExternalStore } from "react";

/** How the Manifest items are shown: drawn as a tree, or as a list for a screen reader, a keyboard and anyone who likes it plain. */
export type ViewMode = "list" | "tree";

const key = "spanish-diplomacy.manifest.view.v1";
const listeners = new Set<() => void>();
let chosen: ViewMode | undefined;
let loaded = false;

function read(): ViewMode | undefined {
  try {
    const value = window.localStorage.getItem(key);
    return value === "list" || value === "tree" ? value : undefined;
  } catch {
    return undefined;
  }
}

/** The list is the way in for someone who has asked their device for less motion; the tree for everyone else, until they choose. */
function fallback(): ViewMode {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "list" : "tree";
}

function current(): ViewMode {
  if (!loaded) {
    loaded = true;
    chosen = read();
  }
  return chosen ?? fallback();
}

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

/** The chosen view, remembered between visits. */
export function useViewMode(): ViewMode {
  return useSyncExternalStore(subscribe, current, () => "tree");
}

export function chooseViewMode(mode: ViewMode): void {
  chosen = mode;
  loaded = true;
  try {
    window.localStorage.setItem(key, mode);
  } catch {
    // A device that will not remember still shows the view chosen.
  }
  listeners.forEach((listener) => { listener(); });
}

/** Forget the choice (tests). */
export function resetViewMode(): void {
  chosen = undefined;
  loaded = false;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Nothing was kept.
  }
  listeners.forEach((listener) => { listener(); });
}
