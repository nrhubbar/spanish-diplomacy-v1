import type { GameId, GameRecord, PlayerId, TurnRecord } from "../../main/game/types";

/**
 * The game store: where a server keeps games between calls. The game service is pure and holds
 * nothing, so every action loads a record, runs the service on it and saves the result here. Two
 * adapters implement this port with the same behavior (one contract suite runs against both):
 * `memory.ts` for tests and `npm run dev:server`, `platform/cloud/dynamoStore.ts` for DynamoDB.
 *
 * Rules every adapter keeps:
 * - A record is saved only against the version it was loaded at, and only as the next one:
 *   `saveGame(record, expectedVersion)` needs `record.version === expectedVersion + 1`. Two
 *   writers that loaded the same version cannot both win: the second is refused, not merged.
 * - History is optional. `loadGame(id, { turns: "none" })` returns the game without its turns, so
 *   saving orders, ending a turn or joining never reads or writes history. New turns are handed to
 *   `saveGame` explicitly (`change.newTurns`); `record.turns` is ignored by a save.
 * - Entropy (`planningEntropy`, `TurnRecord.entropy`) is kept in server-side items. It comes back
 *   to the service in a loaded record or turn, and `playerView` never copies it. Nothing else the
 *   store returns (summaries, connections, entries) holds any.
 * - Times are milliseconds since the epoch and are passed in: the store reads no clock. A game
 *   whose expiry is not after `now` is gone: loads and lists skip it.
 */

/** Anything JSON can hold. Chat lines and treaty drafts are stored as it, never inspected. */
export type JsonValue = string | number | boolean | null | readonly JsonValue[] | { readonly [key: string]: JsonValue };

/** What the store keeps about a game besides the record the service plays. */
export interface GameMeta {
  readonly createdAt: number;
  readonly hostId: PlayerId;
  /** Whoever holds the code may find the game (and join it, if the API lets them). Unique across games. */
  readonly inviteCode: string;
  /** When the game last gained a turn (or was made). The 90-day retention counts from here. */
  readonly lastTurnAt: number;
}

export interface StoredGame {
  readonly meta: GameMeta;
  /** With `turns: "none"`, `record.turns` is empty: use `turnCount`, and `loadTurns` for history. */
  readonly record: GameRecord;
  /** How many turns are stored, whichever way the game was loaded. */
  readonly turnCount: number;
}

export interface LoadOptions {
  readonly now: number;
  readonly turns: "all" | "none";
}

/** One row of a player's list of games. Built from the record, so it carries no entropy. */
export interface GameSummary {
  readonly createdAt: number;
  /** When the store drops the game, in seconds since the epoch. */
  readonly expiresAt: number;
  /** The factions this player holds. */
  readonly factions: readonly string[];
  readonly gameId: GameId;
  readonly hostId: PlayerId;
  readonly inviteCode: string;
  readonly lastTurnAt: number;
  readonly scenarioId: string;
  readonly scenarioVersion: string;
  readonly status: GameRecord["status"];
  readonly timerMinutes: number;
  readonly turnNumber: number;
}

export interface Page<Item> {
  readonly items: readonly Item[];
  /** Pass back to read the next page; absent on the last. Opaque, and bound to the caller. */
  readonly nextToken?: string;
}

export interface PageRequest {
  /** 1 to 100; 25 when absent. */
  readonly limit?: number;
  readonly nextToken?: string;
}

export interface NewStoredGame {
  readonly deadline?: DeadlineChange;
  readonly hostId: PlayerId;
  readonly inviteCode: string;
  /** Work to ask for in the same step (a new game's setup). */
  readonly job?: Job;
  readonly record: GameRecord;
}

/**
 * Work the data store asks for. The APIs never run it: they write its JOB item (`GAME#<id>` /
 * `JOB#setup` or `JOB#resolve#<turn>`), the table's stream sees the item arrive, and a worker runs it
 * (`src/server/worker/`), then deletes the item. Only these fields are kept: never entropy, seats or orders.
 */
export type Job =
  | { readonly gameId: GameId; readonly kind: "setup" }
  | { readonly gameId: GameId; readonly kind: "resolve"; readonly turnNumber: number };

/** A JOB item as stored: the job and when it was asked for. */
/**
 * How old a job's item must be before asking again replaces it: longer than the job state
 * machine's worst run (its tries and waits, then its fail step), so a job still at work is never
 * started twice by the sweep.
 */
