import type { TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import type { GameId, GameRecord, PlayerId, TurnRecord } from "../../../main/game/types";
import { gzipMarker, listKey, pack, playersOf, splitRecord, summaryOf, type Parts } from "../../store/codec";
import { StoreError, type DeadlineChange, type GameMeta, type SaveChange } from "../../store/port";
import { jobItem, keys } from "../../store/table";
import type { Stored } from "./dynamoRows";

/**
 * The writes that make a game what a save says it is: its GAME row (conditional on the version it
 * replaces), new TURN rows, the REPORT, the "my games" member rows and the deadline. A save runs
 * them as one transaction (`dynamoStore.ts`), so a game is never half written.
 */

export type Write = NonNullable<ConstructorParameters<typeof TransactWriteCommand>[0]["TransactItems"]>[number];

/** One transaction holds at most this many writes. */
const maxWrites = 100;

/** What a set of writes is for: the game as saved, what is stored now (nothing for a new game), and its expiry. */
export interface SaveOf {
  readonly change: SaveChange;
  readonly meta: GameMeta;
  /** The time of the save, for a job item's `createdAt`. */
  readonly now: number;
  readonly previous: Stored | undefined;
  readonly record: GameRecord;
  readonly tableName: string;
  readonly ttl: number;
}

export function gameWrites(save: SaveOf): Write[] {
  const parts = splitRecord(save.record);
  const newTurns = save.change.newTurns ?? [];
  const turnCount = (save.previous?.turnCount ?? 0) + newTurns.length;
  const writes = [
    gamePut(save, parts, turnCount),
    ...newTurns.map((turn) => turnPut(save, turn)),
    ...(newTurns.length > 0 ? [reportWrite(save, parts, turnCount)] : []),
    ...memberWrites(save),
    ...(save.change.deadline === undefined
      ? []
      : [deadlineWrite(save.tableName, save.record.gameId, save.change.deadline)]),
    ...(save.change.job === undefined
      ? []
      : [{ Put: { Item: jobItem(save.change.job, save.now), TableName: save.tableName } }])
  ];
  if (writes.length > maxWrites)
    throw new StoreError("too-large", `A save may change at most ${String(maxWrites)} items.`);
  return writes;
}

/** The versions a record was made under, kept on every row of it. */
const versionsOf = (record: GameRecord) => ({
  recordSchemaVersion: record.schemaVersion as number,
  rulesVersion: record.rulesVersion,
  scenarioVersion: record.scenarioVersion
});

/** What the member rows show, so a save rewrites them only when it changes. */
const stampOf = (record: GameRecord, meta: GameMeta): string =>
  JSON.stringify([record.status, record.state.turnNumber, meta.lastTurnAt, record.seats]);

/** The GAME row: a new game's only if none exists, an existing one's only at the version it was read at. */
function gamePut({ meta, previous, record, tableName, ttl }: SaveOf, parts: Parts, turnCount: number): Write {
  const condition =
    previous === undefined
      ? { ConditionExpression: "attribute_not_exists(PK)" }
      : {
          ConditionExpression: "#version = :expected",
          ExpressionAttributeNames: { "#version": "version" },
          ExpressionAttributeValues: { ":expected": previous.version }
        };
  const item = {
    ...keys.game(record.gameId),
    ...versionsOf(record),
    ...meta,
    body: pack(parts.game, "The game"),
    enc: gzipMarker,
    players: playersOf(record),
    scenarioId: record.scenarioId,
    stamp: stampOf(record, meta),
    status: record.status,
    ttl,
    turnCount,
    turnNumber: record.state.turnNumber,
    version: record.version
  };
  return { Put: { ...condition, Item: item, TableName: tableName } };
}

function turnPut({ record, tableName }: SaveOf, turn: TurnRecord): Write {
  const item = {
    ...keys.turn(record.gameId, turn.turnNumber),
    ...versionsOf(record),
    body: pack(turn, `Turn ${String(turn.turnNumber)}`),
    enc: gzipMarker,
    turnNumber: turn.turnNumber
  };
  return { Put: { ConditionExpression: "attribute_not_exists(PK)", Item: item, TableName: tableName } };
}

/** The latest report, with the turn count it belongs to, so a reader can tell it from one of another commit. */
function reportWrite({ record, tableName }: SaveOf, parts: Parts, turnCount: number): Write {
  const key = keys.report(record.gameId);
  if (parts.report === undefined) return { Delete: { Key: key, TableName: tableName } };
  const item = { ...key, ...versionsOf(record), body: pack(parts.report, "The report"), enc: gzipMarker, turnCount };
  return { Put: { Item: item, TableName: tableName } };
}

/** Rows of "my games": written for a new member, rewritten when what they show changed, dropped with the seat. */
function memberWrites({ meta, previous, record, tableName, ttl }: SaveOf): Write[] {
  const players = playersOf(record);
  const rewrite = previous === undefined || previous.stamp !== stampOf(record, meta);
  const put = (player: PlayerId): Write => ({
    Put: {
      Item: {
        ...keys.member(record.gameId, player),
        GSI1PK: keys.playerIndex(player),
        GSI1SK: listKey(meta, record.gameId),
        summary: summaryOf(record, meta, player, ttl)
      },
      TableName: tableName
    }
  });
  const kept = previous?.players ?? [];
  return [
    ...players.filter((player) => rewrite || !kept.includes(player)).map(put),
    ...kept
      .filter((player) => !players.includes(player as PlayerId))
      .map((player): Write => ({ Delete: { Key: keys.member(record.gameId, player), TableName: tableName } }))
  ];
}

function deadlineWrite(tableName: string, gameId: GameId, change: DeadlineChange): Write {
  if (change === "clear") return { Delete: { Key: keys.deadline(gameId), TableName: tableName } };
  const item = {
    ...keys.deadline(gameId),
    at: change.at,
    gameId,
    GSI2PK: "DEADLINE",
    GSI2SK: keys.deadlineSort(change.at, gameId),
    turnNumber: change.turnNumber
  };
  return { Put: { Item: item, TableName: tableName } };
}
