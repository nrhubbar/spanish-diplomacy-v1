/**
 * What the device remembers of the guide: that it was finished or skipped, so it is not offered
 * again. One key; storage that is full or blocked reads as "not yet".
 */
const key = "hegemony.tutorial";

export type Memory = "finished" | "skipped";

/** What was remembered, if anything. */
export function remembered(storage: Pick<Storage, "getItem"> | undefined): Memory | undefined {
  try {
    const value = storage?.getItem(key);
    return value === "finished" || value === "skipped" ? value : undefined;
  } catch {
    return undefined;
  }
}

/** Remembers how the guide ended. */
export function remember(storage: Pick<Storage, "setItem"> | undefined, how: Memory): void {
  try {
    storage?.setItem(key, how);
  } catch {
    // A full or blocked store only means the guide may be offered again.
  }
}

/** The browser's own store, if it lets us at it. */
export function deviceStorage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}
