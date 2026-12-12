import type {
  ClientCommand,
  GameClient,
  GameEvent,
  OnlineApi,
  OnlineGame,
  OnlineRefusal,
  OnlineResult
} from "../game/client";
import type { GameId, PlayerCommand } from "../game/types";
import type { AuthPort } from "./auth";
import "./words";
import { given, realTimers, type Core, type Held, type Timers } from "./core";
import { createDrafts } from "./drafts";
import { startLive } from "./live";
import { createLobby, gameOf } from "./lobby";
import { browserPage, type Page } from "./page";
import { untilReady } from "./ready";
import type { SocketFactory } from "./socket";
import { createTalk, type RemoteTalk } from "./talk";
import { createTransport, type TransportOptions } from "./transport";
import { createViewer } from "./view";
import { toOnlineGame } from "./wire";

/**
 * The `GameClient` over the API and the socket: the same port the local host fills, so the game's
 * screens play an online game without knowing it. Commands are sent and forgotten; what came of
 * them arrives as events (a new view, or why not). `online` holds what only online play needs.
 * The parts: the orders' autosave (`drafts.ts`), the view and its looks (`view.ts`), the turns
 * before (`history.ts`), the lobby (`lobby.ts`), and talk, treaties and advice (`talk.ts`).
 */

export interface RemoteClientOptions {
  readonly apiUrl: string;
  readonly auth: AuthPort;
  /** How long a burst of order changes waits before it is saved. */
  readonly debounceMs?: number;
  readonly fetch: typeof fetch;
  readonly makeSocket: SocketFactory;
  /** The time, in milliseconds. `Date.now` by default. */
  readonly now?: () => number;
  /** What the page tells us (hidden, visible, back online). The browser's by default. */
  readonly page?: Page;
  readonly pollMs?: number;
  readonly random?: () => number;
  readonly retry?: TransportOptions["retry"];
  readonly sleep?: TransportOptions["sleep"];
  readonly socketUrl?: string;
  /** Every wait the client makes (the debounce, a resend, the live poll). The browser's by default. */
  readonly timers?: Timers;
  readonly visible?: () => boolean;
}

export type { ChatRead, ChatSent } from "./talk";

export interface RemoteClient extends GameClient {
  readonly chat: RemoteTalk;
  /** Sends what is waiting to be saved, then stops watching. */
  readonly dispose: () => void;
  readonly online: OnlineApi;
}

type Listeners<T> = Set<(value: T) => void>;
const tell = <T>(listeners: Listeners<T>, value: T): void => {
  for (const listener of [...listeners]) listener(value);
};
const listen =
  <T>(listeners: Listeners<T>) =>
  (listener: (value: T) => void): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

