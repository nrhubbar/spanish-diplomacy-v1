import { describe, expect, it } from "vitest";
import { consistentPlans, planManifest } from "../../main/ai/manifest/plan";
import { isHostile, leafMet, unlockedTypes } from "../../main/engine/manifest/conditions";
import {
  buildingTargets,
  changedGrade,
  gatedTypes,
  itemAirRoll,
  placeNeeds,
  priceFor
} from "../../main/engine/manifest/effects";
import { manifestHooks } from "../../main/engine/manifest/hooks";
import { manifestMorale, manifestReveal, manifestTraining } from "../../main/engine/manifest/phases";
import { slotCount } from "../../main/engine/manifest/slots";
import { itemStatus } from "../../main/engine/manifest/status";
import { startDraft } from "../../main/engine/phases/draft";
import type { FactionId, GameState, ManifestLeaf, ManifestState, Scenario, UnitId } from "../../main/engine/types";
import { blue, item, manifest, put, red, res, scenario, start, submissions } from "./helpers";

const leaf = (kind: string, data: object = {}): ManifestLeaf => ({ kind, ...data }) as ManifestLeaf;
const entryState = (state: GameState, factionId: FactionId, change: object): GameState => {
  const m = state.manifest as ManifestState;
  return {
    ...state,
    manifest: { ...m, factions: { ...m.factions, [factionId]: { ...m.factions[factionId]!, ...change } } }
  };
};
const draftOf = (scene: Scenario, state: GameState) =>
  startDraft({
    dice: () => () => 0.5,
    scenario: scene,
    start: state,
    streams: () => () => 0.5,
    submissions: submissions([])
  });
const variant = (change: { readonly [K in keyof Scenario]?: Scenario[K] | undefined }): Scenario =>
  ({ ...scenario, ...change }) as Scenario;

describe("every condition, one by one", () => {
  const meet = (condition: ManifestLeaf, state: GameState = start(), who: FactionId = red): boolean =>
    leafMet(scenario, state, who, condition);

  it("holds-airfield, has-building, holds-city, turns, unlocked and closed items", () => {
    const state = start();
    expect(meet(leaf("holds-airfield"))).toBe(false);
    const field = {
      ...state,
      subTerritories: put(state.subTerritories, "west-hills", {
        ...state.subTerritories["west-hills" as never]!,
        buildings: ["airfield"]
      })
    } as GameState;
    expect(meet(leaf("holds-airfield"), field)).toBe(true);
    expect(meet(leaf("holds-airfield", { territoryId: "westfold" }), field)).toBe(true);
    expect(meet(leaf("holds-airfield", { territoryId: "highlands" }), field)).toBe(false);
    expect(meet(leaf("has-building", { buildingId: "barracks" }))).toBe(true);
    expect(meet(leaf("has-building", { buildingId: "barracks", territoryId: "highlands" }))).toBe(false);
    expect(meet(leaf("holds-city", { cityId: "west-town" }))).toBe(true);
    expect(meet(leaf("turn-at-most", { turn: 1 }))).toBe(true);
    expect(meet(leaf("turn-at-most", { turn: 0 }))).toBe(false);
    expect(meet(leaf("unlocked", { unitTypeId: "tank" }))).toBe(false);
    expect([
      ...unlockedTypes(scenario, entryState(state, red, { done: { "tank-doctrine": { count: 1, turn: 1 } } }), red)
    ]).toEqual(["tank"]);
    expect(meet(leaf("item-excluded", { itemId: "ghost" }))).toBe(false);
  });

  it("hostility: those fought, and those holding ground that was yours, in a game with and without sub-territories", () => {
    expect(isHostile(scenario, start(), red, red)).toBe(false);
    expect(isHostile(scenario, start(), red, blue)).toBe(false);
    expect(isHostile(scenario, { ...start(), fought: [[red, blue]] }, blue, red)).toBe(true);
    const plain = variant({ subTerritories: [] });
    const state = start();
    expect(isHostile(plain, state, red, blue)).toBe(false);
    expect(
      isHostile(
        plain,
        { ...state, control: put(state.control, "westfold", { kind: "controlled", factionId: blue }) },
        red,
        blue
      )
    ).toBe(true);
    expect(
      isHostile(
        plain,
        { ...state, control: put(state.control, "westfold", { kind: "contested", factionIds: [red, blue] }) },
        red,
        blue
      )
    ).toBe(false);
  });

  it("a side with no seat has no enemy next to it", () => {
    const seatless = variant({
      index: {
        ...scenario.index,
        factions: new Map(
          [...scenario.index.factions].map(([id, faction]) => [id, { ...faction, seatTerritoryId: undefined } as never])
        )
      }
    });
    expect(leafMet(seatless, { ...start(), fought: [[red, blue]] }, red, leaf("enemy-next-to-seat"))).toBe(false);
  });
});

