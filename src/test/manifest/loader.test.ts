import { describe, expect, it } from "vitest";
import { manifestEffectKinds, maxChainDepth } from "../../main/engine/types";
import { PackageValidationError } from "../../main/scenarios/loader";
import { entryKinds } from "../../main/scenarios/schema/coreSchema";
import {
  manifestEffectNames,
  manifestEffectSchema,
  manifestKindNames
} from "../../main/scenarios/schema/manifestSchema";
import { itemKinds } from "../../main/engine/types";
import { load, items, manifestDocument, withManifest } from "./fixture";
import { type Json, modularScenario } from "../support/modularFixture";

const issuesOf = (document: Json): readonly string[] => {
  try {
    load(document);
    return [];
  } catch (error) {
    if (error instanceof PackageValidationError) return error.issues;
    throw error;
  }
};
const find = (block: Json, id: string): Json => items(block).find((candidate) => candidate["id"] === id) as Json;
const done = (itemId: string): Json => ({ "@type": "item-done", "@data": { itemId } });

describe("the manifest block", () => {
  it("loads the fixture and indexes it", () => {
    const scenario = load();
    expect(scenario.manifest?.items.length).toBe(18);
    expect(scenario.manifest?.slots).toEqual({ base: 1, max: 2 });
    expect(scenario.manifest?.items.find((entry) => entry.id === "columns")?.requires).toEqual([
      { itemId: "drill", kind: "item-done" }
    ]);
  });

  it("is optional: a scenario without it loads with no manifest", () => {
    expect(load(modularScenario()).manifest).toBeUndefined();
  });

  it("keeps the schema's lists equal to the engine's", () => {
    expect([...manifestEffectNames]).toEqual([...manifestEffectKinds]);
    expect(entryKinds(manifestEffectSchema)).toEqual([...manifestEffectKinds]);
    expect([...manifestKindNames]).toEqual([...itemKinds]);
  });

  it("refuses a reference that does not resolve", () => {
    expect(
      issuesOf(
        withManifest((block) => {
          find(block, "drill")["branch"] = "nowhere";
        })
      )
    ).toContain('manifest.items[0].branch: unknown branch "nowhere" (L3)');
    expect(
      issuesOf(
        withManifest((block) => {
          find(block, "columns")["requires"] = [done("ghost")];
        })
      ).join("\n")
    ).toContain('unknown item "ghost"');
    expect(
      issuesOf(
        withManifest((block) => {
          find(block, "columns")["excludedBy"] = ["ghost"];
        })
      ).join("\n")
    ).toContain('unknown item "ghost"');
    expect(
      issuesOf(
        withManifest((block) => {
          find(block, "drill")["factions"] = ["green"];
        })
      ).join("\n")
    ).toContain('unknown faction "green"');
    expect(
      issuesOf(
        withManifest((block) => {
          find(block, "loan")["cost"] = { gold: 1 };
        })
      ).join("\n")
    ).toContain('unknown resource "gold"');
    expect(
      issuesOf(
        withManifest((block) => {
          find(block, "drill")["effects"] = [
            { "@type": "grant-units", "@data": { unitTypeId: "zeppelin", count: 1, at: ["westfold"] } }
          ];
        })
      ).join("\n")
    ).toContain('unknown unit type "zeppelin"');
    expect(
      issuesOf(
        withManifest((block) => {
          find(block, "drill")["effects"] = [
            { "@type": "battle-grade-modifier", "@data": { side: "attacker", gradeId: "nope", lossPercent: 5 } }
          ];
        })
      ).join("\n")
    ).toContain('unknown grade "nope"');
    expect(
      issuesOf(
        withManifest((block) => {
          find(block, "drill")["requires"] = [
            { "@type": "holds-city", "@data": { cityId: "nowhere" } },
            { "@type": "unlocked", "@data": { unitTypeId: "nope" } },
            { "@type": "has-building", "@data": { buildingId: "nope", territoryId: "nope" } }
          ];
        })
      ).length
    ).toBeGreaterThanOrEqual(4);
  });

  it("refuses duplicate ids, a bad slot count and unsourced items", () => {
    expect(
      issuesOf(
        withManifest((block) => {
          items(block).push(structuredClone(find(block, "drill")));
        })
      ).join("\n")
    ).toContain('duplicate id "drill"');
    expect(
      issuesOf(
        withManifest((block) => {
          block["slots"] = { base: 2, max: 1 };
        })
      ).join("\n")
    ).toContain("base cannot exceed max");
    // Citations are the authoring check's (`citationProblems`), so a shipped copy without them loads.
    expect(
      issuesOf(
        withManifest((block) => {
          delete find(block, "drill")["note"];
        })
      )
    ).toEqual([]);
  });

  it("checks each kind against its factions", () => {
    expect(
      issuesOf(
        withManifest((block) => {
          find(block, "drill")["factions"] = ["red", "blue"];
        })
      ).join("\n")
    ).toContain("exactly one faction");
    expect(
      issuesOf(
        withManifest((block) => {
          find(block, "condor")["factions"] = ["red"];
        })
      ).join("\n")
    ).toContain("two or more factions");
    expect(
      issuesOf(
        withManifest((block) => {
          find(block, "drill")["tradeable"] = true;
        })
      ).join("\n")
    ).toContain("only a common item may be tradeable");
    expect(
      issuesOf(
        withManifest((block) => {
          find(block, "radios")["effects"] = [{ "@type": "grant-stock", "@data": { amount: { funds: 1 } } }];
        })
      ).join("\n")
    ).toContain("a tradeable item cannot grant stock, units or buildings");
    expect(
      issuesOf(
        withManifest((block) => {
          find(block, "home-defence")["turns"] = 2;
        })
      ).join("\n")
    ).toContain("setback item");
    expect(
      issuesOf(
        withManifest((block) => {
          find(block, "loan")["excludedBy"] = ["drill"];
        })
      ).join("\n")
    ).toContain("repeatable item cannot be excluded");
    expect(
      issuesOf(
        withManifest((block) => {
          find(block, "loan")["factions"] = undefined;
          delete find(block, "loan")["factions"];
        })
      ).join("\n")
    ).toContain("needs its factions");
  });

  it("refuses cycles and chains deeper than three", () => {
    const cycle = withManifest((block) => {
      find(block, "drill")["requires"] = [done("columns")];
    });
    expect(issuesOf(cycle).join("\n")).toContain("requirement cycle");
    const deep = withManifest((block) => {
      items(block).push({
        id: "fourth",
        branch: "army",
        name: "x",
        description: "x",
        kind: "unique",
        factions: ["red"],
        cost: { funds: 1 },
        turns: 1,
        note: "n",
        requires: [done("columns")],
        effects: [{ "@type": "rally" }]
      });
      find(block, "columns")["requires"] = [done("drill")];
    });
    // drill -> columns -> fourth is three deep: allowed.
    expect(issuesOf(deep)).toEqual([]);
    const tooDeep = withManifest((block) => {
      items(block).push({
        id: "fourth",
        branch: "army",
        name: "x",
        description: "x",
        kind: "unique",
        factions: ["red"],
        cost: { funds: 1 },
        turns: 1,
        note: "n",
        requires: [done("columns")],
        effects: [{ "@type": "rally" }]
      });
      items(block).push({
        id: "fifth",
        branch: "army",
        name: "x",
        description: "x",
        kind: "unique",
        factions: ["red"],
        cost: { funds: 1 },
        turns: 1,
        note: "n",
        requires: [done("fourth")],
        effects: [{ "@type": "rally" }]
      });
    });
    expect(issuesOf(tooDeep).join("\n")).toContain(`chains are at most ${String(maxChainDepth)}`);
  });

  it("refuses an item that can never be reached", () => {
    const blocked = withManifest((block) => {
      find(block, "columns")["excludedBy"] = ["drill"];
    });
    expect(issuesOf(blocked).join("\n")).toContain('"columns" can never be started');
    const stranger = withManifest((block) => {
      find(block, "columns")["requires"] = [done("depot-works")];
    });
    expect(issuesOf(stranger).join("\n")).toContain('"columns" can never be reached by "red"');
    const common = withManifest((block) => {
      find(block, "anti-tank")["requires"] = [done("drill")];
    });
    expect(issuesOf(common).join("\n")).toContain('"anti-tank" can never be reached by "blue"');
  });

  it("checks effects", () => {
    const effect = (kind: string, data: Json): Json =>
      withManifest((block) => {
        find(block, "drill")["effects"] = [{ "@type": kind, "@data": data }];
      });
    expect(issuesOf(effect("cost-modifier", { target: "unit", id: "foot", resource: "funds" })).join("\n")).toContain(
      "either an amount or a share"
    );
    expect(
      issuesOf(effect("cost-modifier", { target: "unit", id: "foot", resource: "funds", amount: 1, share: 0.5 })).join(
        "\n"
      )
    ).toContain("either an amount or a share");
    expect(
      issuesOf(effect("cost-modifier", { target: "building", id: "foot", resource: "funds", amount: 1 })).join("\n")
    ).toContain('unknown building "foot"');
    expect(issuesOf(effect("battle-grade-modifier", { side: "attacker", gradeId: "stalemate" })).join("\n")).toContain(
      "changes nothing"
    );
    expect(issuesOf(effect("unlocks-recruit", { unitTypeId: "guns" })).join("\n")).toContain("cannot be recruited");
    expect(issuesOf(effect("grant-building", { buildingId: "ghost", at: ["westfold"] })).join("\n")).toContain(
      'unknown building "ghost"'
    );
    expect(issuesOf(effect("grant-stock", { amount: { gold: 1 } })).join("\n")).toContain('unknown resource "gold"');
    expect(issuesOf(effect("replenish-discount", { resource: "gold", share: 0.1 })).join("\n")).toContain(
      'unknown resource "gold"'
    );
    expect(issuesOf(effect("recruit-slots", { extra: 1, territoryIds: ["nowhere"] })).join("\n")).toContain(
      'unknown territory "nowhere"'
    );
  });

  it("checks aid tables", () => {
    expect(
      issuesOf(
        withManifest((block) => {
          find(block, "volunteers")["aid"] = { table: [{ upTo: 10, change: 0 }] };
        })
      ).join("\n")
    ).toContain("bands must rise and end at 20");
    expect(
      issuesOf(
        withManifest((block) => {
          find(block, "drill")["aid"] = { table: [{ upTo: 20, change: 0 }] };
        })
      ).join("\n")
    ).toContain("needs a grant-units effect");
  });

  it("refuses a slot building with no manifest block", () => {
    const document = manifestDocument();
    delete document["manifest"];
    expect(issuesOf(document).join("\n")).toContain("has no manifest block");
  });

  it("refuses enemy-next-to-seat without seats", () => {
    const document = manifestDocument();
    (document["factions"] as Json[])[0]!["seatTerritoryId"] = undefined;
    delete (document["factions"] as Json[])[0]!["seatTerritoryId"];
    expect(issuesOf(document).join("\n")).toContain('needs "red" to name a seatTerritoryId');
  });
});
