import { describe, expect, it } from "vitest";
import {
  conditionText,
  conditionsText,
  effectText,
  effectsText,
  itemName,
  manifestRefusalText
} from "../../main/presentation/manifest/items";
import { manifestLines } from "../../main/presentation/report/system/manifest";
import { modifierName } from "../../main/presentation/battle/odds";
import { itemsOf } from "../../main/engine/manifest/items";
import type { ManifestCondition, ManifestEffect, ManifestTurnOutcome, UnitId } from "../../main/engine/types";
import { PackageValidationError } from "../../main/scenarios/loader";
import { items, load, withManifest } from "./fixture";
import { blue, item, red, scenario } from "./helpers";
import type { Json } from "../support/modularFixture";
import { formatEither, formatList, t } from "../../main/i18n";
import "../../main/i18n/en/manifest";
import "../../main/i18n/en/common";
import "../../main/i18n/en/orders";

const cond = (c: object): ManifestCondition => c as ManifestCondition;
const eff = (e: object): ManifestEffect => e as ManifestEffect;

describe("Manifesting in plain words", () => {
  it("names every condition kind", () => {
    const said = (c: object): string => conditionText(scenario, cond(c));
    expect(said({ kind: "item-done", itemId: "drill" })).toBe("drill");
    expect(said({ kind: "item-excluded", itemId: "drill" })).toBe(t("manifest.need.itemClosed", { item: "drill" }));
    expect(said({ kind: "unlocked", unitTypeId: "tank" })).toBe("Tank unlocked");
    expect(said({ kind: "holds-territory", territoryId: "westfold" })).toMatch(/^you hold /u);
    expect(said({ kind: "holds-city", cityId: "west-town" })).toMatch(/^you hold /u);
    expect(said({ kind: "holds-airfield" })).toBe(t("manifest.need.holdsAirfield"));
    expect(said({ kind: "holds-airfield", territoryId: "westfold" })).toMatch(/airfield in /u);
    expect(said({ kind: "has-building", buildingId: "barracks" })).toBe("Barracks");
    expect(said({ kind: "has-building", buildingId: "barracks", territoryId: "westfold" })).toMatch(/^Barracks in /u);
    expect(said({ kind: "turn-at-least", turn: 4 })).toBe(t("manifest.need.turnAtLeast", { turn: "4" }));
    expect(said({ kind: "turn-at-most", turn: 4 })).toBe(t("manifest.need.turnAtMost", { turn: "4" }));
    expect(said({ kind: "enemy-next-to-seat" })).toBe(t("manifest.need.enemyNextYou"));
    expect(said({ kind: "any-of", of: [{ kind: "turn-at-least", turn: 2 }, { kind: "enemy-next-to-seat" }] })).toBe(
      formatEither([t("manifest.need.turnAtLeast", { turn: 2 }), t("manifest.need.enemyNextYou")])
    );
    expect(
      conditionsText(scenario, [cond({ kind: "turn-at-least", turn: 2 }), cond({ kind: "enemy-next-to-seat" })])
    ).toBe(formatList([t("manifest.need.turnAtLeast", { turn: 2 }), t("manifest.need.enemyNextYou")]));
  });

  it("words every effect kind, with no id on screen", () => {
    const all = itemsOf(scenario).flatMap((entry) => effectsText(scenario, entry.effects));
    expect(all.length).toBeGreaterThan(15);
    expect(effectText(scenario, eff({ kind: "roll-modifier", role: "attack", roll: 2 }))).toBe(
      t("manifest.gives.rollAttack", { roll: "+2" })
    );
    expect(effectText(scenario, eff({ kind: "recruit-slots", extra: 1, territoryIds: [] }))).toBe(
      t("common.effect.yields", { amount: "+1", resource: "Recruit order" })
    );
    expect(
      effectText(
        scenario,
        eff({ kind: "cost-modifier", target: "building", id: "barracks", resource: "funds", share: 0.25 })
      )
    ).toMatch(/Barracks costs 25% less Funds/u);
    expect(
      effectText(scenario, eff({ kind: "cost-modifier", target: "unit", id: "foot", resource: "funds", amount: 1 }))
    ).toBe(t("manifest.gives.costDown", { amount: "1 Funds", target: "Foot" }));
    expect(
      effectText(
        scenario,
        eff({ kind: "battle-grade-modifier", side: "defender", gradeId: "gives-ground", demoralized: "half" })
      )
    ).toMatch(/half your strength is demoralized/u);
    expect(
      effectText(
        scenario,
        eff({ kind: "battle-grade-modifier", side: "defender", gradeId: "gives-ground", demoralized: "all" })
      )
    ).toMatch(/all your units/u);
    expect(
      effectText(
        scenario,
        eff({ kind: "battle-grade-modifier", side: "attacker", gradeId: "gives-ground", demoralized: "none" })
      )
    ).toMatch(/no unit is demoralized/u);
    expect(itemName(scenario, item("drill"))).toBe("drill");
    expect(() => itemName(scenario, item("ghost"))).toThrow();
  });

  it("words every Manifest refusal", () => {
    const codes = [
      { code: "manifest-unavailable" },
      { code: "manifest-unknown-item" },
      { code: "manifest-not-for-faction" },
      { code: "manifest-no-such-slot", slots: 2 },
      { code: "manifest-already-done" },
      { code: "manifest-already-active" },
      { code: "manifest-slot-used" },
      { code: "manifest-unlock-needed", unitTypeId: "tank" },
      { code: "manifest-closed", by: ["drill"] },
      { code: "manifest-taken", by: blue },
      { code: "manifest-locked", unmet: [{ kind: "enemy-next-to-seat" }] },
      { code: "manifest-short", short: [{ amount: 1, resourceId: "funds" }] }
    ];
    for (const refusal of codes) expect(manifestRefusalText(scenario, refusal as never)).toMatch(/\w/u);
  });

  it("reads every outcome kind as a sentence", () => {
    const unit = "r_red_foot_1" as UnitId;
    const outcomes: ManifestTurnOutcome[] = [
      {
        factionId: red,
        itemId: item("drill"),
        kind: "manifest-started",
        paid: { funds: 3 } as never,
        pausedItemId: item("loan"),
        slot: 0
      },
      { factionId: red, itemId: item("drill"), kind: "manifest-started", paid: {}, slot: 0 },
      {
        kind: "manifest-refused",
        order: { factionId: red, itemId: item("drill"), kind: "manifest", slot: 0 },
        refusal: { code: "manifest-already-done" }
      },
      { factionId: red, itemId: item("drill"), kind: "manifest-progressed", progress: 1, turns: 2 },
      { factionId: red, itemId: item("drill"), kind: "manifest-completed" },
      { bypassed: true, factionId: red, itemId: item("drill"), kind: "manifest-completed" },
      { factionId: red, itemId: item("drill"), kind: "manifest-waiting", territoryIds: ["westfold" as never] },
      { factionId: red, itemId: item("drill"), kind: "manifest-slot-lost" },
      {
        itemId: item("condor"),
        kind: "manifest-tie",
        rolls: [
          { die: 4, factionId: red },
          { die: 9, factionId: blue }
        ],
        winnerFactionId: blue
      },
      {
        factionId: red,
        itemId: item("condor"),
        kind: "manifest-lost",
        refund: { funds: 4 } as never,
        winnerFactionId: blue
      },
      {
        by: [item("militias")],
        factionId: red,
        itemId: item("columns"),
        kind: "manifest-closed",
        refund: { manpower: 2 } as never
      },
      { factionId: red, itemId: item("militias"), kind: "manifest-rallied", unitIds: [unit] },
      { change: 1, die: 18, factionId: red, itemId: item("volunteers"), kind: "manifest-aid" },
      { change: -1, die: 2, factionId: red, itemId: item("volunteers"), kind: "manifest-aid" },
      { change: 0, die: 9, factionId: red, itemId: item("volunteers"), kind: "manifest-aid" },
      {
        buildings: [{ buildingId: "barracks", subTerritoryId: "west-hills" as never }],
        factionId: red,
        itemId: item("home-defence"),
        kind: "manifest-granted",
        stock: { funds: 2 } as never,
        territoryId: "westfold" as never,
        unitIds: [unit]
      }
    ];
    for (const outcome of outcomes) {
      const line = (
        manifestLines[outcome.kind] as (o: ManifestTurnOutcome, c: { scenario: typeof scenario }) => string
      )(outcome, { scenario });
      expect(line.length, outcome.kind).toBeGreaterThan(8);
      expect(line, outcome.kind).not.toContain("undefined");
    }
    expect(
      modifierName({ factionId: red, itemId: item("drill"), kind: "item", role: "attack", roll: 1 }, scenario)
    ).toBe("drill");
    expect(modifierName({ factionId: red, itemId: item("drill"), kind: "item", role: "attack", roll: 1 })).toBe(
      "Manifest item"
    );
  });
});

