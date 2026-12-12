import { entropyBytes } from "../../main/engine/rolls";
import type { ResolveEntropy } from "../../main/game/types";

/**
 * The server's entropy port: fresh random bytes on demand (KMS GenerateRandom in the cloud,
 * `crypto.randomBytes` locally). Bytes are returned as data and are never logged. A short or
 * missing answer is an error, never padded.
 */
export interface Entropy {
  /**
   * Resolves with exactly `bytes` fresh random bytes. `game` and `turn` (0 for setup) name what the bytes
   * are for, when something does: the cloud ignores them; the local server uses them to give a seeded
   * test game the same bytes for the same turn, however often the work is tried again.
   */
  readonly generate: (bytes: number, game?: string, turn?: number) => Promise<Uint8Array>;
}

/** Fetches one command's entropy (2 x 32 bytes: the turn's resolution, then the next planning) before the synchronous service runs. */
export async function fetchEntropy(source: Entropy, game?: string, turn?: number): Promise<ResolveEntropy> {
  const bytes = await source.generate(entropyBytes * 2, game, turn);
  if (bytes.length !== entropyBytes * 2) throw new Error("The entropy source returned the wrong amount of bytes.");
  return { nextPlanning: bytes.slice(entropyBytes), resolution: bytes.slice(0, entropyBytes) };
}
