import type { GameId } from "../../main/game/types";
import { pad } from "./codec";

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
  streamViewType: "OLD_IMAGE"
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
  item: (gameId: GameId, channel: string, sequence: number) => ({
    PK: `GAME#${gameId}`,
    SK: `ITEM#${channel}#${pad(sequence, 12)}`
  }),
  member: (gameId: GameId, playerId: string) => ({ PK: `GAME#${gameId}`, SK: `MEMBER#${playerId}` }),
  playerIndex: (playerId: string) => `PLAYER#${playerId}`,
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
