import type { FactionId } from "../engine/types";
import type { GameEvent, OnlineGame, OnlineRefusal } from "../game/client";
import type { PlayerView, TurnSeen } from "../game/types";
import type { Draft } from "./drafts";
import type { Live } from "./live";
import type { Transport } from "./transport";

/**
 * What the parts of the online client share: the open game, the line to the server, the clock and
 * timers (injected, so a test runs time by hand), and the ways to tell the screens.
 */

export interface Timers {
  readonly clear: (id: unknown) => void;
  readonly set: (run: () => void, ms: number) => unknown;
}

/** The browser's own timers, looked up at each call (so a test's fake timers are the ones used). */
export const realTimers: Timers = {
  clear: (id) => {
    clearTimeout(id as ReturnType<typeof setTimeout>);
  },
  set: (run, ms) => setTimeout(run, ms)
};

/** The game that is open: what the server last said of it, and what this client still has to send. */
export interface Held {
  /** The newest revision of this player's orders the server has said it holds. */
  confirmed: number;
  drafts: Map<string, Draft>;
  game: OnlineGame;
  history: readonly TurnSeen[];
  /** Whose history `history` is (the seat it was read as). */
  historyFor: string;
  leavePage: () => void;
  live: Live;
  /** The seat the player opened, when they hold several. */
  opened?: FactionId;
  view?: PlayerView;
}

export interface Core {
  readonly emit: (event: GameEvent) => void;
  /** Runs mutations one after another, so End Turn never overtakes the save before it. */
  readonly enqueue: <T>(task: () => Promise<T>) => Promise<T>;
  /** The open game, if any. A part that awaited checks it is still the same before it acts. */
  readonly held: () => Held | undefined;
  readonly now: () => number;
  readonly random: () => number;
  /** Tells the screens a command was refused, in an online game's words. */
  readonly refuse: (refusal: OnlineRefusal, turnNumber?: number) => void;
  /** Says again whether anything waits to be sent. */
  readonly setUnsaved: () => void;
  readonly timers: Timers;
  readonly transport: Transport;
}

/** Failures of the moment: a poll or the next message will try again, so a background look says nothing. */
export const quiet: ReadonlySet<string> = new Set(["busy", "network", "bad-response", "internal"]);

/** The options that were given: an absent one is left out, not passed as undefined. */
export const given = <T extends object>(options: T): { [K in keyof T]?: Exclude<T[K], undefined> } =>
  Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined)) as {
    [K in keyof T]?: Exclude<T[K], undefined>;
  };

/** The seat this player sees the game as: their only one, or the one they opened. */
export function viewerOf(game: OnlineGame, opened: FactionId | undefined): FactionId | undefined {
  const mine = game.seats.filter((seat) => seat.mine).map((seat) => seat.factionId);
  return mine.length === 1 ? mine[0] : mine.find((id) => id === opened);
}

/** The faction named in a request: only when one person holds several seats. */
export function named(game: OnlineGame, opened: FactionId | undefined): { factionId?: FactionId } {
  const viewer = viewerOf(game, opened);
  return game.seats.filter((seat) => seat.mine).length > 1 && viewer !== undefined ? { factionId: viewer } : {};
}