describe("computer player plans in the data", () => {
  const issuesOf = (document: Json): string => {
    try {
      load(document);
      return "";
    } catch (error) {
      if (error instanceof PackageValidationError) return error.issues.join("\n");
      throw error;
    }
  };
  it("refuses a plan naming a missing item, another side's item, a faction that is not one, or a repeat", () => {
    const plan = (change: (entry: Json) => void): string =>
      issuesOf(
        withManifest((block) => {
          change((block["plans"] as Json[])[0]!);
        })
      );
    expect(
      plan((entry) => {
        entry["items"] = ["ghost"];
      })
    ).toContain('unknown item "ghost"'); // wording-ok: author-facing validation message, not player wording
    expect(
      plan((entry) => {
        entry["items"] = ["depot-stock"];
      })
    ).toContain("is not");
    expect(
      plan((entry) => {
        entry["factionId"] = "green";
      })
    ).toContain('unknown faction "green"'); // wording-ok: author-facing validation message, not player wording
    expect(
      plan((entry) => {
        entry["items"] = ["drill", "drill"];
      })
    ).toContain("listed twice");
    expect(items(withManifest(() => undefined)["manifest"] as Json).length).toBe(18);
  });

  it("refuses a granted unit type that cannot be recruited and a bypassed contested item", () => {
    const grant = issuesOf(
      withManifest((block) => {
        (items(block).find((entry) => entry["id"] === "condor") as Json)["effects"] = [
          { "@type": "grant-units", "@data": { unitTypeId: "guns", count: 1, at: ["westfold"] } }
        ];
      })
    );
    expect(grant).toContain("cannot be granted"); // wording-ok: author-facing validation message, not player wording
    const bypass = issuesOf(
      withManifest((block) => {
        (items(block).find((entry) => entry["id"] === "condor") as Json)["bypass"] = [
          { "@type": "turn-at-least", "@data": { turn: 2 } }
        ];
      })
    );
    expect(bypass).toContain("contested item cannot be bypassed"); // wording-ok: author-facing validation message, not player wording
  });
});

