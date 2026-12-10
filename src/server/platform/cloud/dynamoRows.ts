import type { GameId, PlayerId, TurnRecord } from "../../../main/game/types";
import { unpack, type GameBody, type Parts } from "../../store/codec";
import type { Connection, Deadline, GameMeta, GameSummary, StoredLogItem } from "../../store/port";

/**
 * What the table's rows hold, read field by field. A row this code did not write (or an older build
 * wrote differently) throws here, by name, instead of flowing on as a wrong type. No schema library:
 * the socket Lambdas carry this store, and their bundles stay small. The
 * bodies (a game, a report, a turn) are this code's own JSON, packed by `codec.ts`: they are
 * trusted once unpacked, as the store's contract says.
 */

/** A row as the document client returns it. */
export type Row = Readonly<Record<string, unknown>>;

/** Reads one row's fields by name, and throws, naming the row's kind and the field, at the first that is missing or of another type. */
function reader(row: Row, what: string) {
  const fail = (name: string): never => {
    throw new Error(`A stored ${what} row is not in the shape this code reads (${name}).`);
  };
  const int = (name: string): number => {
    const value = row[name];
    return typeof value === "number" && Number.isInteger(value) ? value : fail(name);
  };
  const text = (name: string): string => {
    const value = row[name];
    return typeof value === "string" ? value : fail(name);
  };
  const texts = (name: string): readonly string[] => {
    const value = row[name];
    return Array.isArray(value) && value.every((item) => typeof item === "string") ? value : fail(name);
  };
  /** A packed body: gzip bytes with their marker, or the plain JSON text an earlier build wrote. */
  const body = (): unknown => {
    const { body: packed, enc } = row;
    if (typeof packed !== "string" && !(packed instanceof Uint8Array)) return fail("body");
    if (enc !== undefined && typeof enc !== "string") return fail("enc");
    return unpack(packed, enc);
  };
  const meta = (): GameMeta => ({
    createdAt: int("createdAt"),
    hostId: text("hostId") as PlayerId,
    inviteCode: text("inviteCode"),
    lastTurnAt: int("lastTurnAt")
  });
  return { body, int, meta, text, texts };
}

/** The fields of the GAME row a save needs, without its body. */
export const storedAttributes = [
  "createdAt",
  "hostId",
  "inviteCode",
  "lastTurnAt",
  "players",
  "stamp",
  "turnCount",
  "ttl",
  "version"
] as const;

/** What a save needs of the GAME row as it stands. */
export interface Stored extends GameMeta {
  readonly players: readonly string[];
  /** What the member rows show (`dynamoWrites.ts`), so a save rewrites them only when it changes. */
  readonly stamp: string;
  readonly turnCount: number;
  readonly ttl: number;
  readonly version: number;
}

export function readStored(row: Row): Stored {
  const read = reader(row, "game summary");
  return {
    ...read.meta(),
    players: read.texts("players"),
    stamp: read.text("stamp"),
    turnCount: read.int("turnCount"),
    ttl: read.int("ttl"),
    version: read.int("version")
  };
}

/** A whole GAME row: when it expires, how many turns it has, its meta and its body. */
export function readGame(row: Row): {
  readonly body: GameBody;
  readonly meta: GameMeta;
  readonly turnCount: number;
  readonly ttl: number;
} {
  const read = reader(row, "game");
  return { body: read.body() as GameBody, meta: read.meta(), turnCount: read.int("turnCount"), ttl: read.int("ttl") };
}

export const readExpiry = (row: Row): number => reader(row, "game expiry").int("ttl");
export const readVersion = (row: Row): number => reader(row, "game version").int("version");
export const readInvite = (row: Row): GameId => reader(row, "invite code").text("gameId") as GameId;
export const readInviteOf = (row: Row): string => reader(row, "game invite").text("inviteCode");

export function readReport(row: Row): { readonly body: NonNullable<Parts["report"]>; readonly turnCount: number } {
  const read = reader(row, "report");
  return { body: read.body() as NonNullable<Parts["report"]>, turnCount: read.int("turnCount") };
}

export const readTurn = (row: Row): TurnRecord => reader(row, "turn").body() as TurnRecord;

export function readDeadline(row: Row): Deadline {
  const read = reader(row, "deadline");
  return { at: read.int("at"), gameId: read.text("gameId") as GameId, turnNumber: read.int("turnNumber") };
}

export function readConnection(row: Row): Connection {
  const read = reader(row, "connection");
  return {
    connectedAt: read.int("connectedAt"),
    connectionId: read.text("connectionId"),
    gameId: read.text("gameId") as GameId,
    playerId: read.text("playerId") as PlayerId
  };
}

export function readItem(row: Row): StoredLogItem {
  const read = reader(row, "log entry");
  const payload = read.body() as StoredLogItem["payload"];
  return { at: read.int("at"), channel: read.text("channel"), payload, sequence: read.int("sequence") };
}

const statuses: readonly string[] = ["ended", "planning", "stopped"] satisfies readonly GameSummary["status"][];

/** A member row of "my games": its summary (written by `summaryOf`) and its index sort key, for the next page. */
export function readMember(row: Row): { readonly sortKey: string; readonly summary: GameSummary } {
  const shown = row["summary"];
  if (typeof shown !== "object" || shown === null) throw new Error("A stored game list row has no summary.");
  const read = reader(shown as Row, "game list");
  const status = read.text("status");
  if (!statuses.includes(status))
    throw new Error("A stored game list row is not in the shape this code reads (status).");
  const summary: GameSummary = {
    ...read.meta(),
    expiresAt: read.int("expiresAt"),
    factions: read.texts("factions"),
    gameId: read.text("gameId") as GameId,
    scenarioId: read.text("scenarioId"),
    scenarioVersion: read.text("scenarioVersion"),
    status: status as GameSummary["status"],
    timerMinutes: read.int("timerMinutes"),
    turnNumber: read.int("turnNumber")
  };
  return { sortKey: reader(row, "game list").text("GSI1SK"), summary };
}

/** A row's own key, for a delete. */
export function readKey(row: Row): { readonly PK: string; readonly SK: string } {
  const read = reader(row, "key");
  return { PK: read.text("PK"), SK: read.text("SK") };
}
