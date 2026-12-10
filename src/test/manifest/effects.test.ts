import { describe, expect, it } from "vitest";
import { battleModifiers } from "../../main/engine/d20/modifiers";
import type { FightingSide } from "../../main/engine/d20/modifiers";
import { replenishQuote } from "../../main/engine/recruitment/replenish";
import { recruitSlots } from "../../main/engine/recruitment/sites";
import { startDraft } from "../../main/engine/phases/draft";
import { manifestMorale } from "../../main/engine/manifest/phases";
import { changedGrade, priceFor } from "../../main/engine/manifest/effects";
import { entropyRolls } from "../../main/engine/rolls";
import { resolveTurn } from "../../main/engine/resolution";
import type {
  BattleOutcome,
  FactionId,
  GameState,
  ManifestState,
  MoveOrder,
  RecruitOrder,
  UnitId
} from "../../main/engine/types";
import { loadedDice } from "../support/support";
import {
  blue,
  item,
  put,
  res,
  kinds,
  manifest,
  red,
  refusalCode,
  scenario,
  start,
  submissions,
  turn,
  verdict
} from "./helpers";

const withDone = (state: GameState, factionId: FactionId, ...ids: string[]): GameState => {
  const base = state.manifest as ManifestState;
  const entry = base.factions[factionId]!;
  return {
    ...state,
    manifest: {
      ...base,
      factions: {
        ...base.factions,
        [factionId]: {
          ...entry,
          done: { ...entry.done, ...Object.fromEntries(ids.map((id) => [id, { count: 1, turn: 1 }])) }
        }
      }
    }
  };
};
const side = (role: "attack" | "defence", ids: readonly string[] = []): FightingSide => ({
  role,
  side: { armies: [], value: 0 },
  units: ids.map((id) => ({
    factionId: red,
    fatigue: 0,
    id: id as UnitId,
    morale: { demoralized: false, quietTurns: 0 },
    strength: 10,
    territoryId: "westfold" as never
  }))
});
const mods = (state: GameState, attackerFaction: FactionId, ids: readonly string[] = [], territoryId = "westfold") =>
  battleModifiers(
    scenario,
    state,
    undefined,
    {
      attackerFactionId: attackerFaction,
      defenderFactionIds: [attackerFaction === red ? blue : red],
      diggingIn: false,
      territoryId: territoryId as never
    },
    side("attack", attackerFaction === red ? ids : []),
    side("defence", attackerFaction === red ? [] : ids)
  ).filter((modifier) => modifier.kind === "item");

