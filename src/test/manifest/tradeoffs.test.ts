import { readFileSync } from "node:fs";
import { builtInSources } from "../../main/scenarios/builtInSources";
import { createScenarioRegistry } from "../../main/scenarios/registry";
import { describe, expect, it } from "vitest";
import { planManifest } from "../../main/ai/manifest/plan";
import { importanceOf, tradeOffCost } from "../../main/ai/manifest/tradeoffs";
import { initialGameState, resolveTurn } from "../../main/engine/resolution";
import { entropyRolls } from "../../main/engine/rolls";
import { trustOf } from "../../main/engine/diplomacy/trust";
import { projectedHoldings } from "../../main/engine/economy/upkeep";
import type {
  FactionId,
  GameState,
  ManifestEffect,
  ManifestItem,
  ManifestOrder,
  Scenario,
  TurnOutcome
} from "../../main/engine/types";
import { viewFor } from "../../main/engine/visibility";
import { effectText } from "../../main/presentation/manifest/items";
import { manifestLines } from "../../main/presentation/report/system/manifest";
import { t } from "../../main/i18n";
import { spain } from "../support/support";
import { blue, item, manifest, red, res, scenario, submissions } from "./helpers";

/** The fixture with one more item for red, as the engine reads items. */
const withItem = (extra: Partial<ManifestItem> & { effects: readonly ManifestEffect[] }): Scenario => {
  const base = scenario.manifest!;
  const added: ManifestItem = {
    bypass: [],
    branch: base.items[0]!.branch,
    cost: res({ funds: 1 }),
    description: "x",
    excludedBy: [],
    factions: [red],
    id: item("test-card"),
    kind: "unique",
    name: "Test card",
    requires: [],
    setback: false,
    sources: [],
    tradeable: false,
    turns: 1,
    ...extra
  };
  return { ...scenario, manifest: { ...base, items: [...base.items, added] } };
};
const laterCost = (resources: Record<string, number>, count: number): ManifestEffect => ({
  kind: "later-cost",
  resources,
  turns: count
});
const grant = { amount: { funds: 6 }, kind: "grant-stock" } as ManifestEffect;
const rich = (state: GameState): GameState => ({
  ...state,
  treasuries: { ...state.treasuries, [red]: res({ funds: 50, manpower: 20 }) }
});
const order = (): ManifestOrder => manifest(red, "test-card");
const funds = (state: GameState): number => state.treasuries[red]?.["funds" as never] ?? 0;

/** Plays `count` turns of a scenario, red starting `test-card` on the first. */
function play(
  scene: Scenario,
  count: number
): readonly { readonly outcomes: readonly TurnOutcome[]; readonly state: GameState }[] {
  const rolls = entropyRolls(new Uint8Array(32).fill(7));
  let state = rich(initialGameState(scene));
  const log: { outcomes: readonly TurnOutcome[]; state: GameState }[] = [];
  for (let n = 1; n <= count; n += 1) {
    const orders = n === 1 ? [order()] : [];
    const result = resolveTurn(scene, state, submissions(orders), rolls);
    state = { ...result.finalState, turnNumber: state.turnNumber + 1 };
    log.push({ outcomes: result.outcomes, state });
  }
  return log;
}