export const jobStaleMs = 15 * 60_000;

export type StoredJob = Job & { readonly createdAt: number };

/** `contention`: other transactions kept touching the game; the store retried and gave up. Try the whole request again; it is not a lost update. */
export type CreateResult =
  { readonly ok: true } | { readonly ok: false; readonly reason: "contention" | "game-exists" | "invite-code-taken" };

/** `name-taken`: another player holds the name, ignoring case. `contention`: other writes kept touching it; try again. */
export type SetNameResult =
  { readonly ok: true } | { readonly ok: false; readonly reason: "contention" | "name-taken" };

export type SaveResult =
  | { readonly ok: true }
  /** Someone saved first: `current` is the stored version. Load again and redo the command. */
  | { readonly ok: false; readonly reason: "version-conflict"; readonly current: number }
  | { readonly ok: false; readonly reason: "contention" }
  | { readonly ok: false; readonly reason: "unknown-game" };

/** What a save may change besides the record, in the same step. */
export interface SaveChange {
  /** Set the game's deadline (replacing any), or `"clear"` it. Absent leaves it alone. */
  readonly deadline?: DeadlineChange;
  /** Work to ask for in the same step: its JOB item is written with the save. */
  readonly job?: Job;
  /** Turns that resolved with this save, in order: their numbers must follow `turnCount` by one. */
  readonly newTurns?: readonly TurnRecord[];
}

export type DeadlineChange = { readonly at: number; readonly turnNumber: number } | "clear";

/** A WebSocket connection of a person watching a game. Expires by itself if never removed. */
export interface Connection {
  readonly connectedAt: number;
  readonly connectionId: string;
  readonly gameId: GameId;
  readonly playerId: PlayerId;
}

/**
 * One entry of an append-only log kept for a game: a chat line, a treaty draft, a mark. The store
 * knows only its channel, its place in that channel and an opaque payload; the diplomacy cards
 * decide the payload. Entries are never changed or removed one by one.
 */
export interface LogItem {
  /**
   * Lower-case words and digits with dashes, at most 100 characters. Name a channel by what it
   * serves, with faction ids where it is a seat's or a pair's: "chat", "chat-republic-north",
   * "drafts-republic-north", "marks".
   */
  readonly channel: string;
  /** The entry's place in its channel: a whole number from 0 up. A channel holds each place once. */
  readonly sequence: number;
  readonly payload: JsonValue;
}

export interface StoredLogItem extends LogItem {
  readonly at: number;
}

/**
 * `duplicate-sequence` returns the entry already there, so a retry can tell "mine landed" (same
 * payload) from "someone else took that place": read the tail, take the next place, try again.
 */
export type AppendResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly existing: StoredLogItem; readonly reason: "duplicate-sequence" };

export interface ReadItems {
  /** Only entries after this place. */
  readonly after?: number;
  /** The last this many entries instead, still in sequence order. The way to find the next place; not with `after` or `limit`. */
  readonly last?: number;
  /** 1 to 500; 100 when absent. */
  readonly limit?: number;
}

/** When the scheduler should wake the turn service for a game. One per game: setting another replaces it. */
export interface Deadline {
  readonly at: number;
  readonly gameId: GameId;
  readonly turnNumber: number;
}

/** A refused request that is the caller's mistake (a bad token, a bad channel name, a payload too large to keep). */
export class StoreError extends Error {
  readonly code: "bad-item" | "bad-token" | "bad-version" | "too-large";
  constructor(code: StoreError["code"], message: string) {
    super(message);
    this.code = code;
    this.name = "StoreError";
  }
}

