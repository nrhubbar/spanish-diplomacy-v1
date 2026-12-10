import { gunzipSync, gzipSync } from "node:zlib";
import type { GameId, GameRecord, PlayerId, TurnRecord, TurnReport } from "../../main/game/types";
import { StoreError, type GameMeta, type GameSummary } from "./port";

/**
 * How a record is cut into the pieces a store keeps. A record's turn history grows without bound
 * (about 25 KB a turn in a 1936 game), so the pieces are: the game (everything but history and
 * report), one item for the latest report, and one item for each resolved turn, written once
 * when the turn resolves and read only for history. The report repeats the latest turn's
 * outcome list (about 20 KB) on purpose: a game loaded without history still has its report.
 */

/** The record without its history and report. Holds `planningEntropy`: private to the server. */
export type GameBody = Omit<GameRecord, "report" | "turns">;

export interface Parts {
  readonly game: GameBody;
  readonly report?: TurnReport;
}

/** DynamoDB's largest item is 400 KB. A part this big is refused instead of risking the limit. */
export const itemLimitBytes = 350_000;

/**
 * What a game, report or turn body is kept as: its JSON, gzipped, in a Binary attribute marked `enc = "gzip"`. Items an earlier
 * build wrote (JSON text, no marker) still read. The limit is checked on the STORED size (DynamoDB counts attribute names and
 * values, about 300 bytes of names and keys on top), and the plain size has its own generous cap, so a runaway record, or a
 * body that inflates into a bomb, can be neither stored nor read.
 */
export const gzipMarker = "gzip";
export const maxPlainBytes = 3_000_000;

/** Throws `too-large` when the JSON is past the plain cap, or the gzipped body is past the item limit. */
export function pack(value: unknown, what: string): Uint8Array {
  const text = JSON.stringify(value);
  if (byteLength(text) > maxPlainBytes)
    throw new StoreError("too-large", `${what} is larger than ${String(maxPlainBytes)} bytes before it is compressed.`);
  const packed = gzipSync(Buffer.from(text, "utf8"), { level: 6 });
  if (packed.length > itemLimitBytes)
    throw new StoreError("too-large", `${what} is larger than ${String(itemLimitBytes)} bytes once compressed.`);
  return new Uint8Array(packed.buffer, packed.byteOffset, packed.length);
}

/** A stored body as a value: gzip when `enc` says so, otherwise the plain JSON text of the old format. */
export function unpack(body: string | Uint8Array, enc: string | undefined): unknown {
  if (enc !== gzipMarker) return JSON.parse(body as string);
  return JSON.parse(gunzipSync(body, { maxOutputLength: maxPlainBytes }).toString("utf8"));
}

export const retentionSeconds = 90 * 24 * 60 * 60;

export const byteLength = (text: string): number => new TextEncoder().encode(text).length;

/** Throws `too-large` for a piece that no longer fits an item. */
export function sized(text: string, what: string): string {
  if (byteLength(text) > itemLimitBytes)
    throw new StoreError("too-large", `${what} is larger than ${String(itemLimitBytes)} bytes.`);
  return text;
}

export function splitRecord(record: GameRecord): Parts {
  const game = Object.fromEntries(
    Object.entries(record).filter(([name]) => name !== "report" && name !== "turns")
  ) as GameBody;
  return record.report === undefined ? { game } : { game, report: record.report };
}

export function joinRecord(parts: Parts, turns: readonly TurnRecord[]): GameRecord {
  return { ...parts.game, turns, ...(parts.report === undefined ? {} : { report: parts.report }) };
}

export function summaryOf(record: GameRecord, meta: GameMeta, playerId: PlayerId, expiresAt: number): GameSummary {
  const factions = Object.entries(record.seats).flatMap(([faction, seat]) =>
    seat.kind === "human" && seat.playerId === playerId ? [faction] : []
  );
  return {
    createdAt: meta.createdAt,
    expiresAt,
    factions,
    gameId: record.gameId,
    hostId: meta.hostId,
    inviteCode: meta.inviteCode,
    lastTurnAt: meta.lastTurnAt,
    scenarioId: record.scenarioId,
    scenarioVersion: record.scenarioVersion,
    status: record.status,
    timerMinutes: record.timerMinutes,
    turnNumber: record.state.turnNumber
  };
}

/** The people who hold a seat, once each, in a stable order. */
export function playersOf(record: GameRecord): readonly PlayerId[] {
  const ids = Object.values(record.seats).flatMap((seat) => (seat.kind === "human" ? [seat.playerId] : []));
  return [...new Set(ids)].sort();
}

export const expiryFor = (now: number): number => Math.floor(now / 1000) + retentionSeconds;

/** A channel and a place: the checks every adapter makes before it keeps an entry. */
export function checkItem(channel: string, sequence: number): void {
  if (!/^[a-z][a-z0-9-]{0,99}$/u.test(channel)) throw new StoreError("bad-item", `"${channel}" is not a channel name.`);
  if (!Number.isSafeInteger(sequence) || sequence < 0 || sequence >= 1e12)
    throw new StoreError("bad-item", `${String(sequence)} is not a place in a channel.`);
}

export const pad = (value: number, width: number): string => String(value).padStart(width, "0");

/** Sorts a player's games newest first, in a key a token can carry. */
export const listKey = (meta: GameMeta, gameId: GameId): string => `${pad(meta.createdAt, 15)}#${gameId}`;

export function pageSize(limit: number | undefined, fallback: number, max: number): number {
  const size = limit ?? fallback;
  if (!Number.isInteger(size) || size < 1 || size > max)
    throw new StoreError("bad-item", `A page holds 1 to ${String(max)} items.`);
  return size;
}

export const encodeToken = (key: string): string => Buffer.from(key, "utf8").toString("base64url");

/** A token's key, only if it has the shape `listKey` makes: anything else was not issued by a store. */
export function decodeToken(token: string): { readonly key: string; readonly gameId: GameId } {
  const key = Buffer.from(token, "base64url").toString("utf8");
  const match = /^(\d{15})#(.+)$/su.exec(key);
  if (match === null) throw new StoreError("bad-token", "That page token was not issued by this store.");
  return { gameId: match[2] as GameId, key };
}

/** A game is gone once its expiry (seconds) is not after `now` (milliseconds). */
export const expired = (expiresAt: number, now: number): boolean => expiresAt <= Math.floor(now / 1000);

/** A save is the next version, not any other: a caller that gets this wrong has a bug, not a race. */
export function checkVersion(record: GameRecord, expectedVersion: number): void {
  if (record.version !== expectedVersion + 1)
    throw new StoreError(
      "bad-version",
      `Version ${String(record.version)} does not follow ${String(expectedVersion)}.`
    );
}

/** New turns follow the stored ones one by one, from turn 1. Checked once the stored version is known to be the caller's. */
export function checkTurns(storedTurns: number, newTurns: readonly TurnRecord[]): void {
  newTurns.forEach((turn, index) => {
    if (turn.turnNumber !== storedTurns + index + 1)
      throw new StoreError(
        "bad-item",
        `Turn ${String(turn.turnNumber)} does not follow ${String(storedTurns + index)} stored turns.`
      );
  });
}
