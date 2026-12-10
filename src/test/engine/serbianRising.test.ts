// The Serbian Rising of 1805 holds out and usually takes Belgrade, close to
// history. The engine plays a few turns of the shipped scenario with fixed seeds, the Rising and the
// Porte given their computer players' orders and every other side standing still (the rest of
// Europe is far away). This is no balance sim: it pins what the data was reasoned to give.
import { describe, expect, it } from "vitest";
import { generateComputerSubmission } from "../../main/ai/computerPlayer";
import { initialGameState, resolveTurn } from "../../main/engine/resolution";
import { numericRolls } from "../../main/engine/rolls";
import type {
  FactionId,
  GameState,
  PlayerSubmission,
  ScenarioId,
  SubTerritoryId,
  TurnOutcome
} from "../../main/engine/types";
import { beforePlanning } from "../../main/engine/weather";
import { shippedRegistry } from "../support/support";

const shipped = shippedRegistry().require("third-coalition-1805" as ScenarioId).scenario;
// The starting wars stand (the Porte and the Rising start at war), but not the other sides' starting
// treaties: they bind neither side here, yet the British subsidies change Russia's and Austria's
// treasuries and so the draws the Rising's battles get, which moves these four fixed games.
const scenario = {
  ...shipped,
  diplomacy: { ...shipped.diplomacy!, start: { ...shipped.diplomacy!.start!, treaties: [] } }
};
const serbia = "serbia" as FactionId;
const players: readonly FactionId[] = [serbia, "ottoman-empire" as FactionId];

/** Turn by turn: who holds Belgrade, and how many men the Rising has left. */
function play(
  seed: number,
  turns: number
): readonly { readonly belgrade: FactionId | undefined; readonly men: number }[] {
  const rolls = numericRolls(seed);
  let state: GameState = initialGameState(scenario);
  let history: (readonly TurnOutcome[])[] = [];
  const trail: { belgrade: FactionId | undefined; men: number }[] = [];
  for (let turn = 0; turn < turns; turn += 1) {
    state = beforePlanning(scenario, state, rolls);
    const now = state;
    const submissions = scenario.factions.map((faction, index): PlayerSubmission => ({
      factionId: faction.id,
      orders: players.includes(faction.id)
        ? generateComputerSubmission(scenario, now, faction.id, rolls.computer(now.turnNumber, index), { history })
            .orders
        : []
    }));
    const result = resolveTurn(scenario, state, submissions, rolls);
    history = [...history, result.outcomes];
    state = { ...result.finalState, turnNumber: state.turnNumber + 1 };
    const men = Object.values(state.units)
      .filter((unit) => unit.factionId === serbia)
      .reduce((sum, unit) => sum + unit.strength, 0);
    trail.push({ belgrade: state.subTerritories["belgrade" as SubTerritoryId]?.holder, men });
  }
  return trail;
}

describe("the Serbian Rising of 1805 (Revision 4, item 7)", () => {
  it("holds out, and takes Belgrade in most of four fixed games", () => {
    const games = [1, 2, 3, 4].map((seed) => play(seed, 5));
    const took = games.filter((trail) => trail.some((turn) => turn.belgrade === serbia)).length;
    const wipedEarly = games.filter((trail) => trail.slice(0, 3).some((turn) => turn.men === 0)).length;
    const standing = games.filter((trail) => trail.at(-1)!.men > 0).length;
    // Seeds 2, 3 and 4 take Belgrade on turn 1; seed 1 holds the hills.
    expect(took).toBe(3);
    expect(wipedEarly).toBe(0);
    expect(standing).toBe(4);
  });
});
