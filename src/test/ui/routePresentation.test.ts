import { describe, expect, it } from "vitest";
import { initialGameState } from "../../main/engine/resolution";
import type { Scenario, SubTerritoryId } from "../../main/engine/types";
import { selectionRoutes, subTerritoryName } from "../../main/presentation/board/routes";
import { faction, spainWithAir, territory, unit } from "../support/support";

const sub = (id: string): SubTerritoryId => id as SubTerritoryId;

describe("sub-territory names (X5)", () => {
  it("names sub-territories, and throws on one the scenario lacks", () => {
    const scenario = spainWithAir();
    expect(subTerritoryName(scenario, sub("burgos"))).toBe("Burgos");
    expect(() => subTerritoryName(scenario, sub("atlantis"))).toThrow();
  });
});

describe("the offered routes (X5)", () => {
  const scenario = spainWithAir();
  const state = initialGameState(scenario);
  const madrid = territory("madrid");
  const foot = [unit("rep-wad-ras-1"), unit("rep-covadonga-4")];

  it("offers no routes without the allowance module, and none for an empty selection", () => {
    const single: Scenario = { ...scenario, rules: { ...scenario.rules, movement: "single-step" } };
    expect(selectionRoutes(single, state, faction("republic"), madrid, foot, [])).toBeUndefined();
    expect(selectionRoutes(scenario, state, faction("republic"), undefined, foot, [])?.size).toBe(0);
    expect(selectionRoutes(scenario, state, faction("republic"), madrid, [], [])?.size).toBe(0);
    const routes = selectionRoutes(scenario, state, faction("republic"), madrid, foot, []);
    expect(routes?.get(territory("castilla-la-mancha"))?.shape).toBe("step");
  });
});
