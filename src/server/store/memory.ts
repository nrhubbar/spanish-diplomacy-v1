import type { GameId, GameRecord, PlayerId, TurnRecord } from "../../main/game/types";
import { nameKey } from "./names";
import {
  checkItem,
  checkTurns,
  checkVersion,
  decodeToken,
  encodeToken,
  expired,
  expiryFor,
  gzipMarker,
  joinRecord,
  listKey,
  pack,
  pageSize,
  playersOf,
  sized,
  splitRecord,
  summaryOf,
  unpack,
  type Parts
} from "./codec";
import type {
  AppendResult,
  Connection,
  CreateResult,
  Deadline,
  DeadlineChange,
  GameMeta,
  GameStore,
  GameSummary,
  Job,
  JsonValue,
  LoadOptions,
  NewStoredGame,
  Page,
  PageRequest,
  ReadItems,
  SaveResult,
  SetNameResult,
  StoredGame,
  StoredJob,
  StoredLogItem
} from "./port";
import { jobStaleMs, StoreError } from "./port";
import { connectionTtlSeconds, jobOf, jobItem, jobSortKey } from "./table";

type Sync = {
  [Method in keyof GameStore]: GameStore[Method] extends (...args: infer Args) => Promise<infer Result>
    ? (...args: Args) => Result
    : never;
};

interface Entry {
  expires: number;
  /** Each piece as the gzipped JSON the DynamoDB adapter keeps: a record that is not plain JSON, or too large, fails here as it would there, and the caller's object is never shared. */
  game: Uint8Array;
  meta: GameMeta;
  players: readonly PlayerId[];
  report: Uint8Array | undefined;
  turns: Uint8Array[];
  version: number;
}

/**
 * The store in memory, for unit tests and for `npm run dev:server`. It keeps the same pieces as
 * the DynamoDB adapter (game, report, one text per turn) and passes the same contract tests.
 */
