import type { GameClient, GameTalk } from "./game/client";

/** What the browser says of its connection (`navigator.connection`; Chromium only, so a hint). */
export interface ConnectionHint {
  readonly effectiveType?: string;
  readonly saveData?: boolean;
}

/** The player's connection hint; undefined where the browser gives none. */
export function connectionHint(from: Navigator = navigator): ConnectionHint | undefined {
  return (from as { readonly connection?: ConnectionHint }).connection;
}

/** The browser asks to save data, or is on a slow phone network: large downloads wait until asked for. */
export function savingData(connection: ConnectionHint | undefined): boolean {
  return connection?.saveData === true || ["slow-2g", "2g", "3g"].includes(connection?.effectiveType ?? "");
}

/**
 * The store's one `GameClient`, which is the in-process host until an online game is opened and
 * then that game's client (`use`); `use(undefined)` goes back. Events come only from the one in use,
 * so a late word from the other never reaches a screen. The in-process host loads with the game
 * (`attachLocal`), so the switch starts without one and a command sent before it is dropped: no
 * screen sends one before the game has loaded. An ask made then (advice, talk) is refused: no seat is open.
 */
export interface ClientSwitch extends GameClient {
  /** Gives the switch the in-process host once it exists; it is followed if nothing else is. */
  readonly attachLocal: (local: GameClient) => void;
  readonly use: (client: GameClient | undefined) => void;
}

export function createClientSwitch(first?: GameClient): ClientSwitch {
  const listeners = new Set<Parameters<GameClient["subscribe"]>[0]>();
  let local: GameClient | undefined;
  let active: GameClient | undefined;
  let stop: (() => void) | undefined;
  const follow = (client: GameClient | undefined): void => {
    stop?.();
    stop = client?.subscribe((event) => {
      for (const listener of [...listeners]) listener(event);
    });
    active = client;
  };
  const attachLocal = (client: GameClient): void => {
    local = client;
    if (active === undefined) follow(client);
  };
  if (first !== undefined) attachLocal(first);
  const noSeat = { ok: false, refusal: { code: "not-your-seat" } } as const;
  const chat: GameTalk = {
    clearReport: (handle) => active?.chat.clearReport(handle) ?? Promise.resolve(noSeat),
    reports: (factionId) => active?.chat.reports(factionId) ?? Promise.resolve(noSeat),
    send: (command) => active?.chat.send(command) ?? Promise.resolve(noSeat)
  };
  return {
    advise: (asker, body) => active?.advise(asker, body) ?? Promise.resolve(noSeat),
    attachLocal,
    chat,
    send: (command) => {
      active?.send(command);
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    use: (client) => {
      follow(client ?? local);
    }
  };
}
