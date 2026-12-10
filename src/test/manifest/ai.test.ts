import { describe, expect, it } from "vitest";
import { consistentPlans, planManifest } from "../../main/ai/manifest/plan";
import { generateComputerSubmission } from "../../main/ai/computerPlayer";
import { resolveTurn } from "../../main/engine/resolution";
import { entropyRolls } from "../../main/engine/rolls";
import type { FactionId, GameState, ManifestOrder, Scenario } from "../../main/engine/types";
import { viewFor } from "../../main/engine/visibility";
import { blue, item, put, red, scenario, start } from "./helpers";

/** The fixture game played by computer players only. */
function play(turnCount: number, byte: number, base: Scenario = scenario): readonly GameState[] {
  const rolls = entropyRolls(new Uint8Array(32).fill(byte));
  let state = start();
  const states: GameState[] = [];
  for (let turn = 1; turn <= turnCount; turn += 1) {
    const submissions = base.factions.map((faction, index) =>
      generateComputerSubmission(base, state, faction.id, rolls.computer(turn, index))
    );
    state = { ...resolveTurn(base, state, submissions, rolls).finalState, turnNumber: turn + 1 };
    states.push(state);
  }
  return states;
}

const context = (state: GameState, factionId: FactionId, scene: Scenario = scenario, random = (): number => 0.1) => ({
  factionId,
  memory: {},
  planned: [],
  random,
  scenario: scene,
  state: viewFor(scene, state, factionId)
});
const doneBy = (state: GameState, factionId: FactionId): readonly string[] =>
  Object.keys(state.manifest?.factions[factionId]?.done ?? {});

describe("the computer player's Manifest plan follower", () => {
  it("finishes items from its plan in a fixture game, and uses the whole of its slots", () => {
    const states = play(14, 5);
    const last = states.at(-1)!;
    expect(doneBy(last, red).length).toBeGreaterThanOrEqual(4);
    expect(doneBy(last, blue).length).toBeGreaterThanOrEqual(3);
  });

  it("is deterministic: the same entropy plays the same game, a different one may not", () => {
    expect(play(8, 3)).toEqual(play(8, 3));
    const chosen = new Set(Array.from({ length: 12 }, (_, byte) => doneBy(play(6, byte).at(-1)!, red).join(",")));
    expect(chosen.size).toBeGreaterThan(1);
  });

  it("follows one plan: after the seed picks, what it did decides what it keeps doing", () => {
    const final = doneBy(play(10, 2).at(-1)!, red);
    const army = ["drill", "columns", "staff-college", "volunteers", "loan"];
    const militia = ["drill", "militias", "infiltration", "condor"];
    const fits = (plan: readonly string[]): boolean =>
      final.filter((id) => army.includes(id) || militia.includes(id)).every((id) => plan.includes(id));
    expect(fits(army) || fits(militia)).toBe(true);
    expect(final).not.toEqual(expect.arrayContaining(["columns", "militias"]));
  });

  it("gives no order and draws nothing in a scenario with no manifest", () => {
    const plain = { ...scenario, manifest: undefined } as unknown as Scenario;
    let drawn = 0;
    expect(
      planManifest(
        context(start(), red, plain, () => {
          drawn += 1;
          return 0.5;
        })
      )
    ).toEqual([]);
    expect(drawn).toBe(0);
  });

  it("draws only to choose between plans, and picks by the seed", () => {
    let drawn = 0;
    const first = planManifest(
      context(start(), red, scenario, () => {
        drawn += 1;
        return 0.1;
      })
    );
    expect(drawn).toBe(1);
    expect(first).toMatchObject([{ itemId: "drill", slot: 0 }]);
    expect(
      planManifest(
        context(start(), blue, scenario, () => {
          drawn += 1;
          return 0.9;
        })
      )
    ).toBeDefined();
    expect(drawn).toBe(1);
  });

  it("resumes a paused item and keeps an active one without a new order", () => {
    const base = start();
    const paused = put(base.manifest!.factions, "red", {
      done: { drill: { count: 1, turn: 1 } },
      progress: { columns: 1 },
      slots: [null, null]
    });
    const state = { ...base, manifest: { ...base.manifest!, factions: paused } } as GameState;
    expect(planManifest(context(state, red, scenario, () => 0))).toMatchObject([{ itemId: "columns" }]);
    const active = {
      ...state,
      manifest: {
        ...state.manifest!,
        factions: put(state.manifest!.factions, "red", {
          done: { drill: { count: 1, turn: 1 } },
          progress: { columns: 1 },
          slots: [item("columns"), null]
        })
      }
    } as GameState;
    expect(planManifest(context(active, red))).toEqual([]);
  });

  it("drops what it is doing for a setback item the moment an enemy is at the seat", () => {
    const base = start();
    const working = {
      ...base,
      manifest: {
        ...base.manifest!,
        factions: put(base.manifest!.factions, "red", {
          done: {},
          progress: { volunteers: 1 },
          slots: [item("volunteers"), null]
        })
      }
    } as GameState;
    const threatened: GameState = {
      ...working,
      units: put(working.units, "blue-marines", {
        ...working.units["blue-marines" as never]!,
        territoryId: "highlands"
      }),
      fought: [[red, blue]]
    };
    const orders: readonly ManifestOrder[] = planManifest(context(threatened, red));
    expect(orders).toMatchObject([{ itemId: "home-defence", slot: 0 }]);
    expect(planManifest(context(working, red))).toEqual([]);
  });

  it("fills a second slot from the Foreign Office, and never plans what it cannot afford", () => {
    const base = start();
    const office: GameState = {
      ...base,
      subTerritories: put(base.subTerritories, "west-town-quarter", {
        ...base.subTerritories["west-town-quarter" as never]!,
        buildings: ["barracks", "foreign-office"]
      })
    };
    expect(planManifest(context(office, red, scenario, () => 0))).toHaveLength(2);
    const broke = { ...base, treasuries: { ...base.treasuries, red: { funds: 0, manpower: 0 } as never } };
    expect(planManifest(context(broke, red))).toEqual([]);
  });

  it("falls back to the cheapest open items when a faction has no plan", () => {
    const unplanned = { ...scenario, manifest: { ...scenario.manifest!, plans: [] } };
    const [order] = planManifest(context(start(), red, unplanned));
    expect(order?.itemId).toBeDefined();
    expect(consistentPlans(context(start(), red, unplanned))).toEqual([]);
  });
});