describe("effects at their edges", () => {
  it("air roll: only air modifiers, only fighters", () => {
    const fighter = { air: { missions: ["patrol"], range: 1 } } as never;
    const drilled = entryState(start(), red, { done: { drill: { count: 1, turn: 1 } } });
    expect(itemAirRoll(scenario, drilled, red, fighter)).toBe(0);
    expect(itemAirRoll(scenario, drilled, red, undefined)).toBe(0);
  });

  it("gating: only types an item of the faction unlocks", () => {
    expect([...gatedTypes(scenario, red)]).toEqual(["tank"]);
    expect([...gatedTypes(variant({ manifest: undefined }), red)]).toEqual([]);
  });

  it("prices: amounts floor at 1, shares never zero a price, a free price stays free", () => {
    const priced = (effects: object[]): Scenario => ({
      ...scenario,
      manifest: {
        ...scenario.manifest!,
        items: scenario.manifest!.items.map((entry) =>
          entry.id === "drill" ? { ...entry, effects: effects as never } : entry
        )
      }
    });
    const done = entryState(start(), red, { done: { drill: { count: 1, turn: 1 } } });
    const amount = priced([{ kind: "cost-modifier", target: "unit", id: "foot", resource: "funds", amount: 9 }]);
    expect(priceFor(amount, done, red, "unit", "foot", res({ funds: 4 }))).toEqual({ funds: 1 });
    expect(priceFor(amount, done, red, "unit", "foot", res({ funds: 0 }))).toEqual({ funds: 0 });
    expect(priceFor(amount, done, red, "unit", "foot", res({ manpower: 2 }))).toEqual({ funds: 0, manpower: 2 });
  });

  it("grade rows: demoralization alone, and the better of two", () => {
    const rows = (effects: object[]): Scenario => ({
      ...scenario,
      manifest: {
        ...scenario.manifest!,
        items: scenario.manifest!.items.map((entry) =>
          entry.id === "drill" ? { ...entry, effects: effects as never } : entry
        )
      }
    });
    const done = entryState(start(), red, { done: { drill: { count: 1, turn: 1 } } });
    const row = { demoralized: "all" as const, lossPercent: 10 };
    const half = rows([
      { kind: "battle-grade-modifier", side: "attacker", gradeId: "attack-checked", demoralized: "half" }
    ]);
    expect(changedGrade(half, done, [red], "attacker", "attack-checked", row)?.effect).toEqual({
      demoralized: "half",
      lossPercent: 10
    });
    const none = rows([
      { kind: "battle-grade-modifier", side: "attacker", gradeId: "attack-checked", demoralized: "none" }
    ]);
    expect(
      changedGrade(none, done, [red], "attacker", "attack-checked", { demoralized: "half", lossPercent: 10 })?.effect
        .demoralized
    ).toBe("none");
    expect(
      changedGrade(none, done, [red], "attacker", "attack-checked", { demoralized: "none", lossPercent: 10 })
    ).toBeUndefined();
  });

  it("buildings: waiting places read as one condition or a choice, and a site must allow the building", () => {
    const grant = (at: string[], buildingId = "barracks") =>
      ({ at, buildingId, kind: "grant-building" as const }) as never;
    const waiting = { ...scenario.manifest!.items[0]!, effects: [grant(["highlands", "harbor"])] };
    expect(placeNeeds(scenario, start(), blue, { ...waiting, effects: [grant(["westfold"])] })).toEqual([
      { kind: "holds-territory", territoryId: "westfold" }
    ]);
    expect(
      placeNeeds(scenario, start(), blue, { ...waiting, effects: [grant(["westfold", "highlands"])] })
    ).toMatchObject([{ kind: "any-of" }]);
    expect(buildingTargets(scenario, start(), red, grant(["westfold"], "foreign-office"))).toEqual({
      ready: true,
      sites: ["west-town-quarter"]
    });
    expect(buildingTargets(scenario, start(), red, grant(["highlands"], "palace"))).toEqual({
      ready: false,
      sites: []
    });
  });
});

describe("hooks, slots and statuses at their edges", () => {
  it("a replenish bonus for a unit that is gone is no bonus", () => {
    expect(
      manifestHooks.replenishBonus?.({
        scenario,
        state: start(),
        territoryId: "westfold" as never,
        unitId: "ghost" as UnitId
      })
    ).toEqual({ capShare: 0, discount: {} });
  });

  it("a building with other effects gives no slot", () => {
    const state = start();
    const airfield = {
      ...state,
      subTerritories: put(state.subTerritories, "west-hills", {
        ...state.subTerritories["west-hills" as never]!,
        buildings: ["airfield"]
      })
    } as GameState;
    expect(slotCount(scenario, airfield, red)).toBe(1);
    expect(slotCount(variant({ manifest: undefined }), start(), red)).toBe(0);
  });

  it("an active item with no progress entry reads as no progress", () => {
    const state = entryState(start(), red, { slots: [item("loan"), null] });
    expect(
      itemStatus(
        scenario,
        state,
        red,
        scenario.manifest!.items.find((entry) => entry.id === "loan")!
      )
    ).toEqual({ progress: 0, slot: 0, state: "active" });
  });
});

