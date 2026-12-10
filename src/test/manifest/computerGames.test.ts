// content-merge: both shipped scenarios run with a Manifest, and the computer plays it. Its own orders are never refused,
// it finishes items, and a Spain game still reaches its end.
import { describe, expect, it } from "vitest";
import type { ScenarioId, TurnOutcome } from "../../main/engine/types";
import { playComputerGame } from "../../sim/engine";
import { shippedRegistry, spainId } from "../support/support";

const europeId = "third-coalition-1805" as ScenarioId;

interface Played {
  /** Orders the engine turned away at the start of a turn: the computer's own mistakes. */
  readonly rejected: readonly TurnOutcome[];
  readonly finished: Readonly<Record<string, number>>;
  readonly turns: number;
  readonly ended: boolean;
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
  return { ended: turns < turnLimit, finished, rejected, turns };
}

describe("computer-only games with the Manifest", () => {
  // One test a game, each under its own cap (a loaded parallel run is about three times slower than
  // one alone); the last test reads all three. Tests in a file run in order.
  const finished: Record<string, number> = {};
  it.each([11, 1001, 1234])(
    "Spain 1936, seed %i, ends before turn 60 with no order of the computer's refused",
    (seed) => {
      const game = play(spainId, seed, 60);
      expect(game.ended, `seed ${String(seed)} ends before turn 60`).toBe(true);
      expect(game.turns).toBeGreaterThan(1);
      expect(game.rejected, `seed ${String(seed)}`).toEqual([]);
      for (const [side, count] of Object.entries(game.finished)) finished[side] = (finished[side] ?? 0) + count;
    },
    300_000
  ); // a cap for a loaded parallel run, not a speed target

  it("Spain 1936: every side finishes items across those games", () => {
    const sides = shippedRegistry()
      .require(spainId)
      .scenario.factions.map((faction) => faction.id as string);
    for (const side of sides) expect(finished[side] ?? 0, side).toBeGreaterThan(0);
  });

  // Europe has 22 sides and no game of it is short: this is the first turns, not the end.
  it("Europe 1805 plays its first turns with no order of the computer's refused, and sides finishing items", () => {
    const game = play(europeId, 11, 3);
    expect(game.rejected).toEqual([]);
    expect(Object.values(game.finished).reduce((total, count) => total + count, 0)).toBeGreaterThan(0);
  }, 180_000);
});