describe("later-cost", () => {
  const plain = withItem({ effects: [grant] });
  const costly = withItem({ effects: [grant, laterCost({ funds: 2 }, 2)] });

  it("takes its price at the start of each of the next turns, exactly that many times", () => {
    const base = play(plain, 5);
    const cost = play(costly, 5);
    const owed = cost.map((turn) => turn.outcomes.filter((outcome) => outcome.kind === "manifest-owed"));
    // The item lands in turn 1; payments fall due in turns 2 and 3, not in turn 1 or turn 4.
    expect(owed.map((events) => events.length)).toEqual([0, 1, 1, 0, 0]);
    expect(owed[2]?.[0]).toMatchObject({ itemId: item("test-card"), turnsLeft: 0 });
    const gap = cost.map((turn, index) => funds(base[index]!.state) - funds(turn.state));
    expect(gap).toEqual([0, 2, 4, 4, 4]);
    expect(cost[0]?.state.manifest?.factions[red]?.owing).toEqual([
      { itemId: item("test-card"), resources: { funds: 2 }, turnsLeft: 2 }
    ]);
    expect(cost[2]?.state.manifest?.factions[red]?.owing).toBeUndefined();
  });

  it("carries what the stock cannot pay as a debt the next income pays first", () => {
    const broke = withItem({ effects: [grant, laterCost({ funds: 500 }, 1)] });
    const log = play(broke, 3);
    const paid = log[1]!.outcomes.find((outcome) => outcome.kind === "manifest-owed");
    expect(paid).toMatchObject({ paid: { funds: 500 }, turnsLeft: 0 });
    expect(Object.values((paid as { short: Record<string, number> }).short).some((amount) => amount > 0)).toBe(true);
    expect(funds(log[1]!.state)).toBe(0);
    expect(log[1]!.state.carry?.[red]?.["funds" as never]).toBeGreaterThan(0);
  });

  it("is deterministic, survives a save and load, and stays private to its owner", () => {
    const first = play(costly, 3);
    expect(play(costly, 3)).toEqual(first);
    const saved = JSON.parse(JSON.stringify(first[0]!.state)) as GameState;
    expect(saved).toEqual(first[0]!.state);
    const rolls = entropyRolls(new Uint8Array(32).fill(7));
    const again = resolveTurn(costly, saved, submissions([]), rolls);
    const direct = resolveTurn(costly, first[0]!.state, submissions([]), rolls);
    expect(again.finalState).toEqual(direct.finalState);
    expect(viewFor(costly, first[0]!.state, red).manifest?.factions[red]?.owing).toHaveLength(1);
    expect(viewFor(costly, first[0]!.state, blue).manifest?.factions[red]?.owing).toBeUndefined();
  });

  it("is told in the report through catalog keys", () => {
    const words = manifestLines["manifest-owed"] as (o: TurnOutcome, c: { scenario: Scenario }) => string;
    const base = { factionId: red, itemId: item("test-card"), kind: "manifest-owed", paid: res({ funds: 2 }) } as const;
    expect(words({ ...base, short: res({}), turnsLeft: 1 }, { scenario: costly })).toBe(
      t("manifest.report.owed", { amount: "2 Funds", item: "Test card", left: 1, short: "" }) // wording-ok: names come from the fixture
    );
    expect(words({ ...base, short: res({ funds: 1 }), turnsLeft: 0 }, { scenario: costly })).toContain(
      t("manifest.report.owedShort", { amount: "2 Funds", item: "Test card", short: "1 Funds" }).slice(0, 12)
    );
    expect(effectText(costly, laterCost({ funds: 2 }, 2))).toContain("2");
  });
});

