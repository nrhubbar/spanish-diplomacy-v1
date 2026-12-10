/**
 * The share link of a lobby, `?join=<code>`, and the code kept across a sign-in that leaves the
 * page (Google's). The address is read once, kept in this tab's session storage, and cleaned.
 */
const key = "spanish-diplomacy.join";

type Store = Pick<Storage, "getItem" | "removeItem" | "setItem">;

/** What a player typed or a link carried, as an invite code is written: capitals and digits. */
export function cleanCode(text: string): string {
  return text.toUpperCase().replace(/[^A-Z0-9]/gu, "");
}

/** An invite code is eight letters and digits. */
export const looksLikeCode = (code: string): boolean => /^[A-Z0-9]{8}$/u.test(code);

/** The link a lobby is shared by. */
export function inviteLink(code: string, where: Pick<Location, "origin" | "pathname"> = window.location): string {
  return `${where.origin}${where.pathname}?join=${code}`;
}

export function keepJoinCode(code: string, store: Store = window.sessionStorage): void {
  store.setItem(key, code);
}

export function takeJoinCode(store: Store = window.sessionStorage): string | undefined {
  const code = store.getItem(key);
  store.removeItem(key);
  return code === null || code === "" ? undefined : code;
}

/**
 * The code in `?join=` of the address the app was opened with, kept for the join screen; the
 * address is cleaned so a reload does not join again. Undefined when there is none.
 */
export function joinCodeFromAddress(
  where: Pick<Location, "hash" | "pathname" | "search">,
  clean: (address: string) => void,
  store: Store = window.sessionStorage
): string | undefined {
  const given = new URLSearchParams(where.search).get("join");
  const code = given === null ? "" : cleanCode(given);
  if (given === null) return undefined;
  clean(`${where.pathname}${where.hash}`);
  if (!looksLikeCode(code)) return undefined;
  keepJoinCode(code, store);
  return code;
}

const gameKey = "spanish-diplomacy.game";

/** A game the player is on the way to (a tapped notification) across a sign-in that leaves the page. */
export function keepGameId(gameId: string, store: Store = window.sessionStorage): void {
  store.setItem(gameKey, gameId);
}

export function takeGameId(store: Store = window.sessionStorage): string | undefined {
  const id = store.getItem(gameKey);
  store.removeItem(gameKey);
  return id === null || !/^[A-Za-z0-9_-]{1,120}$/u.test(id) ? undefined : id;
}

const lastKey = "spanish-diplomacy.lastgame";

/** The online game this device was last in: Start offers the way back to it, through sign-in if need be. */
export function rememberLastGame(gameId: string, store: Store = window.localStorage): void {
  try {
    store.setItem(lastKey, gameId);
  } catch {
    /* No storage: there is no cue, only a tap more. */
  }
}

export function lastGame(store: Pick<Storage, "getItem"> = window.localStorage): string | undefined {
  try {
    const id = store.getItem(lastKey);
    return id === null || !/^[A-Za-z0-9_-]{1,120}$/u.test(id) ? undefined : id;
  } catch {
    return undefined;
  }
}

/** Signing out on purpose forgets it. */
export function forgetLastGame(store: Pick<Storage, "removeItem"> = window.localStorage): void {
  try {
    store.removeItem(lastKey);
  } catch {
    /* Nothing was kept. */
  }
}

const readPrefix = "spanish-diplomacy.read.";
const thirtyDays = 30 * 24 * 60 * 60 * 1000;

/** The newest turn whose report this device's player has read in a game, or 0. Marks are "turn@time". */
export function readMark(gameId: string, store: Pick<Storage, "getItem"> = window.localStorage): number {
  try {
    return Number((store.getItem(`${readPrefix}${gameId}`) ?? "0").split("@")[0]) || 0;
  } catch {
    return 0;
  }
}

export function writeReadMark(
  gameId: string,
  turn: number,
  now = Date.now(),
  store: Pick<Storage, "setItem"> = window.localStorage
): void {
  try {
    store.setItem(`${readPrefix}${gameId}`, `${String(turn)}@${String(now)}`);
  } catch {
    /* No storage: the report shows again. */
  }
}

/** Marks of games not seen for 30 days are dropped, so a device does not keep them for ever. */
export function purgeReadMarks(now = Date.now(), store: Storage = window.localStorage): void {
  try {
    for (const key of Object.keys(store)) {
      if (!key.startsWith(readPrefix)) continue;
      const seen = Number((store.getItem(key) ?? "").split("@")[1]);
      if (!Number.isFinite(seen) || now - seen > thirtyDays) store.removeItem(key);
    }
  } catch {
    /* Left as it was. */
  }
}
