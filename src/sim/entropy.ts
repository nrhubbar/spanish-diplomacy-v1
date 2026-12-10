import { entropyBytes } from "../main/engine/rolls";
import { hmacSha256 } from "../main/engine/sha256";
import type { EntropyPort } from "../main/game/types";

/**
 * The balance harness's and the tests' entropy: a fixed sequence of per-turn 32-byte draws made
 * from a number, so `--seed 7` plays the same game every time. The seed lives only here; the
 * game record never holds it, and the engine only ever sees the bytes of one turn.
 */
export function seededEntropy(seed: number): EntropyPort {
  let drawn = 0;
  return () => {
    const words = hmacSha256(`sim-entropy:${String(seed)}`, String(drawn));
    drawn += 1;
    return Uint8Array.from(
      words.flatMap((word) => [word >>> 24, (word >>> 16) & 255, (word >>> 8) & 255, word & 255])
    ).slice(0, entropyBytes);
  };
}
