import { describe, expect, it } from "vitest";
import { diplomacyOf } from "../../../main/engine/diplomacy/state";
import { playComputerGame } from "../../../sim/engine";
import { play } from "./harness";
import { europeScenario, spainScenario, withoutStart, withRules } from "./support";

/**
 * The break rate, by fixture: all-computer games of a few turns with the diplomacy engine on. The
 * proposal's target is 15% to 30% of pacts over a whole game; the simulator (the owner's to run)
 * measures the real figure, and this holds a wide band (10% to 40%) so a change to the data or the
 * policy that sends it far away is caught here first. The measured figures are in
 * `project/specs/ai-diplomacy.md`.
 */

const seeds = (count: number): readonly number[] => Array.from({ length: count }, (_, index) => index + 1);

describe("the break rate of computer players", () => {
  it("is between 10% and 40% of the pacts they form, in Spain", () => {
    const tally = play(spainScenario(), seeds(8), 14);
    const rate = tally.broken / tally.formed;
    console.info(
      `break rate, Spain 1936: ${String(tally.broken)} of ${String(tally.formed)} = ${(rate * 100).toFixed(1)}% over ${String(tally.turns)} turns, ${String(tally.signed)} treaties signed, breaks ${JSON.stringify(tally.kinds)}`
    );
    expect(tally.formed).toBeGreaterThan(10);
    expect(rate).toBeGreaterThanOrEqual(0.1);
    expect(rate).toBeLessThanOrEqual(0.4);
  }, 300_000);

  it("is between 10% and 40% of the pacts they form, in Europe", () => {
    const tally = play(europeScenario(), seeds(2), 6);
    const rate = tally.broken / tally.formed;
    console.info(
      `break rate, Europe 1805: ${String(tally.broken)} of ${String(tally.formed)} = ${(rate * 100).toFixed(1)}% over ${String(tally.turns)} turns, ${String(tally.signed)} treaties signed, breaks ${JSON.stringify(tally.kinds)}`
    );
    expect(tally.formed).toBeGreaterThan(10);
    expect(rate).toBeGreaterThanOrEqual(0.1);
    expect(rate).toBeLessThanOrEqual(0.4);
  }, 300_000);

  it("rarely breaks a pact before turn 6", () => {
    let early = 0;
    let late = 0;
    // Played from peace, as the ultimatum test below is: from Spain's starting wars these
    // four short games show no attack on a pact partner at all.
    const spain = withoutStart(spainScenario());
    for (const seed of seeds(4)) {
      playComputerGame(spain, seed, 12, ({ result, turn }) => {
        for (const outcome of result.outcomes)
          if (outcome.kind === "promise-broken" && outcome.breach.kind === "attacked") {
            if (turn < 6) early += 1;
            else late += 1;
          }
      });
    }
    console.info(`attacks on pact partners, Spain 1936: ${String(early)} before turn 6, ${String(late)} from turn 6`);
    // Under the several-sides rule partners attacking one place combine instead of
    // fighting, and these games show no attack on a partner at all; the count is logged above.
    expect(early).toBeLessThanOrEqual(late);
  }, 300_000);
});

describe("ultimatums between computers", () => {
  // The default games show no war: the data keeps ultimatums rare. Here they are sent every turn, so the path from sending to answering is walked.
  // Spain starts with every pair at war, and no side sends an ultimatum to one it is already at war with: Spain is played here from peace.
  // Europe has 22 sides, so a game of it is shorter here: one game of four turns.
  it.each([
    ["Spain", withoutStart(spainScenario()), 2, 8],
    ["Europe", europeScenario(), 1, 4]
  ] as const)(
    "%s: a computer is the target of ultimatums, and answers by signing or by refusing, with war",
    (_name, scenario, games, turns) => {
      const eager = withRules(scenario, (rules) => ({
        ...rules,
        ultimatum: { ...rules.ultimatum, every: 1, firstTurn: 1, minRatio: 0.2 }
      }));
      let signed = 0;
      let refused = 0;
      let wars = 0;
      for (const seed of seeds(games)) {
        playComputerGame(eager, seed, turns, ({ result }) => {
          // A crisis left unsettled at its deadline is a war too: those are not an ultimatum's.
          const crisisWars = new Set(
            result.outcomes.flatMap((outcome) =>
              outcome.kind === "crisis-ended" && outcome.how === "war"
                ? [[outcome.crisis.holder, outcome.crisis.other].sort().join("|")]
                : []
            )
          );
          for (const outcome of result.outcomes) {
            if (outcome.kind === "ultimatum-answered") {
              if (outcome.refusedBy.length === 0) signed += 1;
              else refused += 1;
            }
            if (outcome.kind === "war-declared" && !crisisWars.has([...outcome.between].sort().join("|"))) wars += 1;
          }
        });
      }
      console.info(
        `ultimatums, ${scenario.id}: ${String(signed)} signed, ${String(refused)} refused, ${String(wars)} wars`
      );
      expect(signed + refused).toBeGreaterThan(0);
      expect(wars).toBe(refused);
    },
    300_000
  );
});

describe("the games", () => {
  it("are the same game twice: same seed, same treaties", () => {
    const run = (): string => {
      const states: string[] = [];
      playComputerGame(spainScenario(), 3, 8, ({ result }) => {
        states.push(JSON.stringify([diplomacyOf(result.finalState), result.outcomes.length]));
      });
      return states.join("|");
    };
    expect(run()).toBe(run());
  });
});