describe("citations on manifest items", () => {
  it("are an authoring check; the shipped copy without them loads and plays the same", async () => {
    const { citationProblems, withoutCitations } = await import("../../main/scenarios/authoring");
    const { scenarioSchema } = await import("../../main/scenarios/schema/scenarioSchema");
    const { manifestDocument } = await import("./fixture");
    const authored = manifestDocument();
    const bare = withoutCitations(structuredClone(authored)) as Json;
    expect(JSON.stringify(bare)).not.toMatch(/"(?:note|sources)":/u);
    const spoiled = withManifest((block) => {
      delete items(block)[0]!["note"];
    });
    expect(citationProblems(scenarioSchema.parse(spoiled))).toEqual([
      'manifest.items: "drill" needs sources or a note (M2)' // wording-ok: author-facing validation message, not player wording
    ]);
    expect(citationProblems(scenarioSchema.parse(authored))).toEqual([]);
    const shipped = load(bare);
    expect(shipped.manifest?.items.map((entry) => [entry.id, entry.turns, entry.cost])).toEqual(
      scenario.manifest?.items.map((entry) => [entry.id, entry.turns, entry.cost])
    );
    expect(shipped.manifest?.plans).toEqual(scenario.manifest?.plans);
    const { initialGameState, resolveTurn } = await import("../../main/engine/resolution");
    const { entropyRolls } = await import("../../main/engine/rolls");
    const orders = [{ factionId: red, itemId: item("drill"), kind: "manifest" as const, slot: 0 }];
    const play = (game: typeof scenario) =>
      resolveTurn(
        game,
        initialGameState(game),
        game.factions.map((faction) => ({
          factionId: faction.id,
          orders: orders.filter((order) => order.factionId === faction.id)
        })),
        entropyRolls(new Uint8Array(32).fill(1))
      ).finalState;
    expect(play(shipped)).toEqual(play(scenario));
  });
});
