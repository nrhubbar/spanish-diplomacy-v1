import { describe, expect, it } from "vitest";
import { generateComputerSubmission } from "../../main/ai/computerPlayer";
import { holdsThisTurn } from "../../main/ai/stance";
import { seededRandom } from "../../main/engine/random";
import { initialGameState } from "../../main/engine/resolution";
import type { AiProfile, FactionId, GameState, Scenario } from "../../main/engine/types";
import { faction, spain } from "../support/support";

const north = faction("north");
const republic = faction("republic");

function withProfile(scenario: Scenario, id: FactionId, change: Partial<AiProfile>): Scenario {
  const profile = scenario.ai.profiles[id] as AiProfile;
  return {
    ...scenario,
    ai: { ...scenario.ai, profiles: { ...scenario.ai.profiles, [id]: { ...profile, ...change } } }
  };
}

const at = (state: GameState, turnNumber: number, fought?: GameState["fought"]): GameState => ({
  ...state,
  turnNumber,
  ...(fought === undefined ? {} : { fought })
});

describe("a computer side that holds until a turn or until attacked", () => {
  const base = spain();
  const opening = initialGameState(base);

  it("fights when its stance is not hold", () => {
    expect(holdsThisTurn(base, opening, north)).toBe(false);
  });

  it("holds for good with no end given", () => {
    const scenario = withProfile(base, north, { stance: "hold" });
    expect(holdsThisTurn(scenario, at(opening, 40, [[republic, north]]), north)).toBe(true);
  });

  it("holds until the turn it is given, then fights", () => {
    const scenario = withProfile(base, north, { stance: "hold", holdUntil: { turn: 5 } });
    expect(holdsThisTurn(scenario, at(opening, 4), north)).toBe(true);
    expect(holdsThisTurn(scenario, at(opening, 5), north)).toBe(false);
    // A battle does not end a hold that waits only for the turn.
    expect(holdsThisTurn(scenario, at(opening, 4, [[republic, north]]), north)).toBe(true);
  });

  it("holds until another side has fought it", () => {
    const scenario = withProfile(base, north, { stance: "hold", holdUntil: { attacked: true, turn: 30 } });
    expect(holdsThisTurn(scenario, at(opening, 2), north)).toBe(true);
    expect(holdsThisTurn(scenario, at(opening, 2, [[republic, faction("south")]]), north)).toBe(true);
    expect(holdsThisTurn(scenario, at(opening, 2, [[republic, north]]), north)).toBe(false);
  });

  it("sends no attack while it holds, and attacks once the hold has ended", () => {
    const scenario = withProfile(base, north, { stance: "hold", holdUntil: { turn: 3 } });
    const owned = (state: GameState, id: string): boolean => {
      const control = state.control[id as keyof GameState["control"]];
      return control?.kind === "controlled" && control.factionId === north;
    };
    const outside = (state: GameState): number =>
      generateComputerSubmission(scenario, state, north, seededRandom(7)).orders.filter(
        (order) => order.kind === "move" && !owned(state, order.to)
      ).length;
    expect(outside(at(opening, 1))).toBe(0);
    expect(outside(at(opening, 3))).toBeGreaterThan(0);
  });
});
