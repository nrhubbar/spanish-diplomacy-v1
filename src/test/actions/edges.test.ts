// The action queries at the edges of the rules: unit types that refuse an order, rules switched
// off, a plan with other sides' orders, trucks a force needs, and projects the scenario lacks.
import { describe, expect, it } from "vitest";
import { actionsFor, buildChoices, forcesFor, targetsFor } from "../../main/engine/actions";
import { balanceAfter, withExtra } from "../../main/engine/actions/plan";
import { finishTurn, previewState } from "../../main/engine/actions/production";
import { carrierCapacity } from "../../main/engine/movement/allowance";
import { raisedUnitId } from "../../main/engine/recruitment/unitIds";
import { initialGameState } from "../../main/engine/resolution";
import type {
  GameState,
  Order,
  Scenario,
  TerritoryId,
  UnitState,
  UnitTypeDefinition,
  UnitTypeId
} from "../../main/engine/types";
import { faction, spainWithAir, territory, unit } from "../support/support";

const scenario = spainWithAir();
const start = initialGameState(scenario);
const republic = faction("republic");

/** The scenario with every unit type's orders changed. */
function withOrders(
  world: Scenario,
  change: (orders: UnitTypeDefinition["orders"]) => UnitTypeDefinition["orders"]
): Scenario {
  const unitTypes = world.unitTypes.map((type) => ({ ...type, orders: change(type.orders) }));
  return {
    ...world,
    index: { ...world.index, unitTypes: new Map(unitTypes.map((type) => [type.id, type])) },
    unitTypes
  };
}

function codeOf(world: Scenario, state: GameState, territoryId: TerritoryId, kind: string): string | undefined {
  const offer = actionsFor(world, state, republic, { kind: "place", territoryId }, []).find(
    (each) => each.kind === kind
  );
  return offer === undefined ? undefined : offer.availability.ok ? "ok" : offer.availability.refusal.code;
}

describe("unit types that refuse an order", () => {
  it("refuse Move and Withdraw for every unit when none takes them", () => {
    const still = withOrders(scenario, (orders) => orders.filter((order) => order !== "move"));
    expect(codeOf(still, start, territory("madrid"), "move")).toBe("unit-cannot-move");
    // Nor are they sent anywhere, by their place or target first.
    expect(
      targetsFor(
        still,
        start,
        republic,
        { from: territory("madrid"), kind: "move", unitIds: [unit("rep-wad-ras-1")] },
        []
      )
    ).toEqual([]);
    expect(forcesFor(still, start, republic, territory("castilla-y-leon"), [])).toEqual([]);
    expect(codeOf(still, start, territory("castilla-y-leon"), "invade")).toBe("out-of-reach");
    expect(
      codeOf(
        withOrders(scenario, (orders) => orders.filter((order) => order !== "withdraw")),
        start,
        territory("asturias"),
        "withdraw"
      )
    ).toBe("unit-cannot-withdraw");
  });
});

describe("air missions switched off", () => {
  it("refuse every mission, and an aircraft or a ground unit asked for targets has none", () => {
    const grounded: Scenario = { ...scenario, rules: { ...scenario.rules, air: "none" } };
    expect(codeOf(grounded, start, territory("madrid"), "patrol")).toBe("order-unavailable");
    expect(codeOf(grounded, start, territory("madrid"), "support")).toBe("order-unavailable");
    expect(
      targetsFor(scenario, start, republic, { kind: "fly", mission: "patrol", unitId: unit("rep-wad-ras-1") }, [])
    ).toEqual([]);
    expect(
      targetsFor(scenario, start, republic, { kind: "fly", mission: "patrol", unitId: unit("nobody") }, [])
    ).toEqual([]);
  });
});

describe("the plan", () => {
  it("is priced for the faction alone, its Replenish orders against the carry", () => {
    const worn: GameState = {
      ...start,
      units: { ...start.units, [unit("rep-otumba-9")]: { ...start.units[unit("rep-otumba-9")]!, strength: 1 } }
    };
    const foreign: Order = {
      factionId: faction("north"),
      kind: "recruit",
      territoryId: territory("navarra"),
      unitTypeId: "infantry-regiment" as UnitTypeId
    };
    const replenish: Order = { factionId: republic, kind: "replenish", unitId: unit("rep-otumba-9") };
    expect(balanceAfter(scenario, worn, republic, [foreign])).toEqual(start.treasuries[republic]);
    const after = balanceAfter(scenario, worn, republic, [replenish]);
    expect(after).not.toEqual(start.treasuries[republic]);
    expect(balanceAfter(scenario, { ...worn, treasuries: {} }, republic, [replenish])).toBeUndefined();
    // A faction without a treasury builds from nothing taken off.
    const bare: GameState = { ...start, treasuries: {} };
    expect(previewState(scenario, bare, republic, [])).toBe(bare);
  });

  it("gives a unit the proposal's order in place of its planned one", () => {
    const planned: readonly Order[] = [
      { factionId: republic, kind: "disband", unitId: unit("rep-wad-ras-1") },
      {
        factionId: republic,
        kind: "recruit",
        territoryId: territory("madrid"),
        unitTypeId: "infantry-regiment" as UnitTypeId
      }
    ];
    const extra: readonly Order[] = [{ factionId: republic, kind: "replenish", unitId: unit("rep-wad-ras-1") }];
    expect(withExtra(planned, extra)).toEqual([planned[1], extra[0]]);
  });
});

describe("a force that needs its trucks", () => {
  it("takes the trucks along with a unit that reaches only by Motor, and leaves a unit that can't attack", () => {
    // No trains anywhere; Valencia holds two units on foot, one demoralized, and a truck.
    const roads: Scenario["linkModifiers"] = { ...scenario.linkModifiers };
    delete (roads as { rail?: unknown }).rail;
    const world: Scenario = { ...scenario, linkModifiers: roads };
    const valencia = territory("valencia");
    const truck = world.unitTypes.find((type) => type.id === "truck-column")!;
    const id = raisedUnitId(republic, truck.id, 1);
    const lorry: UnitState = {
      factionId: republic,
      fatigue: 0,
      id,
      morale: { demoralized: false, quietTurns: 0 },
      strength: truck.recruit!.establishment,
      territoryId: valencia
    };
    const state: GameState = {
      ...start,
      raised: {
        ...start.raised,
        [id]: { factionId: republic, fullStrength: truck.recruit!.establishment, id, serial: 1, type: truck.id }
      },
      units: {
        ...start.units,
        [id]: lorry,
        [unit("rep-guadalajara-10")]: {
          ...start.units[unit("rep-guadalajara-10")]!,
          morale: { demoralized: true, quietTurns: 0 }
        }
      }
    };
    expect(carrierCapacity(world, state, id)).toBe(2);
    const force = forcesFor(world, state, republic, territory("castilla-y-leon"), []).find(
      (each) => each.from === valencia
    );
    expect(force?.unitIds).toEqual(["rep-otumba-9", id]);
    expect(force?.routes.map((choice) => choice.modeId)).toEqual(["motor"]);
  });
});

describe("projects", () => {
  it("an unknown project takes a turn, and an unknown territory has nothing to build", () => {
    const unknown = { a: "x", b: "y", kind: "link", work: "nothing" } as unknown as Parameters<typeof finishTurn>[3];
    expect(finishTurn(scenario, 4, [], unknown)).toBe(4);
    expect(buildChoices(scenario, start, republic, territory("nowhere"), [])).toEqual([]);
  });
});
