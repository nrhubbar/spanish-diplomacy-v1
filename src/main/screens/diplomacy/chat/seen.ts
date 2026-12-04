import { useSyncExternalStore } from "react";

/**
 * What the player has read of each conversation, kept on this device per game: the highest message
 * number seen in each channel. A message from someone else above it is "new". Nothing here is sent
 * anywhere. Only the latest few games are kept.
 */
const key = "spanish-diplomacy.chat.seen.v1";
const kept = 12;

type Book = Record<string, Record<string, number>>;

let book: Book | undefined;
let version = 0;
const listeners = new Set<() => void>();

function load(): Book {
  if (book !== undefined) return book;
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
    book = typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as Book) : {};
  } catch {
    book = {};
  }
  return book;
}

function save(): void {
  try { localStorage.setItem(key, JSON.stringify(book)); } catch { /* A full or blocked store only means the dots come back. */ }
}

/** What has been read of a channel: 0 when nothing. */
export const seenIn = (gameId: string, channel: string): number => load()[gameId]?.[channel] ?? 0;

/** Marks a channel read up to a message number. Never moves back. */
export function markSeen(gameId: string, channel: string, upTo: number): void {
  const all = load();
  if ((all[gameId]?.[channel] ?? 0) >= upTo) return;
  const { [gameId]: own, ...rest } = all;
  const older = Object.keys(rest);
  book = { ...Object.fromEntries(older.slice(Math.max(0, older.length - (kept - 1))).map((id) => [id, rest[id] ?? {}])), [gameId]: { ...own, [channel]: upTo } };
  version += 1;
  save();
  listeners.forEach((listener) => { listener(); });
}

/** Re-renders when anything is marked read. */
export function useSeenVersion(): number {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => version, () => 0);
}

/** Forgets everything read (tests, and a new device). */
export function resetSeen(): void {
  book = undefined;
  version += 1;
  try { localStorage.removeItem(key); } catch { /* Nothing to forget. */ }
  listeners.forEach((listener) => { listener(); });
}