describe("standing modifiers", () => {
  it("roll-modifier: an attack bonus for the attacker, a defence bonus signed against the attacker", () => {
    expect(mods(start(), red)).toEqual([]);
    expect(mods(withDone(start(), red, "drill"), red)).toMatchObject([{ itemId: "drill", role: "attack", roll: 1 }]);
    expect(mods(withDone(start(), blue, "radios"), red)).toMatchObject([
      { itemId: "radios", role: "defence", roll: -1 }
    ]);
  });

  it("defence-roll: only in the named territory", () => {
    const red2 = withDone(start(), red, "home-defence");
    const defending = battleModifiers(
      scenario,
      red2,
      undefined,
      { attackerFactionId: blue, defenderFactionIds: [red], diggingIn: false, territoryId: "westfold" as never },
      side("attack"),
      side("defence")
    ).filter((modifier) => modifier.kind === "item");
    expect(defending).toMatchObject([{ roll: -2 }]);
    const elsewhere = battleModifiers(
      scenario,
      red2,
      undefined,
      { attackerFactionId: blue, defenderFactionIds: [red], diggingIn: false, territoryId: "highlands" as never },
      side("attack"),
      side("defence")
    ).filter((modifier) => modifier.kind === "item");
    expect(elsewhere).toEqual([]);
  });

  it("command-bonus: only with a general on the side", () => {
    const state = withDone(start(), red, "staff-college");
    expect(mods(state, red, ["red-guard"])).toEqual([]);
    expect(mods(state, red, ["red-staff"])).toMatchObject([{ itemId: "staff-college", roll: 1 }]);
  });

  it("rally: recovers units that began the turn demoralized, and not fresh ones", () => {
    const state = withDone(start(), red, "militias");
    const tired = {
      ...state,
      units: {
        ...state.units,
        "red-guard": { ...state.units["red-guard" as UnitId]!, morale: { demoralized: true, quietTurns: 0 } }
      }
    };
    const draft = startDraft({
      dice: () => () => 0.5,
      scenario,
      start: tired,
      streams: () => () => 0.5,
      submissions: submissions([])
    });
    const after = manifestMorale(draft);
    expect(after.armies["red-guard" as UnitId]?.morale.demoralized).toBe(false);
    expect(kinds(after.events)).toEqual(["manifest-rallied"]);
    expect(
      manifestMorale(
        startDraft({
          dice: () => () => 0.5,
          scenario,
          start: { ...tired, manifest: start().manifest! },
          streams: () => () => 0.5,
          submissions: submissions([])
        })
      ).armies["red-guard" as UnitId]?.morale.demoralized
    ).toBe(true);
  });

  it("replenish-discount: replenishing costs less Funds", () => {
    const worn = (state: GameState): GameState => ({
      ...state,
      units: put(state.units, "red-guard", { ...state.units["red-guard" as UnitId]!, strength: 100 })
    });
    const quote = (state: GameState) =>
      replenishQuote(scenario, state, worn(state).units["red-guard" as UnitId]!)?.owed["funds" as never] ?? 0;
    expect(quote(withDone(start(), red, "militias"))).toBeLessThan(quote(start()));
  });

  it("recruit-slots: more Recruit orders a turn where listed", () => {
    expect(recruitSlots(scenario, withDone(start(), red, "columns"), "westfold" as never)).toBe(
      recruitSlots(scenario, start(), "westfold" as never) + 1
    );
    expect(recruitSlots(scenario, withDone(start(), red, "columns"), "highlands" as never)).toBe(
      recruitSlots(scenario, start(), "highlands" as never)
    );
  });
});

describe("what an item hands over", () => {
  it("grant-stock: a repeatable item pays again and again", () => {
    const first = turn(start(), [manifest(red, "loan")]).finalState;
    expect(first.manifest?.factions[red]?.done[item("loan")]?.count).toBe(1);
    const second = turn({ ...first, turnNumber: 2 }, [manifest(red, "loan")]);
    expect(second.finalState.manifest?.factions[red]?.done[item("loan")]?.count).toBe(2);
    const granted = second.outcomes.find((outcome) => outcome.kind === "manifest-granted");
    expect(granted).toMatchObject({ stock: { funds: 5 } });
  });

  it("grant-building: each part of the place that lacks it", () => {
    const threatened: GameState = {
      ...start(),
      units: put(start().units, "blue-marines", {
        ...start().units["blue-marines" as UnitId]!,
        territoryId: "highlands"
      }),
      fought: [[red, blue]]
    };
    const result = turn(threatened, [manifest(red, "home-defence")]);
    expect(result.finalState.subTerritories["west-hills" as never]?.buildings).toContain("barracks");
    expect(result.outcomes.find((outcome) => outcome.kind === "manifest-granted")).toMatchObject({
      buildings: [{ buildingId: "barracks", subTerritoryId: "west-hills" }]
    });
  });

  it("grant-units with an aid roll: one short, as stated or one over, the same for the same entropy", () => {
    const counts = new Set<number>();
    for (let byte = 0; byte < 40; byte += 1) {
      const result = turn(start(), [manifest(red, "volunteers")], byte);
      const [next] = [result];
      const run = turn({ ...next.finalState, turnNumber: 2 }, [], byte);
      const granted = run.outcomes.find((outcome) => outcome.kind === "manifest-granted");
      if (granted?.kind === "manifest-granted") counts.add(granted.unitIds.length);
      const aid = run.outcomes.find((outcome) => outcome.kind === "manifest-aid");
      expect(aid).toBeDefined();
      const again = turn({ ...next.finalState, turnNumber: 2 }, [], byte);
      expect(again).toEqual(run);
    }
    expect([...counts].sort()).toEqual([1, 2, 3]);
  });

  it("grant-units lands at the first held place and the units can fight", () => {
    const first = turn(start(), [manifest(red, "volunteers")], 9).finalState;
    const run = turn({ ...first, turnNumber: 2 }, [], 9);
    const arrived = Object.values(run.finalState.units).filter((unit) => unit.id.startsWith("r_red_foot"));
    expect(arrived.length).toBeGreaterThan(0);
    expect(arrived.every((unit) => unit.territoryId === "westfold")).toBe(true);
    expect(Object.keys(run.finalState.raised)).toEqual(expect.arrayContaining(arrived.map((unit) => unit.id)));
  });
});

