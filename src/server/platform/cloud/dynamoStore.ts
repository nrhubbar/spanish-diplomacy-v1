import { ConditionalCheckFailedException, TransactionCanceledException } from "@aws-sdk/client-dynamodb";
import {
  BatchWriteCommand,
  DeleteCommand,
  type DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand
} from "@aws-sdk/lib-dynamodb";
import { nameKey } from "../../store/names";
import type { GameId, PlayerId } from "../../../main/game/types";
import type { Log } from "../../app/ports";
import {
  checkItem,
  checkTurns,
  checkVersion,
  decodeToken,
  encodeToken,
  expired,
  expiryFor,
  joinRecord,
  pad,
  pageSize,
  sized
} from "../../store/codec";
import type {
  AppendResult,
  CreateResult,
  GameMeta,
  GameStore,
  GameSummary,
  LoadOptions,
  NewStoredGame,
  Page,
  PageRequest,
  ReadItems,
  SaveResult,
  SetNameResult,
  StoredGame,
  StoredLogItem
} from "../../store/port";
import { jobStaleMs, StoreError } from "../../store/port";
import { connectionTtlSeconds, deadlineIndex, gameIndex, jobItem, jobOf, keys } from "../../store/table";
import {
  readConnection,
  readDeadline,
  readExpiry,
  readGame,
  readInvite,
  readInviteOf,
  readItem,
  readKey,
  readMember,
  readReport,
  readStored,
  readTurn,
  readVersion,
  storedAttributes,
  type Row
} from "./dynamoRows";
import { gameWrites, type Write } from "./dynamoWrites";

export interface DynamoStoreOptions {
  readonly client: DynamoDBDocumentClient;
  /** Where a row the store skips is reported. */
  readonly log?: Log;
  /** Random number in [0, 1) for the retry jitter. Tests pin it. */
  readonly random?: () => number;
  /** Waits between retries of a contended write. Tests make it instant. */
  readonly sleep?: (ms: number) => Promise<void>;
  readonly tableName: string;
}

type QueryInput = Omit<ConstructorParameters<typeof QueryCommand>[0], "TableName">;
type Committed = { readonly ok: true } | { readonly conditions: readonly boolean[]; readonly ok: false };

/** `ttl` and `version` are DynamoDB words, so every attribute is named through a placeholder. */
const projectionOf = (names: readonly string[]) => ({
  ExpressionAttributeNames: Object.fromEntries(names.map((name) => [`#${name}`, name])),
  ProjectionExpression: names.map((name) => `#${name}`).join(", ")
});

const attempts = 4;
const backoffMs = 25;
const lastTurn = 99_999;
const lastSequence = 999_999_999_999;
/** DynamoDB takes at most this many deletes in one batch. */
const batchSize = 25;

/**
 * The store on DynamoDB, one table (see `table.ts`). Every change that spans items (a save with
 * a new turn, a new game) is one transaction, so a game is never half written, and every change
 * to an existing game states the version it expects. A racing writer is refused by a condition,
 * never merged. Only the GAME item carries the game's expiry; GAME, TURN and REPORT items have no
 * index keys, so no index ever copies a large item.
 */
