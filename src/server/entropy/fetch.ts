import { entropyBytes } from "../../main/engine/rolls";
import type { ResolveEntropy } from "../../main/game/types";

/**
 * The server's entropy port: fresh random bytes on demand (KMS GenerateRandom in the cloud,
 * `crypto.randomBytes` locally). Bytes are returned as data and are never logged. A short or
 * missing answer is an error, never padded.
 */
export interface Entropy {
  /** Resolves with exactly `bytes` fresh random bytes. */
  readonly generate: (bytes: number) => Promise<Uint8Array>;
}

/** Fetches one command's entropy (2 x 32 bytes: the turn's resolution, then the next planning) before the synchronous service runs. */
export async function fetchEntropy(source: Entropy): Promise<ResolveEntropy> {
  const bytes = await source.generate(entropyBytes * 2);
  if (bytes.length !== entropyBytes * 2) throw new Error("The entropy source returned the wrong amount of bytes.");
  return { nextPlanning: bytes.slice(entropyBytes), resolution: bytes.slice(0, entropyBytes) };
}