describe("trust-change", () => {
  const base = spain();
  /** Spain with the republic's militia levy also costing the north's trust. */
  const rules: Scenario = {
    ...base,
    manifest: {
      ...base.manifest!,
      items: base.manifest!.items.map((entry) =>
        entry.id === "militia-levy"
          ? {
              ...entry,
              effects: [...entry.effects, { amount: -5, factionId: "north" as FactionId, kind: "trust-change" }]
            }
          : entry
      )
    }
  };
  const north = "north" as FactionId;
  const republic = "republic" as FactionId;
  const levy = item("militia-levy");
  const trustOfNorth = (state: GameState): number =>
    trustOf(rules.diplomacy!.trust, state.diplomacy ?? { drafts: [], next: {}, treaties: [] }, north, republic);

  function landLevy(trust?: number): { state: GameState; outcomes: readonly TurnOutcome[] } {
    let state = initialGameState(rules);
    state = { ...state, treasuries: { ...state.treasuries, [republic]: res({ funds: 30, manpower: 30 }) } };
    if (trust !== undefined)
      state = {
        ...state,
        diplomacy: {
          drafts: [],
          next: {},
          treaties: [],
          trust: { entries: [], values: { "north>republic": trust } }
        }
      };
    const orders = [{ factionId: republic, itemId: levy, kind: "manifest", slot: 0 } as const];
    const subs = rules.factions.map((faction) => ({
      factionId: faction.id,
      orders: orders.filter((entry) => entry.factionId === faction.id)
    }));
    const result = resolveTurn(rules, state, subs, entropyRolls(new Uint8Array(32).fill(7)));
    return { outcomes: result.outcomes, state: result.finalState };
  }

  it("moves the named side's trust in the owner when the item lands, and says so", () => {
    const before = trustOfNorth(initialGameState(rules));
    const { outcomes, state } = landLevy();
    const moved = outcomes.find((outcome) => outcome.kind === "manifest-trust");
    expect(moved).toMatchObject({ change: -5, factionId: republic, itemId: levy, toward: north });
    // The scenario's drift for the turn pulls the number back toward its base, so it is not exactly 5 lower, but lower.
    expect(trustOfNorth(state)).toBeLessThan(before);
    // The public ledger names the step, not the card.
    expect(state.diplomacy?.trust?.entries.some((line) => line.kind === "manifest" && line.to === north)).toBe(true);
  });

  it("keeps trust inside 0 to 100, and reports the change the ledger took", () => {
    const { outcomes, state } = landLevy(2);
    expect(outcomes.find((outcome) => outcome.kind === "manifest-trust")).toMatchObject({ change: -2 });
    expect(trustOfNorth(state)).toBeGreaterThanOrEqual(0);
  });

  it("plays the same twice, and a saved game goes on the same", () => {
    const one = landLevy();
    expect(landLevy()).toEqual(one);
    expect(JSON.parse(JSON.stringify(one.state))).toEqual(one.state);
  });

  it("reads in words through catalog keys", () => {
    const up = { amount: 5, factionId: north, kind: "trust-change" } as ManifestEffect;
    expect(effectText(rules, up)).toBe(
      t("manifest.gives.trustUp", { points: 5, side: rules.index.factions.get(north)!.name })
    );
  });
});

describe("the computer's valuation of trade-offs", () => {
  const ai = (scene: Scenario, state: GameState, factionId: FactionId) => ({
    factionId,
    memory: {},
    planned: [],
    random: () => 0.1,
    scenario: scene,
    state: viewFor(scene, state, factionId)
  });
  const stateOf = (scene: Scenario): GameState => rich(initialGameState(scene));

  it("counts nothing for an item with no trade-off, so its rank is its price", () => {
    const scene = withItem({ effects: [grant] });
    expect(tradeOffCost(ai(scene, stateOf(scene), red), scene.manifest!.items.at(-1)!)).toBe(0);
  });

  it("prefers the card with the cheaper later cost over an otherwise equal one", () => {
    const base = scenario.manifest!;
    const make = (id: string, turns: number): ManifestItem => ({
      ...withItem({ effects: [grant, laterCost({ funds: 3 }, turns)], id: item(id) }).manifest!.items.at(-1)!
    });
    const scene: Scenario = {
      ...scenario,
      manifest: { ...base, items: [make("light-card", 1), make("heavy-card", 3)], plans: [] }
    };
    const orders = planManifest(ai(scene, stateOf(scene), red));
    expect(orders[0]?.itemId).toBe("light-card");
    const swapped: Scenario = {
      ...scenario,
      manifest: { ...base, items: [make("heavy-card", 3), make("light-card", 1)], plans: [] }
    };
    expect(planManifest(ai(swapped, stateOf(swapped), red))[0]?.itemId).toBe("light-card");
  });

  it("counts trust lost with a friend dearer than trust lost with an enemy, and trust gained as a gain", () => {
    const rules = spain();
    const state = initialGameState(rules);
    const context = {
      factionId: "republic" as FactionId,
      memory: {},
      planned: [],
      random: () => 0.1,
      scenario: rules,
      state: viewFor(rules, state, "republic" as FactionId)
    };
    const cost = (factionId: string, amount: number): number =>
      tradeOffCost(context, {
        ...rules.manifest!.items[0]!,
        effects: [{ amount, factionId: factionId as FactionId, kind: "trust-change" }]
      });
    const feeling = (trust: number): typeof context => {
      const calm = { ...rules, diplomacy: { ...rules.diplomacy!, trust: { ...rules.diplomacy!.trust, rivals: [] } } };
      const board = {
        ...state,
        diplomacy: { drafts: [], next: {}, treaties: [], trust: { entries: [], values: { "republic>north": trust } } }
      };
      return { ...context, scenario: calm, state: viewFor(calm, board, "republic" as FactionId) };
    };
    // The same side, the same border: only how the computer feels about it differs.
    expect(importanceOf(feeling(10), "north" as FactionId)).toBeLessThan(
      importanceOf(feeling(90), "north" as FactionId)
    );
    expect(cost("south", -10)).toBeGreaterThan(0);
    expect(cost("south", 10)).toBeLessThan(0);
    expect(cost("south", -10)).toBeCloseTo(-cost("south", 10));
  });
});

