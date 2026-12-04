import { ConditionalCheckFailedException, TransactionCanceledException } from "@aws-sdk/client-dynamodb";
import { BatchWriteCommand, DeleteCommand, type DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import type { GameId, GameRecord, PlayerId, TurnRecord } from "../../../main/game/types";
import { checkItem, checkTurns, checkVersion, decodeToken, encodeToken, expired, expiryFor, gzipMarker, joinRecord, listKey, pack, pad, pageSize, playersOf, sized, splitRecord, summaryOf, unpack, type GameBody, type Parts } from "../../store/codec";
import type { AppendResult, Connection, CreateResult, Deadline, DeadlineChange, GameMeta, GameStore, GameSummary, LoadOptions, NewStoredGame, Page, PageRequest, ReadItems, SaveChange, SaveResult, StoredGame, StoredLogItem } from "../../store/port";
import { StoreError } from "../../store/port";
import { connectionTtlSeconds, deadlineIndex, gameIndex, keys } from "../../store/table";

export interface DynamoStoreOptions {
  readonly client: DynamoDBDocumentClient;
  /** Random number in [0, 1) for the retry jitter. Tests pin it. */
  readonly random?: () => number;
  /** Waits between retries of a contended write. Tests make it instant. */
  readonly sleep?: (ms: number) => Promise<void>;
  readonly tableName: string;
}

type Row = Readonly<Record<string, unknown>>;
type Write = NonNullable<ConstructorParameters<typeof TransactWriteCommand>[0]["TransactItems"]>[number];

/** What a save needs to know about the stored game, without reading its body. */
interface Stored {
  readonly createdAt: number;
  readonly hostId: PlayerId;
  readonly inviteCode: string;
  readonly lastTurnAt: number;
  readonly players: readonly string[];
  readonly stamp: string;
  readonly turnCount: number;
  readonly ttl: number;
  readonly version: number;
}

const storedAttributes = ["createdAt", "hostId", "inviteCode", "lastTurnAt", "players", "stamp", "turnCount", "ttl", "version"];
/** `ttl` and `version` are DynamoDB words, so every attribute is named through a placeholder. */
const named = (names: readonly string[]): { readonly names: Record<string, string>; readonly projection: string } => ({
  names: Object.fromEntries(names.map((name) => [`#${name}`, name])),
  projection: names.map((name) => `#${name}`).join(", ")
});

const num = (row: Row, name: string): number => row[name] as number;
const text = (row: Row, name: string): string => row[name] as string;
/** A game, report or turn row: gzip with its marker, or the plain JSON text an earlier build wrote. Chat entries stay plain. */
const bodyOf = (row: Row): unknown => unpack(row["body"] as string | Uint8Array, row["enc"] as string | undefined);

const storedFrom = (row: Row): Stored => ({
  createdAt: num(row, "createdAt"),
  hostId: text(row, "hostId") as PlayerId,
  inviteCode: text(row, "inviteCode"),
  lastTurnAt: num(row, "lastTurnAt"),
  players: row["players"] as readonly string[],
  stamp: text(row, "stamp"),
  turnCount: num(row, "turnCount"),
  ttl: num(row, "ttl"),
  version: num(row, "version")
});

const versionsOf = (record: GameRecord) => ({ recordSchemaVersion: record.schemaVersion as number, rulesVersion: record.rulesVersion, scenarioVersion: record.scenarioVersion });

/** What the members' rows say, so a save rewrites them only when it changes one of them. */
const stampOf = (record: GameRecord, meta: GameMeta): string => JSON.stringify([record.status, record.state.turnNumber, meta.lastTurnAt, record.seats]);

const attempts = 4;
const backoffMs = 25;

/**
 * The store on DynamoDB, one table (see `table.ts`). Every change that spans items (a save with
 * a new turn, a new game) is one transaction, so a game is never half written, and every change
 * to an existing game states the version it expects. A racing writer is refused by a condition,
 * never merged. Only the GAME item carries the game's expiry; GAME, TURN and REPORT items have no
 * index keys, so no index ever copies a large item.
 */
export function createDynamoStore({ client, random = Math.random, sleep = (ms) => new Promise((done) => setTimeout(done, ms)), tableName }: DynamoStoreOptions): GameStore {
  const send = client.send.bind(client) as (command: unknown) => Promise<{ readonly Item?: Row; readonly Items?: readonly Row[]; readonly LastEvaluatedKey?: Row; readonly UnprocessedItems?: Record<string, unknown[]> }>;
  const getRow = async (key: Row, names?: readonly string[]): Promise<Row | undefined> => {
    const projection = names === undefined ? undefined : named(names);
    const result = await send(new GetCommand({ ConsistentRead: true, Key: key, TableName: tableName, ...(projection === undefined ? {} : { ExpressionAttributeNames: projection.names, ProjectionExpression: projection.projection }) }));
    return result.Item;
  };
  /** Every row a key condition matches, across pages, or the first `upTo`. */
  async function queryAll(input: Omit<ConstructorParameters<typeof QueryCommand>[0], "TableName">, upTo = Infinity): Promise<readonly Row[]> {
    const rows: Row[] = [];
    let start: Row | undefined;
    do {
      const page = await send(new QueryCommand({ ...input, ...(start === undefined ? {} : { ExclusiveStartKey: start }), TableName: tableName }));
      rows.push(...(page.Items ?? []));
      start = rows.length >= upTo ? undefined : page.LastEvaluatedKey;
    } while (start !== undefined);
    return rows.slice(0, upTo);
  }
  const inGame = (gameId: GameId) => ({ ExpressionAttributeValues: { ":pk": `GAME#${gameId}` }, KeyConditionExpression: "PK = :pk" });

  /** Runs writes as one step: a plain conditional put for one, a transaction for several. Retries contention with jitter. */
  async function commit(writes: Write[]): Promise<{ readonly ok: true } | { readonly conditions: readonly boolean[]; readonly ok: false } | { readonly contention: true }> {
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      try {
        const [only] = writes;
        if (writes.length === 1 && only?.Put !== undefined) await send(new PutCommand(only.Put));
        else await send(new TransactWriteCommand({ TransactItems: writes }));
        return { ok: true };
      } catch (error) {
        if (error instanceof ConditionalCheckFailedException) return { conditions: [true], ok: false };
        if (!(error instanceof TransactionCanceledException)) throw error;
        const codes = (error.CancellationReasons ?? []).map((reason) => reason.Code);
        // A failed condition is a refusal; a conflict is only two transactions meeting, so wait and try again.
        if (codes.includes("ConditionalCheckFailed")) return { conditions: codes.map((code) => code === "ConditionalCheckFailed"), ok: false };
        if (!codes.includes("TransactionConflict")) throw error;
        await sleep(backoffMs * 2 ** attempt * (0.5 + random()));
      }
    }
    return { contention: true };
  }

  const deadlineWrite = (gameId: GameId, change: DeadlineChange): Write =>
    change === "clear"
      ? { Delete: { Key: keys.deadline(gameId), TableName: tableName } }
      : { Put: { Item: { ...keys.deadline(gameId), at: change.at, gameId, GSI2PK: "DEADLINE", GSI2SK: keys.deadlineSort(change.at, gameId), turnNumber: change.turnNumber }, TableName: tableName } };

  /** The writes that make `record` the stored game, given what is stored now (nothing, for a new game). */
  function writesFor(record: GameRecord, meta: GameMeta, previous: Stored | undefined, ttl: number, change: SaveChange): Write[] {
    const parts = splitRecord(record);
    const newTurns = change.newTurns ?? [];
    const gained = newTurns.length > 0;
    const turnCount = (previous?.turnCount ?? 0) + newTurns.length;
    const versions = versionsOf(record);
    const players = playersOf(record);
    const stamp = stampOf(record, meta);
    const writes: Write[] = [{
      Put: {
        ConditionExpression: previous === undefined ? "attribute_not_exists(PK)" : "#version = :expected",
        ...(previous === undefined ? {} : { ExpressionAttributeNames: { "#version": "version" }, ExpressionAttributeValues: { ":expected": previous.version } }),
        Item: {
          ...keys.game(record.gameId), ...versions, ...meta, body: pack(parts.game, "The game"), enc: gzipMarker, players, scenarioId: record.scenarioId, stamp,
          status: record.status, ttl, turnCount, turnNumber: record.state.turnNumber, version: record.version
        },
        TableName: tableName
      }
    }];
    for (const turn of newTurns) {
      writes.push({ Put: { ConditionExpression: "attribute_not_exists(PK)", Item: { ...keys.turn(record.gameId, turn.turnNumber), ...versions, body: pack(turn, `Turn ${String(turn.turnNumber)}`), enc: gzipMarker, turnNumber: turn.turnNumber }, TableName: tableName } });
    }
    if (gained) {
      writes.push(parts.report === undefined
        ? { Delete: { Key: keys.report(record.gameId), TableName: tableName } }
        : { Put: { Item: { ...keys.report(record.gameId), ...versions, body: pack(parts.report, "The report"), enc: gzipMarker, turnCount }, TableName: tableName } });
    }
    // Rows of "my games": written for a new member, rewritten when what they show changed, dropped with the seat.
    const rewrite = previous === undefined || previous.stamp !== stamp;
    for (const player of players) {
      if (rewrite || !previous.players.includes(player)) writes.push({ Put: { Item: { ...keys.member(record.gameId, player), GSI1PK: keys.playerIndex(player), GSI1SK: listKey(meta, record.gameId), summary: summaryOf(record, meta, player, ttl) }, TableName: tableName } });
    }
    for (const player of previous?.players ?? []) if (!players.includes(player as PlayerId)) writes.push({ Delete: { Key: keys.member(record.gameId, player), TableName: tableName } });
    if (change.deadline !== undefined) writes.push(deadlineWrite(record.gameId, change.deadline));
    if (writes.length > 100) throw new StoreError("too-large", "A save may change at most 100 items.");
    return writes;
  }

  /** Reads a game's pieces and checks they are of one commit: a save landing between the reads shows as a count that disagrees. */
  async function load(gameId: GameId, options: LoadOptions): Promise<StoredGame | undefined> {
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const row = await getRow(keys.game(gameId));
      if (row === undefined || expired(num(row, "ttl"), options.now)) return undefined;
      const turnCount = num(row, "turnCount");
      const reportRow = turnCount === 0 ? undefined : await getRow(keys.report(gameId));
      if (turnCount > 0 && reportRow !== undefined && num(reportRow, "turnCount") !== turnCount) continue;
      const turns = options.turns === "all" && turnCount > 0 ? await turnRows(gameId, turnCount) : [];
      if (options.turns === "all" && turns.length !== turnCount) continue;
      const parts: Parts = { game: bodyOf(row) as GameBody, ...(reportRow === undefined ? {} : { report: bodyOf(reportRow) as NonNullable<Parts["report"]> }) };
      return { meta: { createdAt: num(row, "createdAt"), hostId: text(row, "hostId") as PlayerId, inviteCode: text(row, "inviteCode"), lastTurnAt: num(row, "lastTurnAt") }, record: joinRecord(parts, turns.map((turn) => bodyOf(turn) as TurnRecord)), turnCount };
    }
    // The pieces never agreed: a game with turns missing is not a game we can play.
    return undefined;
  }

  const turnRows = (gameId: GameId, upTo: number, from = 1): Promise<readonly Row[]> =>
    queryAll({ ConsistentRead: true, ExpressionAttributeValues: { ":pk": `GAME#${gameId}`, ":from": keys.turn(gameId, from).SK, ":to": keys.turn(gameId, 99_999).SK }, KeyConditionExpression: "PK = :pk AND SK BETWEEN :from AND :to", Limit: upTo }, upTo);

  async function purge(gameId: GameId, known?: { readonly inviteCode?: string }): Promise<void> {
    const row = await getRow(keys.game(gameId), ["inviteCode"]);
    const code = row === undefined ? known?.inviteCode : text(row, "inviteCode");
    if (code !== undefined) {
      // Only if the code still names this game: it may have been freed and taken by another.
      await send(new DeleteCommand({ ConditionExpression: "gameId = :game", ExpressionAttributeValues: { ":game": gameId }, Key: keys.invite(code), TableName: tableName })).catch((error: unknown) => {
        if (!(error instanceof ConditionalCheckFailedException)) throw error;
      });
    }
    const rows = await queryAll({ ...inGame(gameId), ConsistentRead: true, ExpressionAttributeNames: { "#SK": "SK" }, ProjectionExpression: "PK, #SK" });
    // The game's own item goes last, so a purge that stops half way can be repeated from its stream record.
    const sorted = [...rows.filter((entry) => entry["SK"] !== "GAME"), ...rows.filter((entry) => entry["SK"] === "GAME")];
    for (let start = 0; start < sorted.length; start += 25) {
      let requests: unknown[] = sorted.slice(start, start + 25).map((entry) => ({ DeleteRequest: { Key: { PK: entry["PK"], SK: entry["SK"] } } }));
      for (let tries = 0; requests.length > 0; tries += 1) {
        if (tries === 5) throw new Error("DynamoDB would not take the deletes.");
        const done = await send(new BatchWriteCommand({ RequestItems: { [tableName]: requests as never } }));
        requests = done.UnprocessedItems?.[tableName] ?? [];
      }
    }
  }

  const connectionFrom = (row: Row): Connection => ({ connectedAt: num(row, "connectedAt"), connectionId: text(row, "connectionId"), gameId: text(row, "gameId") as GameId, playerId: text(row, "playerId") as PlayerId });
  const deadlineFrom = (row: Row): Deadline => ({ at: num(row, "at"), gameId: text(row, "gameId") as GameId, turnNumber: num(row, "turnNumber") });
  const itemFrom = (row: Row): StoredLogItem => ({ at: num(row, "at"), channel: text(row, "channel"), payload: bodyOf(row) as StoredLogItem["payload"], sequence: num(row, "sequence") });

  return {
    async addConnection(connection) {
      await send(new PutCommand({ Item: { ...keys.connection(connection.gameId, connection.connectionId), ...connection, GSI1PK: keys.connectionIndex(connection.connectionId), GSI1SK: `GAME#${connection.gameId}`, ttl: Math.floor(connection.connectedAt / 1000) + connectionTtlSeconds }, TableName: tableName }));
    },
    async appendItem(gameId, item, now): Promise<AppendResult> {
      checkItem(item.channel, item.sequence);
      const key = keys.item(gameId, item.channel, item.sequence);
      const body = sized(JSON.stringify(item.payload), "The payload");
      for (let tries = 0; tries < 3; tries += 1) {
        try {
          await send(new PutCommand({ ConditionExpression: "attribute_not_exists(PK)", Item: { ...key, at: now, body, channel: item.channel, sequence: item.sequence }, TableName: tableName }));
          return { ok: true };
        } catch (error) {
          if (!(error instanceof ConditionalCheckFailedException)) throw error;
          const existing = await getRow(key);
          if (existing !== undefined) return { existing: itemFrom(existing), ok: false, reason: "duplicate-sequence" };
        }
      }
      throw new Error("An entry kept appearing and vanishing.");
    },
    async clearDeadline(gameId, turnNumber) {
      await send(new DeleteCommand({ ConditionExpression: "turnNumber = :turn", ExpressionAttributeValues: { ":turn": turnNumber }, Key: keys.deadline(gameId), TableName: tableName })).catch((error: unknown) => {
        if (!(error instanceof ConditionalCheckFailedException)) throw error;
      });
    },
    async createGame(game: NewStoredGame, now): Promise<CreateResult> {
      const { record } = game;
      const meta: GameMeta = { createdAt: now, hostId: game.hostId, inviteCode: game.inviteCode, lastTurnAt: now };
      const writes = writesFor(record, meta, undefined, expiryFor(now), { newTurns: record.turns, ...(game.deadline === undefined ? {} : { deadline: game.deadline }) });
      writes.push({ Put: { ConditionExpression: "attribute_not_exists(PK)", Item: { ...keys.invite(game.inviteCode), gameId: record.gameId }, TableName: tableName } });
      const result = await commit(writes);
      if ("contention" in result) return { ok: false, reason: "contention" };
      return result.ok ? result : { ok: false, reason: result.conditions[0] === true ? "game-exists" : "invite-code-taken" };
    },
    deleteGame: (gameId) => purge(gameId),
    async dueDeadlines(now, limit) {
      const page = await send(new QueryCommand({ ExpressionAttributeValues: { ":pk": "DEADLINE", ":to": pad(now + 1, 15) }, IndexName: deadlineIndex, KeyConditionExpression: "GSI2PK = :pk AND GSI2SK < :to", Limit: limit, TableName: tableName }));
      return (page.Items ?? []).map(deadlineFrom);
    },
    async expiresAt(gameId) {
      const row = await getRow(keys.game(gameId), ["ttl"]);
      return row === undefined ? undefined : num(row, "ttl");
    },
    async getDeadline(gameId) {
      const row = await getRow(keys.deadline(gameId));
      return row === undefined ? undefined : deadlineFrom(row);
    },
    async listConnections(gameId) {
      const rows = await queryAll({ ConsistentRead: true, ExpressionAttributeValues: { ":pk": `GAME#${gameId}`, ":sk": "CONN#" }, KeyConditionExpression: "PK = :pk AND begins_with(SK, :sk)" });
      return rows.map(connectionFrom);
    },
    async listGames(playerId, now, request: PageRequest = {}): Promise<Page<GameSummary>> {
      const size = pageSize(request.limit, 25, 100);
      const start = request.nextToken === undefined ? undefined : decodeToken(request.nextToken);
      // The caller's own id builds the start key, so a token from someone else's list leads nowhere.
      let startKey: Row | undefined = start === undefined ? undefined : { GSI1PK: keys.playerIndex(playerId), GSI1SK: start.key, ...keys.member(start.gameId, playerId) };
      const kept: Row[] = [];
      try {
        // Expired games are skipped, so read on until a page and one more are kept.
        do {
          const page = await send(new QueryCommand({ ...(startKey === undefined ? {} : { ExclusiveStartKey: startKey }), ExpressionAttributeValues: { ":pk": keys.playerIndex(playerId) }, IndexName: gameIndex, KeyConditionExpression: "GSI1PK = :pk", Limit: size + 1, ScanIndexForward: false, TableName: tableName }));
          kept.push(...(page.Items ?? []).filter((row) => !expired((row["summary"] as GameSummary).expiresAt, now)));
          startKey = kept.length > size ? undefined : page.LastEvaluatedKey;
        } while (startKey !== undefined);
      } catch (error) {
        if (start !== undefined && error instanceof Error && error.name === "ValidationException") throw new StoreError("bad-token", "That page token was not issued by this store.");
        throw error;
      }
      const page = kept.slice(0, size);
      const last = page.at(-1);
      const items = page.map((row) => row["summary"] as GameSummary);
      return kept.length > size && last !== undefined ? { items, nextToken: encodeToken(text(last, "GSI1SK")) } : { items };
    },
    async loadByInviteCode(inviteCode, options) {
      const row = await getRow(keys.invite(inviteCode));
      return row === undefined ? undefined : load(text(row, "gameId") as GameId, options);
    },
    loadGame: load,
    async loadTurn(gameId, turnNumber) {
      const row = await getRow(keys.turn(gameId, turnNumber));
      return row === undefined ? undefined : (bodyOf(row) as TurnRecord);
    },
    async loadTurns(gameId, request = {}) {
      const size = pageSize(request.limit, 25, 100);
      return (await turnRows(gameId, size, Math.max(request.from ?? 1, 1))).map((row) => bodyOf(row) as TurnRecord);
    },
    purgeGame: purge,
    async readItems(gameId, channel, request: ReadItems = {}): Promise<readonly StoredLogItem[]> {
      checkItem(channel, request.after ?? 0);
      const last = request.last;
      if (last !== undefined && (request.after !== undefined || request.limit !== undefined)) throw new StoreError("bad-item", "`last` stands alone.");
      const size = last === undefined ? pageSize(request.limit, 100, 500) : pageSize(last, 1, 500);
      const from = keys.item(gameId, channel, (request.after ?? -1) + 1).SK;
      const rows = await queryAll({ ConsistentRead: true, ExpressionAttributeValues: { ":pk": `GAME#${gameId}`, ":from": from, ":to": keys.item(gameId, channel, 999_999_999_999).SK }, KeyConditionExpression: "PK = :pk AND SK BETWEEN :from AND :to", Limit: size, ScanIndexForward: last === undefined }, size);
      return (last === undefined ? rows : [...rows].reverse()).map(itemFrom);
    },
    async removeConnection(connectionId) {
      const rows = await queryAll({ ExpressionAttributeValues: { ":pk": keys.connectionIndex(connectionId) }, IndexName: gameIndex, KeyConditionExpression: "GSI1PK = :pk" });
      for (const row of rows) await send(new DeleteCommand({ Key: { PK: row["PK"], SK: row["SK"] }, TableName: tableName }));
    },
    async saveGame(record, expectedVersion, now, change = {}): Promise<SaveResult> {
      const newTurns = change.newTurns ?? [];
      checkVersion(record, expectedVersion);
      const row = await getRow(keys.game(record.gameId), storedAttributes);
      if (row === undefined || expired(num(row, "ttl"), now)) return { ok: false, reason: "unknown-game" };
      const previous = storedFrom(row);
      if (previous.version !== expectedVersion) return { ok: false, reason: "version-conflict", current: previous.version };
      checkTurns(previous.turnCount, newTurns);
      const gained = newTurns.length > 0;
      const meta: GameMeta = { createdAt: previous.createdAt, hostId: previous.hostId, inviteCode: previous.inviteCode, lastTurnAt: gained ? now : previous.lastTurnAt };
      const result = await commit(writesFor(record, meta, previous, gained ? expiryFor(now) : previous.ttl, change));
      if ("contention" in result) return { ok: false, reason: "contention" };
      if (result.ok) return result;
      const latest = await getRow(keys.game(record.gameId), ["version"]);
      return { ok: false, reason: "version-conflict", current: latest === undefined ? previous.version : num(latest, "version") };
    }
  };
}