export function createDynamoStore({
  client,
  log = () => undefined,
  random = Math.random,
  sleep = (ms) => new Promise((done) => setTimeout(done, ms)),
  tableName
}: DynamoStoreOptions): GameStore {
  const send = client.send.bind(client) as (command: unknown) => Promise<{
    readonly Item?: Row;
    readonly Items?: readonly Row[];
    readonly LastEvaluatedKey?: Row;
    readonly UnprocessedItems?: Record<string, unknown[]>;
  }>;

  async function getRow(key: Row, names?: readonly string[]): Promise<Row | undefined> {
    const projection = names === undefined ? {} : projectionOf(names);
    return (await send(new GetCommand({ ConsistentRead: true, Key: key, TableName: tableName, ...projection }))).Item;
  }

  /** Every row a key condition matches, across pages, or the first `upTo`. */
  async function queryAll(input: QueryInput, upTo = Infinity): Promise<readonly Row[]> {
    const rows: Row[] = [];
    let start: Row | undefined;
    do {
      const from = start === undefined ? {} : { ExclusiveStartKey: start };
      const page = await send(new QueryCommand({ ...input, ...from, TableName: tableName }));
      rows.push(...(page.Items ?? []));
      start = rows.length >= upTo ? undefined : page.LastEvaluatedKey;
    } while (start !== undefined);
    return rows.slice(0, upTo);
  }

  /** The rows of one game between two sort keys, oldest first unless `newestFirst`. */
  const between = (
    gameId: GameId,
    from: string,
    to: string,
    limit: number,
    newestFirst = false
  ): Promise<readonly Row[]> =>
    queryAll(
      {
        ConsistentRead: true,
        ExpressionAttributeValues: { ":pk": `GAME#${gameId}`, ":from": from, ":to": to },
        KeyConditionExpression: "PK = :pk AND SK BETWEEN :from AND :to",
        Limit: limit,
        ScanIndexForward: !newestFirst
      },
      limit
    );

  const turnRows = (gameId: GameId, upTo: number, from = 1): Promise<readonly Row[]> =>
    between(gameId, keys.turn(gameId, from).SK, keys.turn(gameId, lastTurn).SK, upTo);

  /** Runs writes as one step: a plain conditional put for one, a transaction for several. Retries contention with jitter. */
  async function commit(writes: Write[]): Promise<Committed | { readonly contention: true }> {
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const result = await tryCommit(writes);
      if (result !== "conflict") return result;
      await sleep(backoffMs * 2 ** attempt * (0.5 + random()));
    }
    return { contention: true };
  }

  /** One try. A failed condition is a refusal; a conflict is only two transactions meeting, to be tried again. */
  async function tryCommit(writes: Write[]): Promise<Committed | "conflict"> {
    const [only] = writes;
    try {
      if (writes.length === 1 && only?.Put !== undefined) await send(new PutCommand(only.Put));
      else await send(new TransactWriteCommand({ TransactItems: writes }));
      return { ok: true };
    } catch (error) {
      if (error instanceof ConditionalCheckFailedException) return { conditions: [true], ok: false };
      if (!(error instanceof TransactionCanceledException)) throw error;
      const codes = (error.CancellationReasons ?? []).map((reason) => reason.Code);
      if (codes.includes("ConditionalCheckFailed"))
        return { conditions: codes.map((code) => code === "ConditionalCheckFailed"), ok: false };
      if (codes.includes("TransactionConflict")) return "conflict";
      throw error;
    }
  }

  /** A delete that is fine to find nothing to delete (its condition failed). */
  async function deleteIf(input: ConstructorParameters<typeof DeleteCommand>[0]): Promise<void> {
    try {
      await send(new DeleteCommand(input));
    } catch (error) {
      if (!(error instanceof ConditionalCheckFailedException)) throw error;
    }
  }

  /** Reads a game's pieces and checks they are of one commit: a save landing between the reads shows as a count that disagrees. */
  async function load(gameId: GameId, options: LoadOptions): Promise<StoredGame | undefined> {
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const row = await getRow(keys.game(gameId));
      // Expiry first: an expired row an older build wrote is gone, whatever else it holds.
      if (row === undefined || expired(readExpiry(row), options.now)) return undefined;
      const game = readGame(row);
      const { turnCount } = game;
      const reportRow = turnCount === 0 ? undefined : await getRow(keys.report(gameId));
      const report = reportRow === undefined ? undefined : readReport(reportRow);
      if (report !== undefined && report.turnCount !== turnCount) continue;
      const turns = options.turns === "all" && turnCount > 0 ? await turnRows(gameId, turnCount) : [];
      if (options.turns === "all" && turns.length !== turnCount) continue;
      const parts = { game: game.body, ...(report === undefined ? {} : { report: report.body }) };
      return { meta: game.meta, record: joinRecord(parts, turns.map(readTurn)), turnCount };
    }
    // The pieces never agreed: a game with turns missing is not a game we can play.
    return undefined;
  }

  async function purge(gameId: GameId, known?: { readonly inviteCode?: string }): Promise<void> {
    const row = await getRow(keys.game(gameId), ["inviteCode"]);
    const code = row === undefined ? known?.inviteCode : readInviteOf(row);
    // Only if the code still names this game: it may have been freed and taken by another.
    if (code !== undefined)
      await deleteIf({
        ConditionExpression: "gameId = :game",
        ExpressionAttributeValues: { ":game": gameId },
        Key: keys.invite(code),
        TableName: tableName
      });
    const rows = await queryAll({
      ConsistentRead: true,
      ExpressionAttributeNames: { "#SK": "SK" },
      ExpressionAttributeValues: { ":pk": `GAME#${gameId}` },
      KeyConditionExpression: "PK = :pk",
      ProjectionExpression: "PK, #SK"
    });
    // The game's own item goes last, so a purge that stops half way can be repeated from its stream record.
    const ordered = rows.map(readKey).sort((a, b) => Number(a.SK === "GAME") - Number(b.SK === "GAME"));
    for (let start = 0; start < ordered.length; start += batchSize)
      await deleteBatch(ordered.slice(start, start + batchSize));
  }

  /** Deletes up to 25 rows, sending again what DynamoDB left unprocessed, a few times, with growing jittered waits between. */
  async function deleteBatch(rows: readonly { readonly PK: string; readonly SK: string }[]): Promise<void> {
    let requests: unknown[] = rows.map((key) => ({ DeleteRequest: { Key: key } }));
    for (let tries = 0; requests.length > 0; tries += 1) {
      if (tries === 5) throw new Error("DynamoDB would not take the deletes.");
      if (tries > 0) await sleep(backoffMs * 2 ** tries * (0.5 + random()));
      const done = await send(new BatchWriteCommand({ RequestItems: { [tableName]: requests as never } }));
      requests = done.UnprocessedItems?.[tableName] ?? [];
    }
  }

  /** "My games", newest first. Expired games are skipped, so it reads on until a page and one more are kept. */
  async function listGames(playerId: string, now: number, request: PageRequest = {}): Promise<Page<GameSummary>> {
    const size = pageSize(request.limit, 25, 100);
    const start = request.nextToken === undefined ? undefined : decodeToken(request.nextToken);
    // The caller's own id builds the start key, so a token from someone else's list leads nowhere.
    let startKey: Row | undefined =
      start === undefined
        ? undefined
        : { GSI1PK: keys.playerIndex(playerId), GSI1SK: start.key, ...keys.member(start.gameId, playerId) };
    const kept: ReturnType<typeof readMember>[] = [];
    do {
      const page = await memberPage(playerId, size + 1, startKey, start !== undefined);
      kept.push(...(page.Items ?? []).flatMap(memberOf).filter((member) => !expired(member.summary.expiresAt, now)));
      startKey = kept.length > size ? undefined : page.LastEvaluatedKey;
    } while (startKey !== undefined);
    const shown = kept.slice(0, size);
    const last = shown.at(-1);
    const items = shown.map((member) => member.summary);
    return kept.length > size && last !== undefined ? { items, nextToken: encodeToken(last.sortKey) } : { items };
  }

  /** A member row as "my games" shows it; one this code cannot read is logged and left out, so the rest of the list still shows. */
  function memberOf(row: Row): ReturnType<typeof readMember>[] {
    try {
      return [readMember(row)];
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      log({ action: "ListGames", error: reason, outcome: "skipped-row", PK: row["PK"], SK: row["SK"] }, "error");
      return [];
    }
  }

  /** One page of a player's member rows. A start key DynamoDB rejects came from a token this store did not issue. */
  async function memberPage(playerId: string, limit: number, startKey: Row | undefined, fromToken: boolean) {
    try {
      return await send(
        new QueryCommand({
          ...(startKey === undefined ? {} : { ExclusiveStartKey: startKey }),
          ExpressionAttributeValues: { ":pk": keys.playerIndex(playerId) },
          IndexName: gameIndex,
          KeyConditionExpression: "GSI1PK = :pk",
          Limit: limit,
          ScanIndexForward: false,
          TableName: tableName
        })
      );
    } catch (error) {
      if (fromToken && error instanceof Error && error.name === "ValidationException")
        throw new StoreError("bad-token", "That page token was not issued by this store.");
      throw error;
    }
  }

  async function createGame(game: NewStoredGame, now: number): Promise<CreateResult> {
    const { record } = game;
    const meta: GameMeta = { createdAt: now, hostId: game.hostId, inviteCode: game.inviteCode, lastTurnAt: now };
    const change = {
      newTurns: record.turns,
      ...(game.deadline === undefined ? {} : { deadline: game.deadline }),
      ...(game.job === undefined ? {} : { job: game.job })
    };
    const invite: Write = {
      Put: {
        ConditionExpression: "attribute_not_exists(PK)",
        Item: { ...keys.invite(game.inviteCode), gameId: record.gameId },
        TableName: tableName
      }
    };
    const writes = [
      ...gameWrites({ change, meta, now, previous: undefined, record, tableName, ttl: expiryFor(now) }),
      invite
    ];
    const result = await commit(writes);
    if ("contention" in result) return { ok: false, reason: "contention" };
    if (result.ok) return result;
    // The game row is written first: its condition failing means the id was taken; else the invite code was.
    return { ok: false, reason: result.conditions[0] === true ? "game-exists" : "invite-code-taken" };
  }

  /** The name a player holds now, as their profile row says. */
  async function nameOf(playerId: PlayerId): Promise<string | undefined> {
    const row = await getRow(keys.profile(playerId), ["name"]);
    return typeof row?.["name"] === "string" ? row["name"] : undefined;
  }

  async function setName(playerId: PlayerId, name: string, now: number): Promise<SetNameResult> {
    const key = nameKey(name);
    const profile = (condition: Partial<Write["Put"]> = {}): Write => ({
      Put: {
        Item: { ...keys.profile(playerId), name, nameKey: key, updatedAt: now },
        TableName: tableName,
        ...condition
      }
    });
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const old = await nameOf(playerId);
      if (old === name) return { ok: true };
      // Only the case changes: the claim stays, and a Put and a Delete of one item cannot share a transaction.
      if (old !== undefined && nameKey(old) === key) {
        const same = await commit([
          profile({
            ConditionExpression: "#name = :old",
            ExpressionAttributeNames: { "#name": "name" },
            ExpressionAttributeValues: { ":old": old }
          })
        ]);
        if ("contention" in same) return { ok: false, reason: "contention" };
        if (same.ok) return { ok: true };
        continue;
      }
      const writes: Write[] = [
        {
          Put: {
            ConditionExpression: "attribute_not_exists(PK)",
            Item: { ...keys.name(key), playerId },
            TableName: tableName
          }
        },
        old === undefined
          ? profile({ ConditionExpression: "attribute_not_exists(PK)" })
          : profile({
              ConditionExpression: "#name = :old",
              ExpressionAttributeNames: { "#name": "name" },
              ExpressionAttributeValues: { ":old": old }
            }),
        ...(old === undefined
          ? []
          : [
              {
                Delete: {
                  ConditionExpression: "playerId = :me",
                  ExpressionAttributeValues: { ":me": playerId },
                  Key: keys.name(nameKey(old)),
                  TableName: tableName
                }
              }
            ])
      ];
      const result = await commit(writes);
      if ("contention" in result) return { ok: false, reason: "contention" };
      if (result.ok) return { ok: true };
      // The claim is written first: its condition failing means someone else holds the name; else the profile moved under us, so read again.
      if (result.conditions[0] === true) {
        // The same player sending the same name twice: the claim is theirs, and the next read finds it done.
        const claim = await getRow(keys.name(key), ["playerId"]);
        if (claim?.["playerId"] === playerId) continue;
        return { ok: false, reason: "name-taken" };
      }
    }
    return { ok: false, reason: "contention" };
  }

  async function saveGame(
    record: GameStoreSave[0],
    expectedVersion: number,
    now: number,
    change: GameStoreSave[3] = {}
  ): Promise<SaveResult> {
    const newTurns = change.newTurns ?? [];
    checkVersion(record, expectedVersion);
    const row = await getRow(keys.game(record.gameId), storedAttributes);
    const previous = row === undefined ? undefined : readStored(row);
    if (previous === undefined || expired(previous.ttl, now)) return { ok: false, reason: "unknown-game" };
    if (previous.version !== expectedVersion)
      return { ok: false, reason: "version-conflict", current: previous.version };
    checkTurns(previous.turnCount, newTurns);
    const gained = newTurns.length > 0;
    const meta: GameMeta = {
      createdAt: previous.createdAt,
      hostId: previous.hostId,
      inviteCode: previous.inviteCode,
      lastTurnAt: gained ? now : previous.lastTurnAt
    };
    const ttl = gained ? expiryFor(now) : previous.ttl;
    const result = await commit(gameWrites({ change, meta, now, previous, record, tableName, ttl }));
    if ("contention" in result) return { ok: false, reason: "contention" };
    if (result.ok) return result;
    const latest = await getRow(keys.game(record.gameId), ["version"]);
    return {
      current: latest === undefined ? previous.version : readVersion(latest),
      ok: false,
      reason: "version-conflict"
    };
  }

  async function appendItem(
    gameId: GameId,
    item: Parameters<GameStore["appendItem"]>[1],
    now: number
  ): Promise<AppendResult> {
    checkItem(item.channel, item.sequence);
    const key = keys.item(gameId, item.channel, item.sequence);
    const body = sized(JSON.stringify(item.payload), "The payload");
    const Item = { ...key, at: now, body, channel: item.channel, sequence: item.sequence };
    for (let tries = 0; tries < 3; tries += 1) {
      const put = await commit([
        { Put: { ConditionExpression: "attribute_not_exists(PK)", Item, TableName: tableName } }
      ]);
      // Contention is not a write: the entry was not kept, so the caller hears an error, never "saved".
      if ("contention" in put) throw new Error("DynamoDB kept refusing the entry for contention.");
      if (put.ok) return { ok: true };
      const existing = await getRow(key);
      if (existing !== undefined) return { existing: readItem(existing), ok: false, reason: "duplicate-sequence" };
    }
    throw new Error("An entry kept appearing and vanishing.");
  }

  async function readItems(
    gameId: GameId,
    channel: string,
    request: ReadItems = {}
  ): Promise<readonly StoredLogItem[]> {
    checkItem(channel, request.after ?? 0);
    const { last } = request;
    if (last !== undefined && (request.after !== undefined || request.limit !== undefined))
      throw new StoreError("bad-item", "`last` stands alone.");
    const size = last === undefined ? pageSize(request.limit, 100, 500) : pageSize(last, 1, 500);
    const from = keys.item(gameId, channel, (request.after ?? -1) + 1).SK;
    const rows = await between(gameId, from, keys.item(gameId, channel, lastSequence).SK, size, last !== undefined);
    return (last === undefined ? rows : [...rows].reverse()).map(readItem);
  }

  return {
    async addConnection(connection) {
      const Item = {
        ...keys.connection(connection.gameId, connection.connectionId),
        ...connection,
        GSI1PK: keys.connectionIndex(connection.connectionId),
        GSI1SK: `GAME#${connection.gameId}`,
        ttl: Math.floor(connection.connectedAt / 1000) + connectionTtlSeconds
      };
      await send(new PutCommand({ Item, TableName: tableName }));
    },
    appendItem,
    async clearDeadline(gameId, turnNumber) {
      await deleteIf({
        ConditionExpression: "turnNumber = :turn",
        ExpressionAttributeValues: { ":turn": turnNumber },
        Key: keys.deadline(gameId),
        TableName: tableName
      });
    },
    createGame,
    deleteGame: (gameId) => purge(gameId),
    async deleteJob(job) {
      await send(new DeleteCommand({ Key: keys.job(job), TableName: tableName }));
    },
    async dueDeadlines(now, limit) {
      const page = await send(
        new QueryCommand({
          ExpressionAttributeValues: { ":pk": "DEADLINE", ":to": pad(now + 1, 15) },
          IndexName: deadlineIndex,
          KeyConditionExpression: "GSI2PK = :pk AND GSI2SK < :to",
          Limit: limit,
          TableName: tableName
        })
      );
      return (page.Items ?? []).map(readDeadline);
    },
    async expiresAt(gameId) {
      const row = await getRow(keys.game(gameId), ["ttl"]);
      return row === undefined ? undefined : readExpiry(row);
    },
    async getDeadline(gameId) {
      const row = await getRow(keys.deadline(gameId));
      return row === undefined ? undefined : readDeadline(row);
    },
    async getNames(playerIds) {
      const found = await Promise.all([...new Set(playerIds)].map(async (id) => [id, await nameOf(id)] as const));
      return Object.fromEntries(found.flatMap(([id, name]) => (name === undefined ? [] : [[id, name]])));
    },
    async listConnections(gameId) {
      const rows = await queryAll({
        ConsistentRead: true,
        ExpressionAttributeValues: { ":pk": `GAME#${gameId}`, ":sk": "CONN#" },
        KeyConditionExpression: "PK = :pk AND begins_with(SK, :sk)"
      });
      return rows.map(readConnection);
    },
    async listJobs(gameId) {
      const rows = await queryAll({
        ConsistentRead: true,
        ExpressionAttributeValues: { ":pk": `GAME#${gameId}`, ":sk": "JOB#" },
        KeyConditionExpression: "PK = :pk AND begins_with(SK, :sk)"
      });
      return rows.flatMap((row) => jobOf(row) ?? []);
    },
    listGames,
    async loadByInviteCode(inviteCode, options) {
      const row = await getRow(keys.invite(inviteCode));
      return row === undefined ? undefined : load(readInvite(row), options);
    },
    loadGame: load,
    async loadTurn(gameId, turnNumber) {
      const row = await getRow(keys.turn(gameId, turnNumber));
      return row === undefined ? undefined : readTurn(row);
    },
    async loadTurns(gameId, request = {}) {
      const size = pageSize(request.limit, 25, 100);
      return (await turnRows(gameId, size, Math.max(request.from ?? 1, 1))).map(readTurn);
    },
    purgeGame: purge,
    readItems,
    async requestJob(job, now) {
      // An item left behind (older than any run) goes; one whose run is under way stays.
      await deleteIf({
        ConditionExpression: "createdAt < :stale",
        ExpressionAttributeValues: { ":stale": now - jobStaleMs },
        Key: keys.job(job),
        TableName: tableName
      });
      // Written only where there is none, so the stream's INSERT is a new run, and only then.
      try {
        await send(
          new PutCommand({
            ConditionExpression: "attribute_not_exists(SK)",
            Item: jobItem(job, now),
            TableName: tableName
          })
        );
        return true;
      } catch (error) {
        if (!(error instanceof ConditionalCheckFailedException)) throw error;
        return false;
      }
    },
    setName,
    async removeConnection(connectionId) {
      const rows = await queryAll({
        ExpressionAttributeValues: { ":pk": keys.connectionIndex(connectionId) },
        IndexName: gameIndex,
        KeyConditionExpression: "GSI1PK = :pk"
      });
      for (const row of rows) await send(new DeleteCommand({ Key: readKey(row), TableName: tableName }));
    },
    saveGame
  };
}

type GameStoreSave = Parameters<GameStore["saveGame"]>;
