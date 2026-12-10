import { socketToken } from "./auth";
import type { AuthPort } from "./auth";
import { socketAddress, type SocketConnection, type SocketFactory } from "./socket";
import { parseSocketMessage } from "./wire";

/**
 * Keeps one game's screen current. With the socket up, a "game changed" message newer than what
 * the client holds triggers one check. A socket that drops is reconnected with growing, jittered
 * waits, and each reconnect triggers exactly one check (nothing is replayed to a client that was
 * away): the server's `watching` answer, which carries the game's version, is that check (if it
 * never comes, a short wait stands in). A ping every few minutes keeps the gateway from closing an idle
 * connection. The server's `refused` (a bad or expired token) closes the connection and it is reopened with a fresh token. While the socket is down, or when there is none, a modest poll checks while the page is
 * visible. The check itself (`GetGame` with `knownVersion`) is the caller's.
 */

export interface LiveOptions {
  readonly auth: AuthPort;
  /** Asks for what changed, once. */
  readonly check: () => void;
  readonly gameId: string;
  readonly held: () => number;
  readonly makeSocket: SocketFactory;
  readonly pingMs?: number;
  readonly pollMs?: number;
  readonly random?: () => number;
  readonly socketUrl: string | undefined;
  readonly timers?: { readonly clear: (id: unknown) => void; readonly set: (run: () => void, ms: number) => unknown };
  readonly visible?: () => boolean;
}

export interface Live {
  readonly stop: () => void;
}

export function startLive(options: LiveOptions): Live {
  const {
    auth,
    check,
    gameId,
    held,
    makeSocket,
    pingMs = 4 * 60_000,
    pollMs = 20_000,
    random = Math.random,
    socketUrl,
    visible = () => document.visibilityState !== "hidden"
  } = options;
  const timers = options.timers ?? {
    clear: (id) => {
      clearTimeout(id as ReturnType<typeof setTimeout>);
    },
    set: (run, ms) => setTimeout(run, ms)
  };
  let stopped = false;
  const done = (): boolean => stopped;
  let connection: SocketConnection | undefined;
  let up = false;
  let everUp = false;
  let failures = 0;
  let refusals = 0;
  let reconnect: unknown;
  let poll: unknown;

  let polling = false;
  let owed = false;
  let pinger: unknown;
  let ackWait: unknown;
  const schedulePoll = (): void => {
    if (stopped || up) {
      polling = false;
      return;
    }
    polling = true;
    poll = timers.set(() => {
      if (!up && visible()) check();
      schedulePoll();
    }, pollMs);
  };

  const connect = async (): Promise<void> => {
    if (stopped || socketUrl === undefined) return;
    const header = await auth.header().catch(() => undefined);
    if (done()) return;
    if (header === undefined) {
      retry();
      return;
    }
    const mine: { socket?: SocketConnection } = {};
    /** The one look a reconnect owes. */
    const settle = (): void => {
      timers.clear(ackWait);
      if (!owed) return;
      owed = false;
      check();
    };
    const ping = (): void => {
      pinger = timers.set(() => {
        if (up) {
          mine.socket?.send(JSON.stringify({ type: "ping" }));
          ping();
        }
      }, pingMs);
    };
    const lost = (): void => {
      if (connection !== mine.socket) return;
      connection = undefined;
      up = false;
      timers.clear(pinger);
      if (!polling) schedulePoll();
      retry();
    };
    mine.socket = makeSocket(socketAddress(socketUrl, socketToken(header)), {
      onClose: lost,
      onMessage: (text) => {
        const message = parseSocketMessage(text);
        if (message === undefined) return;
        // A socket that has been replaced or closed says nothing that counts.
        if (connection === undefined || connection !== mine.socket) return;
        if (message.type === "refused") {
          // The game is gone, the player left it, or the server could not say: not a fault of the line. Look once (a
          // deleted game then shows as unknown), poll, and try the socket again only after a long wait.
          refusals += 1;
          connection = undefined;
          up = false;
          timers.clear(pinger);
          mine.socket.close();
          if (!polling) schedulePoll();
          check();
          reconnect = timers.set(
            () => {
              void connect();
            },
            Math.min(30 * 60_000, 60_000 * 2 ** Math.min(refusals - 1, 5)) * (0.5 + random() / 2)
          );
          return;
        }
        if (message.type === "pong" || message.gameId !== gameId) return;
        if (message.type === "watching") {
          // Only now is the connection known to be good.
          failures = 0;
          refusals = 0;
          if (owed) settle();
          else if (message.version !== held()) check();
        } else if (message.version > held()) check();
      },
      onOpen: () => {
        if (mine.socket === undefined || connection !== mine.socket) return;
        // Whatever happened while it was down is found by one look; a first, clean connection owes none.
        owed = everUp || failures > 0;
        up = true;
        polling = false;
        everUp = true;
        timers.clear(poll);
        mine.socket.send(JSON.stringify({ gameId, type: "watch" }));
        ping();
        if (owed) ackWait = timers.set(settle, 3000);
      }
    });
    connection = mine.socket;
  };

  function retry(): void {
    if (stopped) return;
    const wait = Math.min(30_000, 1000 * 2 ** Math.min(failures, 5)) * (0.5 + random() / 2);
    failures += 1;
    reconnect = timers.set(() => {
      void connect();
    }, wait);
  }

  schedulePoll();
  void connect();

  return {
    stop: () => {
      stopped = true;
      timers.clear(reconnect);
      timers.clear(poll);
      timers.clear(pinger);
      timers.clear(ackWait);
      const open = connection;
      connection = undefined;
      open?.close();
    }
  };
}