export interface GameStore {
  /** Keeps one connection for a game. Adding the same id again replaces it. */
  addConnection(connection: Connection): Promise<void>;
  /**
   * Adds one entry to a game's channel, in one write that touches nothing else, so it never
   * contends with a save of the game. The game is not checked: an entry for a game deleted a
   * moment ago is left behind, and a purge removes it with the rest. Entries live as long as the game.
   *
   * Places are the caller's. The simple way to take the next: `readItems(.., { last: 1 })`, add
   * one, append; on `duplicate-sequence` read the tail again. Correct under any number of writers.
   */
  appendItem(gameId: GameId, item: LogItem, now: number): Promise<AppendResult>;
  /** Forgets the game's deadline, only if it is still the one for `turnNumber`: a late clear for an old turn cannot delete a newer deadline. */
  clearDeadline(gameId: GameId, turnNumber: number): Promise<void>;
  /** Makes a game, its seats' memberships, its invite code and its deadline in one step. */
  createGame(game: NewStoredGame, now: number): Promise<CreateResult>;
  /** `purgeGame` for a game the caller knows. */
  deleteGame(gameId: GameId): Promise<void>;
  /** Forgets a job's item (its work is done). Finding none is fine. */
  deleteJob(job: Job): Promise<void>;
  /** The deadlines that have passed by `now`, earliest first. */
  dueDeadlines(now: number, limit: number): Promise<readonly Deadline[]>;
  /** When the store will drop the game, in seconds since the epoch; `undefined` for no such game. */
  expiresAt(gameId: GameId): Promise<number | undefined>;
  getDeadline(gameId: GameId): Promise<Deadline | undefined>;
  /** The games a player holds a seat in, newest first, skipping expired ones. Lists may lag a write by a moment on DynamoDB. */
  listGames(playerId: PlayerId, now: number, page?: PageRequest): Promise<Page<GameSummary>>;
  /** The display names of these players, for those who have set one (others are absent). */
  getNames(playerIds: readonly PlayerId[]): Promise<Readonly<Record<string, string>>>;
  /** A game's connections, in no order. */
  listConnections(gameId: GameId): Promise<readonly Connection[]>;
  /** A game's JOB items (work asked for and not yet done), in key order. */
  listJobs(gameId: GameId): Promise<readonly StoredJob[]>;
  loadByInviteCode(inviteCode: string, options: LoadOptions): Promise<StoredGame | undefined>;
  loadGame(gameId: GameId, options: LoadOptions): Promise<StoredGame | undefined>;
  /** One resolved turn, with its entropy, for replay. */
  loadTurn(gameId: GameId, turnNumber: number): Promise<TurnRecord | undefined>;
  /**
   * Resolved turns in order, `limit` (1 to 100, 25 when absent) from turn `from` (1 when absent),
   * entropy included: filter them through `outcomesSeen` before any player sees one.
   */
  loadTurns(
    gameId: GameId,
    request?: { readonly from?: number; readonly limit?: number }
  ): Promise<readonly TurnRecord[]>;
  /**
   * Removes the game and everything kept for it (turns, entries, connections, deadline, invite
   * code), the game's own item last, so a purge that stops half way is repeated safely. The
   * schedule or stream that sees a game expire calls it; `known.inviteCode` is for a game whose
   * item is already gone (read from the stream's old image).
   */
  purgeGame(gameId: GameId, known?: { readonly inviteCode?: string }): Promise<void>;
  /** A game's entries in one channel, in sequence order. */
  readItems(gameId: GameId, channel: string, request?: ReadItems): Promise<readonly StoredLogItem[]>;
  /**
   * Asks for a job on its own (the sweep, for a turn whose deadline has passed; a repeated End
   * Turn). An item older than `jobStaleMs` (left behind: no run lasts that long) is removed first;
   * then the item is written only if there is none, so the stream sees an INSERT exactly when a new
   * run is wanted, and a job still running or retrying is not started a second time. Answers
   * whether it wrote the item (`false`: one is there, its run under way). Running a job twice is
   * safe all the same: every job is idempotent.
   */
  requestJob(job: Job, now: number): Promise<boolean>;
  /**
   * Gives a player a display name, unique ignoring case (`name` is already checked against the rules).
   * One step: the name's own item is written only where no other player holds it, and the old
   * name's item is removed, so a name is never held twice and a freed name is free at once.
   * The same name again, or a change of case only, succeeds.
   */
  setName(playerId: PlayerId, name: string, now: number): Promise<SetNameResult>;
  /** Forgets a connection by its id alone, which is all a socket's disconnect knows. */
  removeConnection(connectionId: string): Promise<void>;
  /**
   * Replaces the stored record, if the stored version is `expectedVersion` and
   * `record.version === expectedVersion + 1` (anything else throws `StoreError "bad-version"`).
   * `change.newTurns` are written as items of their own, with the deadline change, in the same
   * step; memberships follow the record's seats; and a save that gained turns moves the expiry to
   * 90 days from `now`. Contention with another writer is retried inside; if it persists the
   * answer is `contention`, never `version-conflict`.
   */
  saveGame(record: GameRecord, expectedVersion: number, now: number, change?: SaveChange): Promise<SaveResult>;
}
