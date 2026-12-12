import { describe, expect, it } from "vitest";
import { goalGround, goalStandings, reachesWith } from "../../main/ai/alarm";
import { initialGameState } from "../../main/engine/resolution";
import type { FactionId, ManifestCondition, Scenario, ScenarioId, TerritoryId } from "../../main/engine/types";
import { faction, shippedRegistry, spain, territory } from "../support/support";

// Only the ground a side's goal reads can change whether it holds, so the computer player
// weighs captures elsewhere as no step toward it.

const worldId = "world-war-1938" as ScenarioId;

function withGoal(requires: readonly ManifestCondition[]): { scenario: Scenario; side: FactionId } {
  const base = spain();
  const side = base.factions[0]?.id ?? faction("none");
  return {
    scenario: { ...base, victory: { ...base.victory, goals: { [side]: { ends: true, requires } } } },
    side
  };
}

describe("goal ground", () => {
  it("names the territories ground conditions read, and none for conditions on other things", () => {
    const base = spain();
    const [first, second] = base.territories.map((entry) => entry.id);
    const city = base.cities[0];
    if (first === undefined || second === undefined || city === undefined) throw new Error("fixture");
    const { scenario, side } = withGoal([
      { kind: "holds-territory", territoryId: first },
      {
        kind: "any-of",
        of: [
          { cityId: city.id, kind: "holds-city" },
          { kind: "turn-at-least", turn: 3 }
        ]
      },
      { count: 1, faction: faction("other"), kind: "side-holds-at-most", of: [second] },
      { kind: "holds-airfield", territoryId: second },
      { kind: "turn-at-most", turn: 30 }
    ]);
    expect(goalGround(scenario, side)).toEqual(new Set([first, city.territoryId, second]));
  });

  it("reads the whole map for a side alive or gone, an enemy at the seat, or a building anywhere", () => {
    const leaves: readonly ManifestCondition[] = [
      { kind: "side-alive" },
      { faction: faction("other"), kind: "side-gone" },
      { kind: "enemy-next-to-seat" },
      { buildingId: "fort" as never, kind: "has-building" },
      { kind: "holds-airfield" }
    ];
    for (const leaf of leaves) {
      const { scenario, side } = withGoal([leaf]);
      expect(goalGround(scenario, side)).toBe("all");
    }
  });

  it("a capture off the goal's ground changes nothing: Britain wins by Berlin and Rome alone", () => {
    const { scenario } = shippedRegistry().require(worldId);
    const state = initialGameState(scenario);
    const britain = goalStandings(scenario, state).find((entry) => entry.factionId === faction("united-kingdom"));
    if (britain === undefined) throw new Error("fixture");
    const berlin = territory("brandenburg");
    const rome = territory("rome");
    const elsewhere = "manchuria" as TerritoryId;
    expect(reachesWith(scenario, state, britain, [berlin, rome])).toBe(true);
    expect(reachesWith(scenario, state, britain, [berlin, rome, elsewhere])).toBe(true);
    expect(reachesWith(scenario, state, britain, [berlin, elsewhere])).toBe(false);
    expect(reachesWith(scenario, state, britain, [elsewhere])).toBe(false);
  });
});
