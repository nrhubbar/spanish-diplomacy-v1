import type { GameId } from "../../main/game/types";
import { pad } from "./codec";
import type { Job, StoredJob } from "./port";

/**
 * The table, as data. The `api` card's CDK stack builds the table from `gameTable`, and the
 * DynamoDB adapter and its tests make the same table from `createTableInput`, so the two cannot
 * drift. Everything about a game lives in one partition, `GAME#<id>`:
 *
 * | SK                    | Holds                                                                    | Size |
 * |-----------------------|--------------------------------------------------------------------------|------|
 * | `GAME`                | the record without history or report, meta, versions, `turnCount`, `ttl` | about 40-120 KB |
 * | `REPORT`              | the latest turn's report, its outcome list left to the turn              | about 40 KB |
 * | `TURN#<00000>`        | one resolved turn: outcomes once, who saw which, the turn's entropy      | about 50-90 KB |
 * | `MEMBER#<player>`     | one row of that player's list of games (index GSI1)                      | under 1 KB |
 * | `CONN#<connection>`   | a WebSocket connection (index GSI1 finds it by id alone)                 | under 1 KB |
 * | `DEADLINE`            | when the scheduler wakes the turn service (index GSI2)                   | under 1 KB |
 * | `ITEM#<channel>#<seq>`| append-only chat lines, treaty drafts and marks                          | up to 350 KB, usually under 2 KB |
 * | `JOB#setup`, `JOB#resolve#<turn>` | work asked for: `kind`, `gameId`, `turnNumber`, `createdAt` (`jobStream`) | under 1 KB |
 *
 * Beside the games, one more partition (the `notify` card, `src/server/notify/store.ts`): a
 * player's push subscriptions, `PK = PUSH#<player>`, `SK = SUB#<sha-256 of the endpoint>`, each
 * under 1 KB, at most 5 a player, with `ttl` 180 days after the browser last registered. They hold
 * no index key, so they appear in no index.
 *
 * Only the GAME item carries the game's expiry. When DynamoDB deletes it, the stream trigger
 * (`gameExpiry`) calls `purgeGame`, which removes the rest. Neither the GAME, REPORT nor TURN
 * item has an index key, so no index copies a large item. Chat and treaty entries have no expiry
 * of their own, so they live exactly as long as the game.
 *
 * Outside it, one item per invite code: `INVITE#<code>` / `INVITE`, which names the game and is
 * written with the game so that a code is never used twice.
 */
export const gameTable = {
  attributes: { GSI1PK: "S", GSI1SK: "S", GSI2PK: "S", GSI2SK: "S", PK: "S", SK: "S" },
  billing: "PAY_PER_REQUEST",
  globalSecondaryIndexes: [
    /** A player's games (`PLAYER#<id>`, newest first) and a connection found by its id (`CONN#<id>`). */
    { name: "GSI1", partitionKey: "GSI1PK", projection: "ALL", sortKey: "GSI1SK" },
    /** Deadlines due: one partition, `DEADLINE`, sorted by time. A game has at most one, so it stays small. */
    { name: "GSI2", partitionKey: "GSI2PK", projection: "ALL", sortKey: "GSI2SK" }
  ],
  keySchema: { partitionKey: "PK", sortKey: "SK" },
  /**
   * Epoch seconds. Set on the GAME item only (90 days after the game's last turn), and on
   * connection items (6 hours). No other item expires by itself: a game's other items go when
   * the game is purged (`gameExpiry`).
   */
  ttlAttribute: "ttl"
} as const;

/**
 * What the CDK stack wires to clean up an expired game. Recommended: a DynamoDB Streams trigger,
 * not a daily sweep. A sweep would have to scan the table (the expiry is on no index) or keep a
 * list of games; the stream tells us the moment DynamoDB deletes a GAME item, for free apart from
 * a Lambda invocation per expired game.
 * - Enable the stream on the table with `streamViewType`.
 * - Subscribe a Lambda with an event source mapping using `eventFilter` (so only expirations
 *   invoke it; ordinary removals by `purgeGame` itself do not), retries on, an on-failure queue.
 * - The Lambda calls `purgedGameOf(record)`, then `store.purgeGame(gameId, { inviteCode })`.
 *   `purgeGame` is safe to repeat. Expiry deletions can lag the ttl by up to 48 hours; loads and
 *   lists treat an expired game as gone meanwhile.
 */
export const gameExpiry = {
  eventFilter: {
    dynamodb: { Keys: { SK: { S: ["GAME"] } } },
    eventName: ["REMOVE"],
    userIdentity: { principalId: ["dynamodb.amazonaws.com"], type: ["Service"] }
  },
  // The table's one stream carries both images: this reads the old one, the job pipe the new one.
  streamViewType: "NEW_AND_OLD_IMAGES"
} as const;

/** The minimal shape of a DynamoDB stream record that `purgedGameOf` reads. */
export interface StreamRecordLike {
  readonly dynamodb?: {
    readonly Keys?: Readonly<Record<string, { readonly S?: string } | undefined>>;
    readonly OldImage?: Readonly<Record<string, { readonly S?: string } | undefined>>;
  };
  readonly eventName?: string;
  readonly userIdentity?: { readonly principalId?: string; readonly type?: string };
}