describe("the break-even check reads trust honestly", () => {
  const key = "/src/scenarios/spanish-civil-war-1936/scenario.json";
  type Doc = { manifest: { items: { id: string; cost: Record<string, number>; effects: unknown[] }[] } };
  /** Spain with the north's artillery card priced exactly at its recruit price, plus one more effect. */
  const problems = (extra: unknown, diplomacy = true): readonly string[] => {
    const document = JSON.parse(readFileSync(`.${key}`, "utf8")) as Doc & Record<string, unknown>;
    const card = document.manifest.items.find((entry) => entry.id === "artillery-park")!;
    card.cost = { funds: 8, manpower: 1 };
    card.effects.push(extra);
    if (!diplomacy) Reflect.deleteProperty(document, "diplomacy");
    const registry = createScenarioRegistry({
      ...builtInSources,
      scenarios: { ...builtInSources.scenarios, [key]: document }
    });
    return registry.problems.flatMap((problem) => problem.issues.filter((issue) => issue.includes("M15")));
  };
  const trust = (factionId: string, amount: number) => ({ "@type": "trust-change", "@data": { amount, factionId } });

  it("counts trust lost with a side that is not a rival, and trust gained, but not trust lost with a rival", () => {
    expect(problems(trust("south", -5))).toEqual([]);
    expect(problems(trust("south", 5))).toEqual([]);
    expect(problems(trust("republic", -5)).join("\n")).toContain('"artillery-park"');
  });

  it("counts no trust change at all where the scenario has no diplomacy", () => {
    expect(problems(trust("south", -5), false).join("\n")).toContain('"artillery-park"');
    expect(problems(trust("south", 5), false).join("\n")).toContain('"artillery-park"');
  });
});

describe("what finished items still cost shows in the forecast and the plan", () => {
  it("takes each owed payment off the projected stock, for as many projected turns as it has left", () => {
    const state = initialGameState(scenario);
    const owing = [{ itemId: item("drill"), resources: { funds: 3 }, turnsLeft: 2 }];
    const manifestState = state.manifest!;
    const owed: GameState = {
      ...state,
      manifest: {
        ...manifestState,
        factions: { ...manifestState.factions, [red]: { ...manifestState.factions[red]!, owing } }
      }
    };
    const fundsOf = (board: GameState, turns: number): number =>
      (projectedHoldings(scenario, board, red, [], turns)["funds" as never] ?? 0) / 1000;
    expect(fundsOf(state, 1) - fundsOf(owed, 1)).toBe(3);
    expect(fundsOf(state, 2) - fundsOf(owed, 2)).toBe(6);
    // Only two payments are left, so a longer look ahead owes no more.
    expect(fundsOf(state, 4) - fundsOf(owed, 4)).toBe(6);
  });

  it("starts the plan item with the lighter trade-off first when both are open", () => {
    const base = scenario.manifest!;
    const make = (id: string, turns: number): ManifestItem =>
      withItem({ effects: [grant, laterCost({ funds: 3 }, turns)], id: item(id) }).manifest!.items.at(-1)!;
    const plans = [{ factionId: red, id: "mine", items: [item("heavy-card"), item("light-card")] }];
    const scene: Scenario = {
      ...scenario,
      manifest: { ...base, items: [make("heavy-card", 4), make("light-card", 1)], plans }
    };
    const context = {
      factionId: red,
      memory: {},
      planned: [],
      random: () => 0.1,
      scenario: scene,
      state: viewFor(scene, rich(initialGameState(scene)), red)
    };
    expect(planManifest(context)[0]?.itemId).toBe("light-card");
  });
});