export function createMemoryStore(): GameStore {
  const games = new Map<GameId, Entry>();
  const invites = new Map<string, GameId>();
  /** Display names: each player's own, and who holds each lowercased name. */
  const names = new Map<PlayerId, string>();
  const claims = new Map<string, PlayerId>();
  const connections = new Map<string, { readonly connection: Connection; readonly expires: number }>();
  const logs = new Map<string, StoredLogItem[]>();
  const deadlines = new Map<GameId, Deadline>();
  /** Job items by `<game>#<sort key>`, kept as the item DynamoDB would hold. */
  const jobs = new Map<string, StoredJob>();
  const jobKey = (job: Job): string => `${job.gameId}#${jobSortKey(job)}`;
  const putJob = (job: Job | undefined, now: number): void => {
    const kept = job === undefined ? undefined : jobOf(jobItem(job, now));
    if (job !== undefined && kept !== undefined) jobs.set(jobKey(job), kept);
  };

  const parse = (text: string): unknown => JSON.parse(text);
  const open = (body: Uint8Array): unknown => unpack(body, gzipMarker);
  const logKey = (gameId: GameId, channel: string): string => `${gameId}#${channel}`;
  const live = (gameId: GameId, now: number): Entry | undefined => {
    const entry = games.get(gameId);
    return entry === undefined || expired(entry.expires, now) ? undefined : entry;
  };

  function load(entry: Entry, options: LoadOptions): StoredGame {
    const parts: Parts = {
      game: open(entry.game) as Parts["game"],
      ...(entry.report === undefined ? {} : { report: open(entry.report) as NonNullable<Parts["report"]> })
    };
    const turns = options.turns === "all" ? entry.turns.map((turn) => open(turn) as TurnRecord) : [];
    return { meta: { ...entry.meta }, record: joinRecord(parts, turns), turnCount: entry.turns.length };
  }

  const setDeadline = (gameId: GameId, change: DeadlineChange | undefined): void => {
    if (change === "clear") deadlines.delete(gameId);
    else if (change !== undefined) deadlines.set(gameId, { ...change, gameId });
  };

  const turnTexts = (turns: readonly TurnRecord[]): Uint8Array[] =>
    turns.map((turn) => pack(turn, `Turn ${String(turn.turnNumber)}`));

  function pieces(record: GameRecord): { readonly game: Uint8Array; readonly report: Uint8Array | undefined } {
    const parts = splitRecord(record);
    return {
      game: pack(parts.game, "The game"),
      report: parts.report === undefined ? undefined : pack(parts.report, "The report")
    };
  }

  const sync: Sync = {
    addConnection(connection) {
      connections.set(connection.connectionId, {
        connection: { ...connection },
        expires: Math.floor(connection.connectedAt / 1000) + connectionTtlSeconds
      });
    },
    appendItem(gameId, item, now): AppendResult {
      checkItem(item.channel, item.sequence);
      const stored: StoredLogItem = {
        ...item,
        at: now,
        payload: parse(sized(JSON.stringify(item.payload), "The payload")) as JsonValue
      };
      const list = logs.get(logKey(gameId, item.channel)) ?? [];
      const existing = list.find((entry) => entry.sequence === item.sequence);
      if (existing !== undefined) return { existing: { ...existing }, ok: false, reason: "duplicate-sequence" };
      logs.set(
        logKey(gameId, item.channel),
        [...list, stored].sort((a, b) => a.sequence - b.sequence)
      );
      return { ok: true };
    },
    clearDeadline(gameId, turnNumber) {
      if (deadlines.get(gameId)?.turnNumber === turnNumber) deadlines.delete(gameId);
    },
    createGame(game: NewStoredGame, now): CreateResult {
      const { record } = game;
      if (games.has(record.gameId)) return { ok: false, reason: "game-exists" };
      if (invites.has(game.inviteCode)) return { ok: false, reason: "invite-code-taken" };
      games.set(record.gameId, {
        ...pieces(record),
        expires: expiryFor(now),
        meta: { createdAt: now, hostId: game.hostId, inviteCode: game.inviteCode, lastTurnAt: now },
        players: playersOf(record),
        turns: turnTexts(record.turns),
        version: record.version
      });
      invites.set(game.inviteCode, record.gameId);
      setDeadline(record.gameId, game.deadline);
      putJob(game.job, now);
      return { ok: true };
    },
    deleteGame: (gameId) => {
      purge(gameId);
    },
    deleteJob(job) {
      jobs.delete(jobKey(job));
    },
    dueDeadlines(now, limit) {
      return [...deadlines.values()]
        .filter((deadline) => deadline.at <= now)
        .sort((a, b) => a.at - b.at || a.gameId.localeCompare(b.gameId))
        .slice(0, limit);
    },
    expiresAt: (gameId) => games.get(gameId)?.expires,
    getDeadline: (gameId) => deadlines.get(gameId),
    getNames: (playerIds) =>
      Object.fromEntries(playerIds.flatMap((id) => (names.has(id) ? [[id, names.get(id)]] : []))) as Record<
        string,
        string
      >,
    listConnections: (gameId) =>
      [...connections.values()]
        .filter(({ connection }) => connection.gameId === gameId)
        .map(({ connection }) => connection),
    listJobs: (gameId) =>
      [...jobs.entries()]
        .filter(([key]) => key.startsWith(`${gameId}#`))
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([, job]) => ({ ...job })),
    listGames(playerId, now, request: PageRequest = {}): Page<GameSummary> {
      const size = pageSize(request.limit, 25, 100);
      const after = request.nextToken === undefined ? undefined : decodeToken(request.nextToken).key;
      const mine = [...games.entries()]
        .filter(([gameId, entry]) => entry.players.includes(playerId) && live(gameId, now) !== undefined)
        .map(([gameId, entry]) => ({ entry, key: listKey(entry.meta, gameId) }))
        .sort((a, b) => (a.key < b.key ? 1 : -1))
        .filter(({ key }) => after === undefined || key < after);
      const page = mine.slice(0, size);
      const last = page.at(-1);
      const items = page.map(({ entry }) =>
        summaryOf(open(entry.game) as GameRecord, entry.meta, playerId, entry.expires)
      );
      return mine.length > size && last !== undefined ? { items, nextToken: encodeToken(last.key) } : { items };
    },
    loadByInviteCode(inviteCode, options) {
      const gameId = invites.get(inviteCode);
      const entry = gameId === undefined ? undefined : live(gameId, options.now);
      return entry === undefined ? undefined : load(entry, options);
    },
    loadGame(gameId, options) {
      const entry = live(gameId, options.now);
      return entry === undefined ? undefined : load(entry, options);
    },
    loadTurn(gameId, turnNumber) {
      const text = games.get(gameId)?.turns[turnNumber - 1];
      return text === undefined ? undefined : (open(text) as TurnRecord);
    },
    loadTurns(gameId, request = {}) {
      const size = pageSize(request.limit, 25, 100);
      const from = request.from ?? 1;
      return (games.get(gameId)?.turns ?? [])
        .slice(Math.max(from, 1) - 1, Math.max(from, 1) - 1 + size)
        .map((turn) => open(turn) as TurnRecord);
    },
    purgeGame: (gameId, known) => {
      purge(gameId, known);
    },
    readItems(gameId, channel, request: ReadItems = {}): readonly StoredLogItem[] {
      checkItem(channel, request.after ?? 0);
      const list = logs.get(logKey(gameId, channel)) ?? [];
      const copy = (entry: StoredLogItem): StoredLogItem => ({
        ...entry,
        payload: parse(JSON.stringify(entry.payload)) as JsonValue
      });
      if (request.last !== undefined) {
        if (request.after !== undefined || request.limit !== undefined)
          throw new StoreError("bad-item", "`last` stands alone.");
        return list.slice(-pageSize(request.last, 1, 500)).map(copy);
      }
      const size = pageSize(request.limit, 100, 500);
      const after = request.after ?? -1;
      return list
        .filter((entry) => entry.sequence > after)
        .slice(0, size)
        .map(copy);
    },
    requestJob(job, now) {
      const key = jobKey(job);
      const held = jobs.get(key);
      if (held !== undefined && held.createdAt < now - jobStaleMs) jobs.delete(key);
      if (jobs.has(key)) return false;
      putJob(job, now);
      return true;
    },
    setName(playerId, name): SetNameResult {
      const key = nameKey(name);
      const holder = claims.get(key);
      if (holder !== undefined && holder !== playerId) return { ok: false, reason: "name-taken" };
      const old = names.get(playerId);
      if (old !== undefined && nameKey(old) !== key) claims.delete(nameKey(old));
      claims.set(key, playerId);
      names.set(playerId, name);
      return { ok: true };
    },
    removeConnection(connectionId) {
      connections.delete(connectionId);
    },
    saveGame(record, expectedVersion, now, change = {}): SaveResult {
      checkVersion(record, expectedVersion);
      const entry = live(record.gameId, now);
      if (entry === undefined) return { ok: false, reason: "unknown-game" };
      const newTurns = change.newTurns ?? [];
      if (entry.version !== expectedVersion) return { ok: false, reason: "version-conflict", current: entry.version };
      checkTurns(entry.turns.length, newTurns);
      const gained = newTurns.length > 0;
      games.set(record.gameId, {
        ...pieces(record),
        expires: gained ? expiryFor(now) : entry.expires,
        meta: gained ? { ...entry.meta, lastTurnAt: now } : entry.meta,
        players: playersOf(record),
        turns: [...entry.turns, ...turnTexts(newTurns)],
        version: record.version
      });
      setDeadline(record.gameId, change.deadline);
      putJob(change.job, now);
      return { ok: true };
    }
  };

  function purge(gameId: GameId, known?: { readonly inviteCode?: string }): void {
    const entry = games.get(gameId);
    const code = entry?.meta.inviteCode ?? known?.inviteCode;
    if (code !== undefined && invites.get(code) === gameId) invites.delete(code);
    games.delete(gameId);
    deadlines.delete(gameId);
    for (const key of [...jobs.keys()]) if (key.startsWith(`${gameId}#`)) jobs.delete(key);
    for (const key of [...logs.keys()]) if (key.startsWith(`${gameId}#`)) logs.delete(key);
    for (const [id, { connection }] of connections) if (connection.gameId === gameId) connections.delete(id);
  }

  // A refusal the caller caused (a bad channel, a payload too large) rejects, never throws before the promise.
  return Object.fromEntries(
    Object.entries(sync).map(([name, method]) => [
      name,
      (...args: unknown[]) =>
        new Promise((resolve) => {
          resolve((method as (...inner: unknown[]) => unknown)(...args));
        })
    ])
  ) as unknown as GameStore;
}
