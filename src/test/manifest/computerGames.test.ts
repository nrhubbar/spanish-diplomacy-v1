// content-merge: Spain 1936 runs with a Manifest, and the computer plays it (Europe 1805's turn is in thirdCoalition.test.ts). Its own orders are never refused,
// and it finishes items. Whether a game ends in time is a balance question for the sims, not this suite.
import { describe, expect, it } from "vitest";
import type { ScenarioId, TurnOutcome } from "../../main/engine/types";
import { playComputerGame } from "../../sim/engine";
import { shippedRegistry, spainId } from "../support/support";

interface Played {
  /** Orders the engine turned away at the start of a turn: the computer's own mistakes. */
  readonly rejected: readonly TurnOutcome[];
  readonly finished: Readonly<Record<string, number>>;
  readonly turns: number;
}

function play(id: ScenarioId, seed: number, turnLimit: number): Played {
  const { scenario } = shippedRegistry().require(id);
  const rejected: TurnOutcome[] = [];
  const finished: Record<string, number> = {};
  let turns = 0;
  playComputerGame(scenario, seed, turnLimit, ({ result, turn }) => {
    turns = turn;
    for (const outcome of result.outcomes) {
      if (outcome.kind === "rejected-order" || outcome.kind === "manifest-refused") rejected.push(outcome);
      if (outcome.kind === "manifest-completed") finished[outcome.factionId] = (finished[outcome.factionId] ?? 0) + 1;
    }
  });
  return { finished, rejected, turns };
}

describe("computer-only games with the Manifest", () => {
  // A few turns of each seed are enough: every side has finished items within the first handful. The last
  // test reads all three games. Tests in a file run in order.
  const spainTurns = 12;
  const finished: Record<string, number> = {};
  it.each([11, 1001, 1234])(
    `Spain 1936, seed %i, plays ${String(spainTurns)} turns with no order of the computer's refused`,
    (seed) => {
      const game = play(spainId, seed, spainTurns);
      expect(game.turns).toBeGreaterThan(1);
      expect(game.rejected, `seed ${String(seed)}`).toEqual([]);
      for (const [side, count] of Object.entries(game.finished)) finished[side] = (finished[side] ?? 0) + count;
    }
  );

  it("Spain 1936: every side finishes items across those games", () => {
    const sides = shippedRegistry()
      .require(spainId)
      .scenario.factions.map((faction) => faction.id as string);
    for (const side of sides) expect(finished[side] ?? 0, side).toBeGreaterThan(0);
  });
});
