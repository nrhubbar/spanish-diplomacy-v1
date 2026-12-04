import { describe, expect, it } from "vitest";
import { planDiplomacy } from "../../../main/ai/diplomacy";
import { markForComputers } from "../../../main/ai/treatyMark";
import { diplomacyOf } from "../../../main/engine/diplomacy/state";
import { entropyRolls } from "../../../main/engine/rolls";
import { generateComputerSubmission } from "../../../main/ai/computerPlayer";
import type { FactionId, GameState, Order } from "../../../main/engine/types";
import { seededEntropy } from "../../../sim/entropy";
import { playComputerGame } from "../../../sim/engine";
import { play } from "./harness";
import { europeScenario, spainScenario, withRules } from "./support";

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
    const tally = play(spainScenario(), seeds(16), 14);
    const rate = tally.broken / tally.formed;
    console.info(`break rate, Spain 1936: ${String(tally.broken)} of ${String(tally.formed)} = ${(rate * 100).toFixed(1)}% over ${String(tally.turns)} turns, ${String(tally.signed)} treaties signed, breaks ${JSON.stringify(tally.kinds)}`);
    expect(tally.formed).toBeGreaterThan(10);
    expect(rate).toBeGreaterThanOrEqual(0.1);
    expect(rate).toBeLessThanOrEqual(0.4);
  }, 300_000);

  it("is between 10% and 40% of the pacts they form, in Europe", () => {
    const tally = play(europeScenario(), seeds(4), 14);
    const rate = tally.broken / tally.formed;
    console.info(`break rate, Europe 1805: ${String(tally.broken)} of ${String(tally.formed)} = ${(rate * 100).toFixed(1)}% over ${String(tally.turns)} turns, ${String(tally.signed)} treaties signed, breaks ${JSON.stringify(tally.kinds)}`);
    expect(tally.formed).toBeGreaterThan(10);
    expect(rate).toBeGreaterThanOrEqual(0.1);
    expect(rate).toBeLessThanOrEqual(0.4);
  }, 900_000);

  it("rarely breaks a pact before turn 6", () => {
    let early = 0;
    let late = 0;
    for (const seed of seeds(8)) {
      playComputerGame(spainScenario(), seed, 12, ({ result, turn }) => {
        for (const outcome of result.outcomes) if (outcome.kind === "promise-broken" && outcome.breach.kind === "attacked") { if (turn < 6) early += 1; else late += 1; }
      });
    }
    expect(early).toBeLessThanOrEqual(late);
  }, 300_000);
});

describe("ultimatums between computers", () => {
  // The default games show no war: the data keeps ultimatums rare. Here they are sent every turn, so the path from sending to answering is walked.
  it.each([["Spain", spainScenario()], ["Europe", europeScenario()]] as const)("%s: a computer is the target of ultimatums, and answers by signing or by refusing, with war", (_name, scenario) => {
    const eager = withRules(scenario, (rules) => ({ ...rules, ultimatum: { ...rules.ultimatum, every: 1, firstTurn: 1, minRatio: 0.2 } }));
    let signed = 0;
    let refused = 0;
    let wars = 0;
    for (const seed of seeds(2)) {
      playComputerGame(eager, seed, 8, ({ result }) => {
        for (const outcome of result.outcomes) {
          if (outcome.kind === "ultimatum-answered") { if (outcome.refusedBy.length === 0) signed += 1; else refused += 1; }
          if (outcome.kind === "war-declared") wars += 1;
        }
      });
    }
    console.info(`ultimatums, ${scenario.id}: ${String(signed)} signed, ${String(refused)} refused, ${String(wars)} wars`);
    expect(signed + refused).toBeGreaterThan(0);
    expect(wars).toBe(refused);
  }, 300_000);
});

describe("the games", () => {
  it("are the same game twice: same seed, same treaties", () => {
    const run = (): string => {
      const states: string[] = [];
      playComputerGame(spainScenario(), 3, 8, ({ result }) => { states.push(JSON.stringify([diplomacyOf(result.finalState), result.outcomes.length])); });
      return states.join("|");
    };
    expect(run()).toBe(run());
  });

  it("add only a few milliseconds a computer side a turn with 22 sides (planning, drafting, marks and notices)", () => {
    const europe = europeScenario();
    const ids = europe.factions.map((faction) => faction.id);
    const boards: GameState[] = [];
    playComputerGame(europe, 4, 5, ({ before }) => { boards.push(before); });
    const rolls = entropyRolls(seededEntropy(2)());
    // Each computer's own planned orders, so keep or break and the ultimatums run as they do in a game.
    const orders = (state: GameState): Partial<Record<FactionId, readonly Order[]>> => Object.fromEntries(ids.map((id, index) => [id, generateComputerSubmission(europe, state, id, rolls.computer(state.turnNumber, index)).orders]));
    const best = (work: (state: GameState) => unknown, state: GameState): number => {
      let least = Number.POSITIVE_INFINITY;
      for (let run = 0; run < 3; run += 1) {
        const started = process.cpuUsage();
        work({ ...state });
        const used = process.cpuUsage(started);
        least = Math.min(least, (used.user + used.system) / 1000);
      }
      return least;
    };
    // Each turn's board, the whole of what the computer players add to it: keep or break, drafts, then marks and notices at the reveal.
    // The orders are the computer players' existing work and are made before the clock starts; only what diplomacy adds is timed.
    const chosen = new Map(boards.map((state) => [state, orders(state)]));
    const costs = boards.map((state) => best((fresh) => {
      const planned = planDiplomacy(europe, fresh, ids, chosen.get(state) ?? {}, {}, rolls);
      return markForComputers(europe, planned.state, ids, rolls);
    }, state));
    const perSide = costs.map((cost) => cost / ids.length);
    console.info(`computer diplomacy, 22 sides: ${perSide.map((cost) => cost.toFixed(2)).join(", ")} ms a computer side on turns 1 to ${String(boards.length)}`);
    // The budget is a few milliseconds a computer side a turn; this holds fifteen: alone it measures 3 ms, and a full parallel test run on a busy machine triples it.
    expect(Math.max(...perSide)).toBeLessThan(15);
  }, 120_000);
});