export function createRemoteClient(options: RemoteClientOptions): RemoteClient {
  const { auth, debounceMs = 600, makeSocket, pollMs, socketUrl } = options;
  const page = options.page ?? browserPage();
  const visible = options.visible ?? page.visible;
  const random = options.random ?? Math.random;
  const timers = options.timers ?? realTimers;
  const transport = createTransport({
    apiUrl: options.apiUrl,
    auth,
    fetch: options.fetch,
    ...given({ random: options.random, retry: options.retry, sleep: options.sleep })
  });
  const listeners: Listeners<GameEvent> = new Set();
  const gameListeners: Listeners<OnlineGame> = new Set();
  const unsavedListeners: Listeners<boolean> = new Set();
  let held: Held | undefined;
  /** Rises whenever the open game is dropped or replaced: a reply asked for under an earlier one is not used. */
  let generation = 0;
  let chain: Promise<unknown> = Promise.resolve();
  let unsaved = false;

  const emit = (event: GameEvent): void => {
    tell(listeners, event);
  };
  const core: Core = {
    emit,
    enqueue: <T>(task: () => Promise<T>): Promise<T> => {
      const next = chain.then(task, task);
      chain = next.catch(() => undefined);
      return next;
    },
    held: () => held,
    now: options.now ?? Date.now,
    random,
    refuse: (refusal: OnlineRefusal, turnNumber?: number): void => {
      const reason = refusal.code === "game-stopped" ? (refusal.reason ?? held?.game.reason) : undefined;
      emit({
        kind: "refused",
        refusal: { ...refusal, online: true, ...(reason === undefined ? {} : { reason }) },
        ...(turnNumber === undefined ? {} : { turnNumber })
      });
    },
    setUnsaved: () => {
      const now = held !== undefined && [...held.drafts.values()].some((draft) => draft.dirty);
      if (now === unsaved) return;
      unsaved = now;
      tell(unsavedListeners, now);
    },
    timers,
    transport
  };
  const drafts = createDrafts(core, debounceMs, () => viewer);
  const viewer = createViewer(core, {
    notify: (game) => {
      tell(gameListeners, game);
    },
    resend: drafts.resend
  });
  const talk = createTalk(core, () => viewer);
  /** The waits for games being set up: closing the open game, or opening another, stops them. */
  const waits = new Set<() => void>();
  /** Waits for a game the server is still setting up: its socket push, or GetGame now and then. */
  const ready = (gameId: GameId): Promise<OnlineResult<OnlineGame>> => {
    const wait = untilReady(core, gameId, {
      live: (id, check) =>
        startLive({
          auth,
          check,
          gameId: id,
          // Nothing is held yet: the socket's first word about the game is worth a look.
          held: () => -1,
          makeSocket,
          ...given({ pollMs, random: options.random }),
          socketUrl,
          timers,
          visible
        })
    });
    waits.add(wait.stop);
    return wait.done.finally(() => waits.delete(wait.stop));
  };

  /** Drops the open game: sends what is waiting first, and leaves nothing running. */
  function stopWatching(): void {
    generation += 1;
    for (const stop of [...waits]) stop();
    const current = held;
    if (current === undefined) return;
    drafts.flushAll(current, false);
    current.live.stop();
    current.leavePage();
    held = undefined;
    core.setUnsaved();
  }

  async function endTurn(current: Held, command: Extract<PlayerCommand, { kind: "end-turn" }>): Promise<void> {
    if (held !== current) return;
    const kept = await drafts.saveForEndTurn(current, command);
    if (kept.kind === "failed") {
      await viewer.refused(kept.outcome, command.turnNumber);
      return;
    }
    if (kept.kind !== "saved") return;
    const { factionId, turnNumber } = command;
    const body = { factionId, gameId: current.game.gameId, revision: kept.revision, turnNumber };
    const stopped = await transport.call("StopSeat", body);
    if (!stopped.ok) {
      await viewer.refused(stopped, turnNumber);
      return;
    }
    // The turn may have resolved with this stop: the view comes from the turn as it now is.
    await viewer.adopt(current, gameOf(stopped.value), true);
  }

  async function openSeat(current: Held, command: Extract<PlayerCommand, { kind: "open" | "reopen" }>): Promise<void> {
    const { factionId, turnNumber } = command;
    const again =
      command.kind === "reopen"
        ? { reopen: true as const, ...(command.revision === undefined ? {} : { revision: command.revision }) }
        : {};
    const outcome = await transport.call("StartSeat", { factionId, gameId: current.game.gameId, turnNumber, ...again });
    if (!outcome.ok) {
      await viewer.refused(outcome, turnNumber);
      return;
    }
    current.opened = factionId;
    await viewer.adopt(current, gameOf(outcome.value), true);
  }

  async function pauseOrResume(current: Held, command: Extract<PlayerCommand, { kind: "pause" | "resume" }>) {
    const gameId = current.game.gameId;
    const outcome = await transport.call(command.kind === "pause" ? "StopGame" : "StartGame", { gameId });
    if (!outcome.ok) {
      await viewer.refused(outcome, command.turnNumber);
      return;
    }
    await viewer.adopt(current, gameOf(outcome.value), true);
  }

  async function play(gameId: GameId, command: PlayerCommand): Promise<void> {
    const current = held;
    if (current?.game.gameId !== gameId) {
      core.refuse({ code: "unknown-game" });
      return;
    }
    switch (command.kind) {
      // A save is a draft (`saveLater`), sent on its own timer.
      case "save-orders":
        return;
      case "end-turn":
        return endTurn(current, command);
      case "open":
      case "reopen":
        return openSeat(current, command);
      case "pause":
      case "resume":
        return pauseOrResume(current, command);
      case "draft-treaty":
      case "mark-treaty":
      case "abandon-treaty":
      case "end-agreement":
      case "war-case":
        return talk.treaty(current, command);
      case "chat-say":
      case "chat-ask":
      case "chat-open-group":
      case "chat-mute":
      case "chat-report":
        return talk.talkFrom(current, command);
    }
  }

  function sendGameCommand(gameId: GameId, command: PlayerCommand): void {
    const current = held?.game.gameId === gameId ? held : undefined;
    if (current !== undefined && command.kind === "save-orders") {
      drafts.saveLater(current, command);
      return;
    }
    // End Turn carries the newest orders: no older save may be queued after it.
    if (current !== undefined && command.kind === "end-turn") drafts.forget(current, command.factionId);
    void core.enqueue(() => play(gameId, command));
  }

  const send = (command: ClientCommand): void => {
    switch (command.kind) {
      case "create":
        // An online game is made in the lobby (`online.create`): this client does not take a local game's setup.
        core.refuse({ code: "unknown-action" });
        return;
      case "game":
        sendGameCommand(command.gameId, command.command);
        return;
      // The server keeps the clock and runs a turn nobody plans: asked, the client looks at what it did.
      case "advance":
      case "expire":
        void viewer.look();
        return;
      case "leave":
        if (held?.game.gameId === command.gameId) stopWatching();
    }
  };

  /** Starts watching a game: live updates, and what the page says (going, back online, shown again). */
  function watch(game: OnlineGame): Held {
    const current: Held = {
      confirmed: 0,
      drafts: new Map(),
      game,
      history: [],
      historyFor: "",
      leavePage: () => undefined,
      live: startLive({
        auth,
        check: () => {
          void viewer.look();
        },
        gameId: game.gameId,
        held: () => held?.game.version ?? 0,
        makeSocket,
        ...given({ pollMs, random: options.random }),
        socketUrl,
        timers,
        visible
      })
    };
    const offHidden = page.onHidden(() => {
      drafts.flushAll(current, true);
    });
    // The line is back: whatever waited is sent after this look, which tells us it is true.
    const offOnline = page.onOnline(() => {
      drafts.lineBack(current);
      void viewer.look();
    });
    const offVisible = page.onVisible(() => {
      void viewer.look();
    });
    current.leavePage = () => {
      offHidden();
      offOnline();
      offVisible();
    };
    return current;
  }

  async function open(gameId: GameId) {
    stopWatching();
    const mine = generation;
    const outcome = await transport.call("GetGame", { gameId });
    if (!outcome.ok) return { ok: false as const, refusal: outcome.refusal };
    if (outcome.value.game === undefined) return { ok: false as const, refusal: { code: "bad-response" as const } };
    let game = toOnlineGame(outcome.value.game);
    if (game.status === "STUCK") return { ok: false as const, refusal: { code: "game-stuck" as const } };
    // Still being set up (opened from the list a moment after it was made): wait until it is ready.
    if (game.status === "SETTING_UP") {
      const waited = await ready(gameId);
      if (!waited.ok) return waited;
      game = waited.value;
    }
    // Another open (or a close) came in while this was asked: this answer is not used, and nothing is left running for it.
    if (mine !== generation) return { ok: true as const, value: game };
    const current = watch(game);
    held = current;
    await viewer.adopt(current, game, true);
    return { ok: true as const, value: current.game };
  }

  return {
    advise: talk.advise,
    chat: talk.chat,
    dispose: stopWatching,
    online: {
      ...createLobby(core, () => viewer, stopWatching, ready),
      close: stopWatching,
      hasUnsaved: () => unsaved,
      open,
      subscribeGame: listen(gameListeners),
      subscribeUnsaved: listen(unsavedListeners)
    },
    send,
    subscribe: listen(listeners)
  };
}
