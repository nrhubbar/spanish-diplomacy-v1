// What a defender could bring into a place this turn.
import { isGeneralUnit } from "../../main/engine/units/lookup";
import { describe, expect, it } from "vitest";
import { forcesFor } from "../../main/engine/actions";
import { fightingValue } from "../../main/engine/d20/rules";
import { reachableDefence } from "../../main/engine/d20/reach";
import { initialGameState } from "../../main/engine/resolution";
import type { GameState } from "../../main/engine/types";
import { faction, spainWithAir, territory } from "../support/support";

const scenario = spainWithAir();
const start = initialGameState(scenario);
const north = faction("north");
const leon = territory("castilla-y-leon");

describe("reachableDefence", () => {
  it("counts the defender's units elsewhere that could move in, with their summed defence", () => {
    const reach = reachableDefence(scenario, start, leon, north);
    const forces = forcesFor(scenario, start, north, leon, []).filter((force) => force.availability.ok);
    expect(reach.from).toEqual(forces.map((force) => force.from));
    expect(reach.from).not.toContain(leon);
    expect(reach.unitIds.length).toBeGreaterThan(0);
    const summed = reach.unitIds.reduce(
      (sum, id) =>
        sum +
        (isGeneralUnit(scenario, start.raised, id)
          ? 0
          : fightingValue(scenario, start.raised, start.units[id]!, "defence")),
      0
    );
    expect(reach.defence).toBe(summed);
    expect(reach.defence).toBeGreaterThan(0);
  });

  it("is the same on the same state, and nothing for a side with no units", () => {
    expect(reachableDefence(scenario, start, leon, north)).toEqual(reachableDefence(scenario, start, leon, north));
    const empty: GameState = {
      ...start,
      units: Object.fromEntries(Object.entries(start.units).filter(([, unit]) => unit.factionId !== north))
    };
    expect(reachableDefence(scenario, empty, leon, north)).toEqual({ defence: 0, from: [], unitIds: [] });
  });
});