/** The game DynamoDB just expired, from a stream record, or `undefined` for any other record. */
export function purgedGameOf(
  record: StreamRecordLike
): { readonly gameId: GameId; readonly inviteCode?: string } | undefined {
  const key = record.dynamodb?.Keys;
  const partition = key?.["PK"]?.S;
  if (
    record.eventName !== "REMOVE" ||
    record.userIdentity?.principalId !== "dynamodb.amazonaws.com" ||
    key?.["SK"]?.S !== "GAME" ||
    partition?.startsWith("GAME#") !== true
  )
    return undefined;
  const inviteCode = record.dynamodb?.OldImage?.["inviteCode"]?.S;
  return { gameId: partition.slice("GAME#".length) as GameId, ...(inviteCode === undefined ? {} : { inviteCode }) };
}

/**
 * What the CDK stack wires to run the work the APIs ask for (`async-infra`): the table's stream
 * (new images) into an EventBridge Pipe that keeps only a JOB item's arrival, then a Step Functions
 * state machine that hands `{ kind, gameId, turnNumber? }` to the worker Lambda
 * (`src/server/lambda/worker.ts`). A job item is only ever put new (`requestJob` deletes first), so
 * INSERT is the one event that means "run this"; the worker's own delete is a REMOVE and runs nothing.
 */
export const jobStream = {
  eventFilter: {
    dynamodb: { NewImage: { SK: { S: [{ prefix: "JOB#" }] } } },
    eventName: ["INSERT"]
  },
  /** The attributes a JOB item holds, as the state machine reads them from the new image. */
  fields: { createdAt: "N", gameId: "S", kind: "S", turnNumber: "N" },
  streamViewType: "NEW_AND_OLD_IMAGES"
} as const;

/** A job item's sort key: `JOB#setup` or `JOB#resolve#<turn>`. */
export const jobSortKey = (job: Job): string =>
  job.kind === "setup" ? "JOB#setup" : `JOB#resolve#${String(job.turnNumber)}`;

/** The item a job is kept as: its key and its four fields, nothing else. */
export function jobItem(job: Job, now: number): Readonly<Record<string, string | number>> {
  return {
    ...keys.job(job),
    createdAt: now,
    gameId: job.gameId,
    kind: job.kind,
    ...(job.kind === "resolve" ? { turnNumber: job.turnNumber } : {})
  };
}

/** A job item read back, or `undefined` for a row that is not one. */
export function jobOf(row: Readonly<Record<string, unknown>>): StoredJob | undefined {
  const { createdAt, gameId, kind, turnNumber } = row;
  if (typeof gameId !== "string" || typeof createdAt !== "number") return undefined;
  if (kind === "setup") return { createdAt, gameId: gameId as GameId, kind };
  if (kind === "resolve" && typeof turnNumber === "number")
    return { createdAt, gameId: gameId as GameId, kind, turnNumber };
  return undefined;
}

export const gameIndex = "GSI1";
export const deadlineIndex = "GSI2";

/** A connection that was never removed stops being listed after this many seconds (a socket lives at most 2 hours). */
export const connectionTtlSeconds = 6 * 60 * 60;

/** Names for the items' keys, so no adapter or test spells one by hand. */
export const keys = {
  connection: (gameId: GameId, connectionId: string) => ({ PK: `GAME#${gameId}`, SK: `CONN#${connectionId}` }),
  connectionIndex: (connectionId: string) => `CONN#${connectionId}`,
  deadline: (gameId: GameId) => ({ PK: `GAME#${gameId}`, SK: "DEADLINE" }),
  deadlineSort: (at: number, gameId: GameId) => `${pad(at, 15)}#${gameId}`,
  game: (gameId: GameId) => ({ PK: `GAME#${gameId}`, SK: "GAME" }),
  invite: (code: string) => ({ PK: `INVITE#${code}`, SK: "INVITE" }),
  job: (job: Job) => ({ PK: `GAME#${job.gameId}`, SK: jobSortKey(job) }),
  item: (gameId: GameId, channel: string, sequence: number) => ({
    PK: `GAME#${gameId}`,
    SK: `ITEM#${channel}#${pad(sequence, 12)}`
  }),
  member: (gameId: GameId, playerId: string) => ({ PK: `GAME#${gameId}`, SK: `MEMBER#${playerId}` }),
  /** A display name's claim, by the lowercased name: written only where unclaimed, so two players never hold one. */
  name: (key: string) => ({ PK: `NAME#${key}`, SK: "NAME" }),
  playerIndex: (playerId: string) => `PLAYER#${playerId}`,
  /** A player's profile: their display name. Kept with no expiry. */
  profile: (playerId: string) => ({ PK: `PROFILE#${playerId}`, SK: "PROFILE" }),
  report: (gameId: GameId) => ({ PK: `GAME#${gameId}`, SK: "REPORT" }),
  turn: (gameId: GameId, turnNumber: number) => ({ PK: `GAME#${gameId}`, SK: `TURN#${pad(turnNumber, 5)}` })
} as const;

/** Arguments for CreateTable, from `gameTable`. */
export function createTableInput(tableName: string) {
  return {
    AttributeDefinitions: Object.entries(gameTable.attributes).map(([AttributeName, AttributeType]) => ({
      AttributeName,
      AttributeType
    })),
    BillingMode: gameTable.billing,
    GlobalSecondaryIndexes: gameTable.globalSecondaryIndexes.map((index) => ({
      IndexName: index.name,
      KeySchema: [
        { AttributeName: index.partitionKey, KeyType: "HASH" as const },
        { AttributeName: index.sortKey, KeyType: "RANGE" as const }
      ],
      Projection: { ProjectionType: index.projection }
    })),
    KeySchema: [
      { AttributeName: gameTable.keySchema.partitionKey, KeyType: "HASH" as const },
      { AttributeName: gameTable.keySchema.sortKey, KeyType: "RANGE" as const }
    ],
    TableName: tableName
  };
}