describe("the turn's parts at their edges", () => {
  it("do nothing for a game saved before Manifesting", () => {
    const old = { ...start(), manifest: undefined } as unknown as GameState;
    const draft = draftOf(scenario, old);
    expect(manifestReveal(draft)).toBe(draft);
    expect(manifestMorale(draft)).toBe(draft);
    expect(manifestTraining(draft)).toBe(draft);
  });

  it("an active item with no progress entry gains its first turn", () => {
    const state = entryState(start(), red, { slots: [item("drill"), null] });
    const after = manifestTraining(draftOf(scenario, state));
    expect(after.events.some((event) => event.kind === "manifest-completed" && event.itemId === "drill")).toBe(true);
  });

  it("a rally recovers several units in id order", () => {
    const state = entryState(start(), red, { done: { militias: { count: 1, turn: 1 } } });
    const tired = {
      ...state,
      units: Object.fromEntries(
        Object.entries(state.units).map(([id, unit]) => [
          id,
          unit.factionId === red ? { ...unit, morale: { demoralized: true, quietTurns: 0 } } : unit
        ])
      )
    } as GameState;
    const rallied = manifestMorale(draftOf(scenario, tired)).events.find((event) => event.kind === "manifest-rallied");
    expect(rallied?.kind === "manifest-rallied" ? rallied.unitIds : []).toEqual([
      "red-guard",
      "red-rangers",
      "red-staff"
    ]);
  });

  it("a bypass whose conditions do not hold gives nothing, and a wait names every place it could land", () => {
    const noBarracks = {
      ...start(),
      subTerritories: put(start().subTerritories, "port-quarter", {
        ...start().subTerritories["port-quarter" as never]!,
        buildings: []
      })
    } as GameState;
    expect(
      manifestTraining(draftOf(scenario, noBarracks)).events.some((event) => event.kind === "manifest-completed")
    ).toBe(false);
    const two = {
      ...scenario,
      manifest: {
        ...scenario.manifest!,
        items: scenario.manifest!.items.map((entry) =>
          entry.id === "volunteers"
            ? { ...entry, effects: [{ ...entry.effects[0]!, at: ["highlands", "isle"] }] as never }
            : entry
        )
      }
    };
    const state = entryState(start(), red, { progress: { volunteers: 1 }, slots: [item("volunteers"), null] });
    const lost = {
      ...state,
      subTerritories: put(
        put(state.subTerritories, "highlands", { ...state.subTerritories["highlands" as never]!, holder: blue }),
        "isle",
        { ...state.subTerritories["isle" as never]!, holder: blue }
      )
    } as GameState;
    const waiting = manifestTraining(draftOf(two, lost)).events.find((event) => event.kind === "manifest-waiting");
    expect(waiting).toMatchObject({ territoryIds: ["highlands", "isle"] });
  });
});

describe("the plan follower at its edges", () => {
  const context = (
    scene: Scenario,
    state: GameState,
    planned: Parameters<typeof manifest>[0] extends never ? never : readonly never[] = []
  ) => ({ factionId: red, memory: {}, planned, random: () => 0, scenario: scene, state });

  it("a scenario without a manifest has no plans", () => {
    expect(consistentPlans(context(variant({ manifest: undefined }), start()))).toEqual([]);
  });

  it("counts the slots and items other planners already ordered", () => {
    const earlier = [
      { factionId: red, kind: "move", from: "westfold", to: "highlands", unitId: "red-guard" },
      manifest(red, "drill", 0)
    ] as never;
    expect(
      planManifest(context(scenario, office(start()), earlier)).every(
        (order) => order.slot !== 0 && order.itemId !== "drill"
      )
    ).toBe(true);
  });

  it("with both slots busy and no threat, it orders nothing", () => {
    const busy = office(
      entryState(start(), red, { progress: { volunteers: 1, loan: 0 }, slots: [item("volunteers"), item("loan")] })
    );
    expect(planManifest(context(scenario, busy))).toEqual([]);
  });
});

function office(state: GameState): GameState {
  return {
    ...state,
    subTerritories: put(state.subTerritories, "west-town-quarter", {
      ...state.subTerritories["west-town-quarter" as never]!,
      buildings: ["barracks", "foreign-office"]
    })
  };
}