describe("prices and unlocks", () => {
  const recruit: RecruitOrder = {
    factionId: red,
    kind: "recruit",
    territoryId: "westfold" as never,
    unitTypeId: "foot" as never
  };

  it("cost-modifier: a unit costs less once the item is done, and the order pays the lower price", () => {
    const state = withDone(start(), red, "drill", "columns");
    expect(priceFor(scenario, state, red, "unit", "foot", res({ funds: 4, manpower: 2 }))).toEqual({
      funds: 3,
      manpower: 2
    });
    expect(priceFor(scenario, start(), red, "unit", "foot", res({ funds: 4 }))).toEqual({ funds: 4 });
    const result = turn(state, [recruit]);
    expect(result.outcomes.find((outcome) => outcome.kind === "training-started")).toMatchObject({
      paid: { funds: 3, manpower: 2 }
    });
  });

  it("cost-modifier on a building, by share, never below zero", () => {
    const shared = {
      ...scenario,
      manifest: {
        ...scenario.manifest!,
        items: scenario.manifest!.items.map((entry) =>
          entry.id === "drill"
            ? {
                ...entry,
                effects: [
                  {
                    kind: "cost-modifier" as const,
                    target: "building" as const,
                    id: "barracks",
                    resource: "funds" as never,
                    share: 0.25
                  },
                  {
                    kind: "cost-modifier" as const,
                    target: "building" as const,
                    id: "barracks",
                    resource: "funds" as never,
                    amount: 9
                  }
                ]
              }
            : entry
        )
      }
    };
    expect(priceFor(shared, withDone(start(), red, "drill"), red, "building", "barracks", res({ funds: 6 }))).toEqual({
      funds: 1
    });
    // 25% off 3 is 2 (rounded to the nearest, at least 1 off, never below 1); off 4 is 3; a price of 1 stays.
    const quarter = {
      ...shared,
      manifest: {
        ...shared.manifest,
        items: shared.manifest.items.map((entry) =>
          entry.id === "drill"
            ? {
                ...entry,
                effects: [
                  {
                    kind: "cost-modifier" as const,
                    target: "building" as const,
                    id: "barracks",
                    resource: "funds" as never,
                    share: 0.25
                  }
                ]
              }
            : entry
        )
      }
    };
    for (const [base, cheaper] of [
      [3, 2],
      [4, 3],
      [6, 5],
      [2, 1],
      [1, 1]
    ] as const)
      expect(
        priceFor(quarter, withDone(start(), red, "drill"), red, "building", "barracks", res({ funds: base }))
      ).toEqual({ funds: cheaper });
    expect(priceFor(shared, withDone(start(), red, "drill"), red, "building", "airfield", res({ funds: 6 }))).toEqual({
      funds: 6
    });
  });

  it("unlocks-recruit: locked to everyone until an item unlocks it", () => {
    const tank: RecruitOrder = { ...recruit, unitTypeId: "tank" as never };
    const locked = verdict(start(), tank);
    expect(locked).toMatchObject({
      ok: false,
      refusal: {
        code: "recruit-locked",
        refusals: expect.arrayContaining([{ code: "manifest-unlock-needed", unitTypeId: "tank" }])
      }
    });
    expect(refusalCode(withDone(start(), red, "tank-doctrine"), tank)).toBeUndefined();
    expect(refusalCode(withDone(start(), blue, "tank-doctrine"), tank)).toBe("recruit-locked");
  });

  it("a building's recruit price is read from the cost-modifier at the Build order", () => {
    expect(priceFor(scenario, start(), red, "building", "barracks", res({ funds: 4 }))).toEqual({ funds: 4 });
  });
});

