import { describe, expect, it } from "vitest";
import { missionTerritory } from "../../main/engine/air/validation";
import { initialGameState } from "../../main/engine/resolution";
import type {
  AirMission,
  GameState,
  RaisedUnitDefinition,
  Scenario,
  SubTerritoryId,
  UnitTypeId
} from "../../main/engine/types";
import { emptyPlan, isAircraft, planOrders, raidPreview, withOrders } from "../../main/state/planning";
import { faction, move, spainWithAir, territory, unit } from "../support/support";

const sub = (id: string): SubTerritoryId => id as SubTerritoryId;

/** Adds a unit raised in play, as `GameState.raised` carries it. */
function withRaised(state: GameState, id: string, factionId: string, type: string, territoryId: string): GameState {
  const definition: RaisedUnitDefinition = {
    factionId: faction(factionId),
    fullStrength: 300,
    id: unit(id),
    type: type as UnitTypeId
  };
  return {
    ...state,
    raised: { ...state.raised, [id]: definition },
    units: {
      ...state.units,
      [id]: {
        factionId: faction(factionId),
        fatigue: 0,
        id: unit(id),
        morale: { demoralized: false, quietTurns: 0 },
        strength: 300,
        territoryId: territory(territoryId)
      }
    }
  };
}

describe("air orders in the plan (U2, U5)", () => {
  const scenario = spainWithAir();
  const state = initialGameState(scenario);
  const raidBurgos: AirMission = { kind: "raid", subTerritoryId: sub("burgos") };

  it("submits one order per unit: the one given last", () => {
    expect(planOrders(emptyPlan)).toEqual([]);
    const sack = { factionId: faction("republic"), kind: "sack" as const, unitId: unit("rep-general-miaja") };
    const flight = {
      factionId: faction("republic"),
      kind: "air-mission" as const,
      mission: raidBurgos,
      unitId: unit("rep-breguet-bombers")
    };
    expect(
      planOrders(
        withOrders(emptyPlan, [move("republic", "rep-general-miaja", "madrid", "castilla-la-mancha"), sack, flight])
      )
    ).toEqual([sack, flight]);
  });

  it("tells aircraft from ground units", () => {
    expect(isAircraft(scenario, state, unit("rep-breguet-bombers"))).toBe(true);
    expect(isAircraft(scenario, state, unit("rep-general-miaja"))).toBe(false);
    expect(isAircraft(scenario, state, unit("no-such-unit"))).toBe(false);
  });

  it("names the territory a mission flies to", () => {
    expect(missionTerritory(scenario, raidBurgos)).toBe("castilla-y-leon");
    expect(missionTerritory(scenario, { kind: "raid", subTerritoryId: sub("atlantis") })).toBeUndefined();
    expect(missionTerritory(scenario, { kind: "recon", territoryId: territory("aragon") })).toBe("aragon");
  });
});

describe("the raid preview (U3)", () => {
  const scenario = spainWithAir();
  const state = initialGameState(scenario);

  it("reads the raid table into chances that sum to one", () => {
    const preview = raidPreview(scenario, state, unit("rep-breguet-bombers"), sub("burgos"));
    expect(preview?.antiAir).toBe(0);
    expect(preview?.fightersInReach).toBe(0);
    // The table: air eliminated up to 3, nothing hit up to 7, income cut up to 14, building hit up to 20.
    expect(preview?.chances["air-eliminated"]).toBeCloseTo(3 / 20);
    expect(preview?.chances["nothing-hit"]).toBeCloseTo(4 / 20);
    expect(preview?.chances["income-cut"]).toBeCloseTo(7 / 20);
    expect(preview?.chances["building-hit"]).toBeCloseTo(6 / 20);
  });

  it("counts anti-air at the target and enemy fighters that reach it", () => {
    const defended = withRaised(
      withRaised(state, "north-flak", "north", "anti-air-battery", "castilla-y-leon"),
      "north-fighters",
      "north",
      "fighter-squadron",
      "castilla-y-leon"
    );
    const preview = raidPreview(scenario, defended, unit("rep-breguet-bombers"), sub("burgos"));
    expect(preview?.antiAir).toBe(-3);
    expect(preview?.fightersInReach).toBe(1);
    expect(preview?.chances["air-eliminated"]).toBeCloseTo(6 / 20);
    expect(preview?.chances["building-hit"]).toBeCloseTo(3 / 20);
    // The raider's own fighters never intercept it.
    const ownFighters = raidPreview(scenario, state, unit("south-ju52-bombers"), sub("madrid"));
    expect(ownFighters?.fightersInReach).toBe(1);
  });

  it("previews nothing for an unknown unit, target, or a scenario without air rules", () => {
    expect(raidPreview(scenario, state, unit("no-such-unit"), sub("burgos"))).toBeUndefined();
    expect(raidPreview(scenario, state, unit("rep-breguet-bombers"), sub("atlantis"))).toBeUndefined();
    const withoutAir = { ...scenario };
    delete (withoutAir as { air?: unknown }).air;
    expect(raidPreview(withoutAir, state, unit("rep-breguet-bombers"), sub("burgos"))).toBeUndefined();
  });

  it("skips raid-table gaps without a band", () => {
    const gappy: Scenario = {
      ...scenario,
      air: { ...scenario.air!, raidTable: [{ outcome: "income-cut", upTo: 10 }] }
    };
    const preview = raidPreview(gappy, state, unit("rep-breguet-bombers"), sub("burgos"));
    expect(preview?.chances["income-cut"]).toBeCloseTo(0.5);
    expect(preview?.chances["building-hit"]).toBe(0);
  });
});
