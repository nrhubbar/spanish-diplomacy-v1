import { describe, expect, it } from "vitest";
import { initialGameState } from "../../main/engine/resolution";
import type {
  BuildingEffect,
  BuildingId,
  BuildProject,
  DevelopmentId,
  FactionId,
  ResourceId,
  Resources,
  Scenario,
  SubTerritoryId,
  SubTerritoryState
} from "../../main/engine/types";
import {
  amountText,
  buildingEffectText,
  projectBaseName,
  projectEffectText,
  projectName,
  resourceAmount,
  resourceAmountInFull,
  signedAmountText,
  signedResourceAmount
} from "../../main/presentation/economy/amounts";
import { spain } from "../support/support";
import { pinned } from "../support/pinned";
import { t } from "../../main/i18n";
import "../../main/i18n/en/common";

const minus = "\u2212";
const dot = "\u00b7";
const funds = "funds" as ResourceId;
const res = (amount: Readonly<Record<string, number>>): Resources => amount;
const manpower = "manpower" as ResourceId;
const building = (id: string): BuildProject => ({ buildingId: id as BuildingId, kind: "building" });
const development = (id: string): BuildProject => ({ developmentId: id as DevelopmentId, kind: "development" });
const rail: BuildProject = { improvement: "rail", kind: "improvement" };
const port: BuildProject = { improvement: "port", kind: "improvement" };

describe("resource amounts", () => {
  const scenario = pinned(spain());

  it("reads amounts through each resource's display", () => {
    expect(resourceAmount(scenario, funds, 42)).toBe("42");
    expect(resourceAmount(scenario, manpower, 18)).toBe("18k");
    expect(resourceAmount(scenario, "gold" as ResourceId, 3)).toBe("3");
    expect(signedResourceAmount(scenario, manpower, 9)).toBe("+9k");
    expect(signedResourceAmount(scenario, funds, -3)).toBe(`${minus}3`);
    expect(signedResourceAmount(scenario, funds, 0)).toBe("+0");
    expect(resourceAmountInFull(scenario, manpower, 18)).toBe("18,000");
    expect(resourceAmountInFull(scenario, manpower, 1234)).toBe("1,234,000");
    expect(resourceAmountInFull(scenario, funds, 42)).toBe("42");
  });

  it("lists amounts, leaving zeros out", () => {
    expect(amountText(scenario, res({ funds: 6, manpower: 3 }))).toBe(`6 Funds ${dot} 3k Manpower`);
    expect(amountText(scenario, res({ funds: 6, manpower: 0 }), ", ")).toBe("6 Funds");
    expect(amountText(scenario, {})).toBe("nothing");
    expect(signedAmountText(scenario, res({ funds: 6, manpower: -1 }))).toBe(`+6 Funds ${dot} ${minus}1k Manpower`);
    expect(signedAmountText(scenario, res({ manpower: 0 }))).toBe("nothing");
  });
});

describe("projects in words ($3-$5)", () => {
  const scenario = pinned(spain());
  const state = initialGameState(scenario);
  const madrid = state.subTerritories["madrid" as SubTerritoryId]!;

  it("names each kind of project, and throws on one the scenario lacks", () => {
    expect(projectBaseName(scenario, development("factory"))).toBe("Factory");
    expect(() => projectBaseName(scenario, building("mystery"))).toThrow();
    expect(projectBaseName(scenario, development("farms"))).toBe("Farms");
    expect(() => projectBaseName(scenario, development("orchards"))).toThrow();
    expect(projectBaseName(scenario, rail)).toBe("Rail");
    expect(projectBaseName(scenario, port)).toBe("Port");
  });

  it("names levelled projects with the step they make, after any queued ahead", () => {
    expect(projectName(scenario, madrid, building("barracks"))).toBe("Barracks");
    expect(projectName(scenario, undefined, development("farms"))).toBe("Farms");
    expect(projectName(scenario, madrid, development("farms"))).toBe("Farms 1 \u2192 2");
    expect(projectName(scenario, madrid, development("mines"))).toBe("Mines 0 \u2192 1");
    // Madrid starts at rail 2, read from its main lines.
    expect(projectName(scenario, madrid, rail)).toBe("Rail 2 \u2192 3");
    expect(projectName(scenario, madrid, development("farms"), 2)).toBe("Farms 2 \u2192 3");
    const queued: SubTerritoryState = {
      ...madrid,
      queue: [{ factionId: "republic" as FactionId, paid: {}, project: development("farms"), turnsLeft: 3 } as never]
    };
    expect(projectName(scenario, queued, development("farms"))).toBe("Farms 2 \u2192 3");
  });

  it("says what every building effect does", () => {
    const cases: readonly (readonly [BuildingEffect, string])[] = [
      [{ kind: "replenish-cap", share: 0.25 }, "replenishes 25% more men a turn"],
      [{ kind: "replenish-discount", resource: "funds" as never, share: 0.25 }, "replenishing costs 25% less Funds"],
      [{ kind: "rail-capacity", units: 2 }, "+2 units a turn by rail"],
      [{ kind: "rail-capacity", units: 1 }, "+1 unit a turn by rail"],
      [{ kind: "airbase" }, "bases aircraft"],
      [{ kind: "all-weather-airbase" }, "flies in Mud and Snow"],
      [{ kind: "defence-roll", roll: 1 }, "+1 defence"]
    ];
    for (const [effect, text] of cases) expect(buildingEffectText(scenario, effect)).toBe(text);
  });

  it("says what finishing a project gives", () => {
    expect(projectEffectText(scenario, development("farms"))).toBe(
      t("common.effect.yields", { amount: "+0.6k", resource: "Manpower" })
    );
    expect(projectEffectText(scenario, development("mines"))).toBe(
      t("common.effect.yields", { amount: "+1.5", resource: "Funds" })
    );
    expect(projectEffectText(scenario, development("orchards"))).toBeUndefined();
    expect(projectEffectText(scenario, rail)).toBe(t("common.effect.longerRail"));
    expect(projectEffectText(scenario, port)).toMatch(/^lands more (armies|units)$/u);
    expect(projectEffectText(scenario, building("mystery"))).toBeUndefined();
    // Effects first, then what it unlocks, at most three types named.
    expect(projectEffectText(scenario, development("factory"))).toBe(
      "+2.3 Funds a turn, +1 Recruit order a turn, recruits Artillery group, Tank company" // wording-ok: amounts, dates, counts and labels formatted from scenario data and plurals
    );
    expect(projectEffectText(scenario, building("depot"))).toBe(
      t("common.effect.replenishCheaper", {
        resource: "Funds, recruits Tank company, Truck column, Anti-air battery",
        share: "25%"
      })
    );
    expect(projectEffectText(scenario, building("fortifications"))).toBe("+2 defence");
    expect(projectEffectText(scenario, building("barracks"))).toMatch(
      /^recruits Infantry regiment, Colonial veterans, Security forces\u2026$/u
    );
  });

  it("throws on a development track whose resource the scenario lacks", () => {
    const odd: Scenario = {
      ...scenario,
      index: {
        ...scenario.index,
        development: new Map(
          [...scenario.index.development].map(([id, track]) => [
            id,
            id === "farms" ? { ...track, resource: "grain" as ResourceId } : track
          ])
        )
      }
    };
    expect(() => projectEffectText(odd, development("farms"))).toThrow();
    // A building with no effects that unlocks nothing says nothing.
    expect(projectEffectText({ ...scenario, unitTypes: [] }, building("barracks"))).toBeUndefined();
  });
});
