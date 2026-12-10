import { describe, expect, it } from "vitest";
import { orderPrice, balanceLeft } from "../../main/ai/orders/spending";
import { estimateBattle } from "../../main/engine/d20/estimate";
import { recruitChoices } from "../../main/engine/actions/production";
import { plannedSpend } from "../../main/engine/economy/catalogue";
import { recruitPrice } from "../../main/engine/manifest/effects";
import { entropyRolls } from "../../main/engine/rolls";
import { resolveTurn } from "../../main/engine/resolution";
import type {
  BattleOutcome,
  BuildOrder,
  FactionId,
  GameState,
  ManifestState,
  MoveOrder,
  RecruitOrder,
  UnitId
} from "../../main/engine/types";
import { recruitTerms } from "../../main/presentation/economy/production";
import { loadedDice } from "../support/support";
import { blue, item, manifest, put, red, scenario, start, submissions, turn } from "./helpers";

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

describe("one price, wherever it is shown or planned with", () => {
  const discounted = withDone(start(), red, "drill", "columns");
  const recruit: RecruitOrder = {
    factionId: red,
    kind: "recruit",
    territoryId: "westfold" as never,
    unitTypeId: "foot" as never
  };

  it("the engine, the production list, the plan's spend, the words and the AI's check all read the discounted price", () => {
    const charged = turn(discounted, [recruit]).outcomes.find((outcome) => outcome.kind === "training-started");
    expect(charged).toMatchObject({ paid: { funds: 3, manpower: 2 } });
    expect(recruitPrice(scenario, discounted, red, "foot" as never)).toEqual({ funds: 3, manpower: 2 });
    expect(plannedSpend(scenario, [recruit], discounted)).toEqual({ funds: 3, manpower: 2 });
    expect(plannedSpend(scenario, [recruit])).toEqual({ funds: 4, manpower: 2 });
    const context = { factionId: red, memory: {}, planned: [], random: () => 0, scenario, state: discounted };
    expect(orderPrice(context, recruit)).toEqual({ funds: 3, manpower: 2 });
    expect(orderPrice(context, { factionId: red, itemId: item("drill"), kind: "manifest", slot: 0 })).toEqual({
      funds: 3
    });
    expect(orderPrice(context, { factionId: blue, itemId: item("depot-stock"), kind: "manifest", slot: 0 })).toEqual({
      funds: 2
    });
    expect(balanceLeft({ ...context, planned: [recruit] })).toEqual(
      expect.objectContaining({ funds: (discounted.treasuries[red] as never as Record<string, number>)["funds"]! - 3 })
    );
    expect(
      recruitTerms(scenario, "foot" as never, recruitPrice(scenario, discounted, red, "foot" as never)).terms
    ).toContain("3 Funds");
    expect(recruitTerms(scenario, "foot" as never).terms).toContain("4 Funds");
  });

  it("the production list offers a unit the discount makes affordable", () => {
    const poor: GameState = { ...discounted, treasuries: put(discounted.treasuries, red, { funds: 3, manpower: 2 }) };
    const choice = (state: GameState) =>
      recruitChoices(scenario, state, red, "westfold" as never, []).find((entry) => entry.unitTypeId === "foot");
    expect(choice(poor)?.availability.ok).toBe(true);
    expect(choice({ ...poor, manifest: start().manifest! })?.availability.ok).toBe(false);
  });

  it("a Build order pays the discounted price (planned and charged alike)", () => {
    const cheap = {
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
                    id: "airfield",
                    resource: "funds" as never,
                    share: 0.5
                  }
                ]
              }
            : entry
        )
      }
    };
    const state = withDone(start(), red, "drill");
    const build: BuildOrder = {
      factionId: red,
      kind: "build",
      project: { buildingId: "airfield" as never, kind: "building" },
      subTerritoryId: "west-town-quarter" as never
    };
    expect(plannedSpend(cheap, [build], state)).toEqual({ funds: 3 });
    expect(plannedSpend(cheap, [build])).toEqual({ funds: 6 });
    const queued = resolveTurn(cheap, state, submissions([build]), entropyRolls(new Uint8Array(32))).outcomes.find(
      (outcome) => outcome.kind === "build-queued"
    );
    expect(queued).toMatchObject({ paid: { funds: 3 } });
  });
});

describe("planning odds agree with the battle", () => {
  const move: MoveOrder = {
    factionId: red,
    from: "highlands" as never,
    kind: "move",
    to: "harbor" as never,
    unitId: "red-rangers" as UnitId
  };
  const itemMods = (modifiers: readonly { readonly kind: string }[]) =>
    modifiers.filter((modifier) => modifier.kind === "item");

  it("the estimate counts the same item modifiers as the resolved roll, and the softened grade rows", () => {
    const state = withDone(withDone(start(), red, "drill", "infiltration"), blue, "radios");
    const estimate = estimateBattle(scenario, state, red, ["red-rangers" as UnitId], "harbor" as never);
    expect(itemMods(estimate.modifiers)).toMatchObject([
      { itemId: "drill", roll: 1 },
      { itemId: "radios", roll: -1 }
    ]);
    const fought = resolveTurn(
      scenario,
      state,
      submissions([move]),
      entropyRolls(new Uint8Array(32)),
      loadedDice([10, 10, 10])
    ).outcomes.find((outcome): outcome is BattleOutcome => outcome.kind === "battle")!;
    expect(itemMods(fought.modifiers)).toEqual(itemMods(estimate.modifiers));
    const plain = estimateBattle(
      scenario,
      withDone(withDone(start(), red, "drill"), blue, "radios"),
      red,
      ["red-rangers" as UnitId],
      "harbor" as never
    );
    expect(estimate.expected.attackerLoss).toBeLessThan(plain.expected.attackerLoss);
  });
});

describe("a common item with a list of sides", () => {
  it("is each listed side's own, tradeable, and closed to the others", () => {
    const shared = {
      ...scenario,
      manifest: {
        ...scenario.manifest!,
        items: scenario.manifest!.items.map((entry) => (entry.id === "radios" ? { ...entry, factions: [red] } : entry))
      }
    };
    const result = resolveTurn(
      shared,
      start(),
      submissions([manifest(red, "radios"), manifest(blue, "radios")]),
      entropyRolls(new Uint8Array(32))
    );
    expect(result.finalState.manifest?.factions[red]?.done[item("radios")]).toBeDefined();
    expect(result.finalState.manifest?.factions[blue]?.done[item("radios")]).toBeUndefined();
    expect(result.outcomes.some((outcome) => outcome.kind === "rejected-order")).toBe(true);
    expect(result.finalState.manifest?.held).toEqual({});
  });
});