describe("battle-grade-modifier", () => {
  const row = { demoralized: "none" as const, lossPercent: 10 };

  it("changes the loss for the side that has the item and names the item", () => {
    const state = withDone(start(), red, "infiltration");
    expect(changedGrade(scenario, state, [red], "attacker", "attack-checked", row)).toMatchObject({
      effect: { lossPercent: 5 },
      itemId: "infiltration"
    });
    expect(changedGrade(scenario, state, [red], "defender", "attack-checked", row)).toBeUndefined();
    expect(changedGrade(scenario, state, [red], "attacker", "stalemate", row)).toBeUndefined();
    expect(changedGrade(scenario, state, [blue], "attacker", "attack-checked", row)).toBeUndefined();
    expect(
      changedGrade(scenario, state, [red], "attacker", "attack-checked", { ...row, lossPercent: 5 })
    ).toBeUndefined();
  });

  it("the better of two items counts, and demoralization can change too", () => {
    const rich = {
      ...scenario,
      manifest: {
        ...scenario.manifest!,
        items: scenario.manifest!.items.map((entry) =>
          entry.id === "drill"
            ? {
                ...entry,
                effects: [
                  {
                    kind: "battle-grade-modifier" as const,
                    side: "attacker" as const,
                    gradeId: "attack-checked" as never,
                    demoralized: "none" as const,
                    lossPercent: 7
                  }
                ]
              }
            : entry
        )
      }
    };
    const state = withDone(start(), red, "drill", "infiltration");
    expect(changedGrade(rich, state, [red], "attacker", "attack-checked", row)?.effect.lossPercent).toBe(5);
    const half = changedGrade(rich, withDone(start(), red, "drill"), [red], "attacker", "attack-checked", {
      demoralized: "all",
      lossPercent: 7
    });
    expect(half?.effect).toEqual({ demoralized: "none", lossPercent: 7 });
  });

  it("in a battle, the same roll costs the attacker 5% instead of 10% and the report names the item", () => {
    const move: MoveOrder = {
      factionId: red,
      from: "highlands" as never,
      kind: "move",
      to: "harbor" as never,
      unitId: "red-rangers" as UnitId
    };
    const fight = (state: GameState, die: number): BattleOutcome | undefined =>
      resolveTurn(
        scenario,
        state,
        submissions([move]),
        entropyRolls(new Uint8Array(32)),
        loadedDice([die, die, die])
      ).outcomes.find((outcome): outcome is BattleOutcome => outcome.kind === "battle");
    const die = Array.from({ length: 20 }, (_, index) => index + 1).find(
      (face) => fight(start(), face)?.grade === "attack-checked"
    );
    expect(die).toBeDefined();
    const plain = fight(start(), die!)!;
    const softened = fight(withDone(start(), red, "infiltration"), die!)!;
    expect(softened.score).toBe(plain.score);
    expect(softened.softenedBy).toEqual([{ factionId: red, itemId: "infiltration", side: "attacker" }]);
    expect(plain.softenedBy).toBeUndefined();
    const lost = (outcome: BattleOutcome): number => outcome.losses.reduce((sum, loss) => sum + loss.men, 0);
    expect(lost(softened)).toBeLessThan(lost(plain));
  });
});
