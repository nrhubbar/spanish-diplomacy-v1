import { createHash } from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";
import type { Entropy } from "../../app/ports";

/**
 * TEST ONLY, local platform only: dice a test can repeat. A request that carries a seed (the dev
 * server reads `x-dev-seed` on CreateGame) runs inside `run(seed, ...)`. The first time the worker
 * asks for entropy for a game (`generate(bytes, gameId, turn)`) inside that run, the game is bound to
 * the seed; from then on the bytes for each turn (0 is setup), in any later request, come from the seed
 * and the turn alone (not the game's id, which is random, and not how many draws came before), so a job
 * tried again, or a lost race, rolls the same dice. Games with no seed, and draws that name no game
 * (invite codes), stay random. Seeds are per game, so suites in parallel do not share.
 *
 * The cloud platform has no such thing: its entropy port ignores the game, and the Lambda adapter
 * refuses a request that sends the header.
 */
export interface SeedEntropy extends Entropy {
  /** Runs `work` so that the first game it asks entropy for is bound to `seed`. */
  readonly run: <T>(seed: string, work: () => T) => T;
}

/** A seed is a short plain word a test makes up. */
export const seedPattern = /^[\w.-]{1,64}$/u;

function stream(seed: string, turn: number, bytes: number): Uint8Array {
  const out = new Uint8Array(bytes);
  for (let block = 0; block * 32 < bytes; block += 1) {
    const hash = createHash("sha256")
      .update(`${seed}|${String(turn)}|${String(block)}`)
      .digest();
    out.set(hash.subarray(0, Math.min(32, bytes - block * 32)), block * 32);
  }
  return out;
}

export function seededEntropy(base: Entropy): SeedEntropy {
  const pending = new AsyncLocalStorage<{ seed: string; bound: boolean }>();
  const games = new Map<string, string>();
  return {
    generate: (bytes, game, turn) => {
      if (game === undefined) return base.generate(bytes);
      let seed = games.get(game);
      const asked = pending.getStore();
      if (seed === undefined && asked !== undefined && !asked.bound) {
        asked.bound = true;
        seed = asked.seed;
        games.set(game, seed);
      }
      if (seed === undefined) return base.generate(bytes);
      return Promise.resolve(stream(seed, turn ?? 0, bytes));
    },
    run: (seed, work) => pending.run({ bound: false, seed }, work)
  };
}
