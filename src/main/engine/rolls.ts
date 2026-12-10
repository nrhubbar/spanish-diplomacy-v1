import { type RollKind, rollStream } from "./dice";
import { deriveSeed, type RandomSource, seededRandom } from "./random";
import { hmacSha256 } from "./sha256";

/**
 * Where a game's chance comes from: one independent stream per kind of roll, turn and index.
 * Only whoever resolves turns holds one; a player's copy of the game never does.
 */
export interface RollSource {
  /** A computer player's own stream for a turn, by its faction's index in the scenario. */
  readonly computer: (turnNumber: number, factionIndex: number) => RandomSource;
  readonly stream: (kind: RollKind, turnNumber: number, index: number) => RandomSource;
}

/**
 * A 32-bit source for engine unit tests that pin one number. Its seed can be worked out from the
 * dice a player sees, so no game uses it: games draw from `entropyRolls`.
 */
export function numericRolls(seed: number): RollSource {
  return {
    computer: (turnNumber, factionIndex) => seededRandom(deriveSeed(seed, turnNumber, factionIndex)),
    stream: (kind, turnNumber, index) => rollStream(seed, kind, turnNumber, index)
  };
}

const wordsPerBlock = 8;

/** HMAC-SHA-256 in counter mode over the stream's name. */
function keyedStream(key: string, name: string): RandomSource {
  let block: readonly number[] = [];
  let drawn = 0;
  return () => {
    const position = drawn % wordsPerBlock;
    if (position === 0) block = hmacSha256(key, `${name}:${String(drawn / wordsPerBlock)}`);
    drawn += 1;
    return (block[position] ?? 0) / 0x100000000;
  };
}

/** Every turn's entropy is this many bytes (256 bits). */
export const entropyBytes = 32;

/** Bytes as lowercase hex, for the record. */
export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** The bytes of a hex string made by `toHex`. */
export function fromHex(text: string): Uint8Array {
  if (!/^(?:[0-9a-f]{2})*$/.test(text)) throw new Error("Entropy is not lowercase hex.");
  return Uint8Array.from(text.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));
}

/**
 * One turn's dice from the 32 bytes of entropy drawn for that turn alone. The bytes are the HMAC
 * key; every stream is named by its kind, turn and index, so no two streams share draws and the
 * draws reveal nothing about the bytes. The engine only receives the bytes: whoever resolves the
 * turn fetches them (`game/types.ts` `EntropyPort`).
 */
export function entropyRolls(bytes: Uint8Array): RollSource {
  if (bytes.length !== entropyBytes)
    throw new Error(`A turn's entropy is ${String(entropyBytes)} bytes, not ${String(bytes.length)}.`);
  const key = toHex(bytes);
  return {
    computer: (turnNumber, factionIndex) => keyedStream(key, `computer:${String(turnNumber)}:${String(factionIndex)}`),
    stream: (kind, turnNumber, index) => keyedStream(key, `${kind}:${String(turnNumber)}:${String(index)}`)
  };
}

/** A roll source, or the seed of a `numericRolls` one. */
export type Rolls = number | RollSource;

export function rollSource(rolls: Rolls): RollSource {
  return typeof rolls === "number" ? numericRolls(rolls) : rolls;
}
