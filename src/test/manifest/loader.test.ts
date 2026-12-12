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
    ).toContain('manifest.items[0].branch: unknown branch "nowhere" (L3)'); // wording-ok: author or tool message, fixture or id, not player wording
    expect(
      issuesOf(
        withManifest((block) => {
          find(block, "columns")["requires"] = [done("ghost")];
        })
      ).join("\n")
    ).toContain('unknown item "ghost"'); // wording-ok: author or tool message, fixture or id, not player wording
    expect(
      issuesOf(
        withManifest((block) => {
          find(block, "columns")["excludedBy"] = ["ghost"];
        })
      ).join("\n")
    ).toContain('unknown item "ghost"'); // wording-ok: author or tool message, fixture or id, not player wording
    expect(
      issuesOf(
        withManifest((block) => {
          find(block, "drill")["factions"] = ["green"];
        })
      ).join("\n")
    ).toContain('unknown faction "green"'); // wording-ok: author or tool message, fixture or id, not player wording
    expect(
      issuesOf(
        withManifest((block) => {
          find(block, "loan")["cost"] = { gold: 1 };
        })
      ).join("\n")
    ).toContain('unknown resource "gold"'); // wording-ok: author or tool message, fixture or id, not player wording
    expect(
      issuesOf(
        withManifest((block) => {
          find(block, "drill")["effects"] = [
            { "@type": "grant-units", "@data": { unitTypeId: "zeppelin", count: 1, at: ["westfold"] } }
          ];
        })
      ).join("\n")
    ).toContain('unknown unit type "zeppelin"'); // wording-ok: author or tool message, fixture or id, not player wording
    expect(
      issuesOf(
        withManifest((block) => {
          find(block, "drill")["effects"] = [
            { "@type": "battle-grade-modifier", "@data": { side: "attacker", gradeId: "nope", lossPercent: 5 } }
          ];
        })
      ).join("\n")
    ).toContain('unknown grade "nope"'); // wording-ok: author or tool message, fixture or id, not player wording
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
    ).toContain('duplicate id "drill"'); // wording-ok: author or tool message, fixture or id, not player wording
    expect(
      issuesOf(
        withManifest((block) => {
          block["slots"] = { base: 2, max: 1 };
        })
      ).join("\n")
    ).toContain("base cannot exceed max"); // wording-ok: author or tool message, fixture or id, not player wording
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
    ).toContain("exactly one faction"); // wording-ok: author or tool message, fixture or id, not player wording
    expect(
      issuesOf(
        withManifest((block) => {
          find(block, "condor")["factions"] = ["red"];
        })
      ).join("\n")
    ).toContain("two or more factions"); // wording-ok: author or tool message, fixture or id, not player wording
    expect(
      issuesOf(
        withManifest((block) => {
          find(block, "drill")["tradeable"] = true;
        })
      ).join("\n")
    ).toContain("only a common item may be tradeable"); // wording-ok: author or tool message, fixture or id, not player wording
    expect(
      issuesOf(
        withManifest((block) => {
          find(block, "radios")["effects"] = [{ "@type": "grant-stock", "@data": { amount: { funds: 1 } } }];
        })
      ).join("\n")
    ).toContain("a tradeable item cannot grant stock, units or buildings"); // wording-ok: author or tool message, fixture or id, not player wording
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
    ).toContain("repeatable item cannot be excluded"); // wording-ok: author or tool message, fixture or id, not player wording
    expect(
      issuesOf(
        withManifest((block) => {
          find(block, "loan")["factions"] = undefined;
          delete find(block, "loan")["factions"];
        })
      ).join("\n")
    ).toContain("needs its factions"); // wording-ok: author or tool message, fixture or id, not player wording
  });

  it("refuses cycles and chains deeper than the cap", () => {
    const cycle = withManifest((block) => {
      find(block, "drill")["requires"] = [done("columns")];
    });
    expect(issuesOf(cycle).join("\n")).toContain("requirement cycle");
    // drill -> columns is two deep; extend it with items that each need the one before.
    const chain = (extra: number) =>
      withManifest((block) => {
        let previous = "columns";
        for (let n = 1; n <= extra; n += 1) {
          const id = `link-${String(n)}`;
          items(block).push({
            id,
            branch: "army",
            name: "x",
            description: "x",
            kind: "unique",
            factions: ["red"],
            cost: { funds: 1 },
            turns: 1,
            note: "n",
            requires: [done(previous)],
            effects: [{ "@type": "rally" }]
          });
          previous = id;
        }
      });
    expect(issuesOf(chain(maxChainDepth - 2))).toEqual([]);
    expect(issuesOf(chain(maxChainDepth - 1)).join("\n")).toContain(`chains are at most ${String(maxChainDepth)}`);
  });

  it("holds the cap at five", () => {
    expect(maxChainDepth).toBe(5);
  });

  it("refuses an item that can never be reached", () => {
    const blocked = withManifest((block) => {
      find(block, "columns")["excludedBy"] = ["drill"];
    });
    expect(issuesOf(blocked).join("\n")).toContain('"columns" can never be started'); // wording-ok: author or tool message, fixture or id, not player wording
    const stranger = withManifest((block) => {
      find(block, "columns")["requires"] = [done("depot-works")];
    });
    expect(issuesOf(stranger).join("\n")).toContain('"columns" can never be reached by "red"'); // wording-ok: author or tool message, fixture or id, not player wording
    const common = withManifest((block) => {
      find(block, "anti-tank")["requires"] = [done("drill")];
    });
    expect(issuesOf(common).join("\n")).toContain('"anti-tank" can never be reached by "blue"'); // wording-ok: author or tool message, fixture or id, not player wording
  });

  it("checks effects", () => {
    const effect = (kind: string, data: Json): Json =>
      withManifest((block) => {
        find(block, "drill")["effects"] = [{ "@type": kind, "@data": data }];
      });
    expect(issuesOf(effect("cost-modifier", { target: "unit", id: "foot", resource: "funds" })).join("\n")).toContain(
      "either an amount or a share" // wording-ok: author or tool message, fixture or id, not player wording
    );
    expect(
      issuesOf(effect("cost-modifier", { target: "unit", id: "foot", resource: "funds", amount: 1, share: 0.5 })).join(
        "\n"
      )
    ).toContain("either an amount or a share"); // wording-ok: author or tool message, fixture or id, not player wording
    expect(
      issuesOf(effect("cost-modifier", { target: "building", id: "foot", resource: "funds", amount: 1 })).join("\n")
    ).toContain('unknown building "foot"'); // wording-ok: author or tool message, fixture or id, not player wording
    expect(issuesOf(effect("battle-grade-modifier", { side: "attacker", gradeId: "stalemate" })).join("\n")).toContain(
      "changes nothing"
    );
    expect(issuesOf(effect("unlocks-recruit", { unitTypeId: "guns" })).join("\n")).toContain("cannot be recruited"); // wording-ok: author or tool message, fixture or id, not player wording
    expect(issuesOf(effect("grant-building", { buildingId: "ghost", at: ["westfold"] })).join("\n")).toContain(
      'unknown building "ghost"' // wording-ok: author or tool message, fixture or id, not player wording
    );
    expect(issuesOf(effect("grant-stock", { amount: { gold: 1 } })).join("\n")).toContain('unknown resource "gold"'); // wording-ok: author or tool message, fixture or id, not player wording
    expect(issuesOf(effect("replenish-discount", { resource: "gold", share: 0.1 })).join("\n")).toContain(
      'unknown resource "gold"' // wording-ok: author or tool message, fixture or id, not player wording
    );
    expect(issuesOf(effect("recruit-slots", { extra: 1, territoryIds: ["nowhere"] })).join("\n")).toContain(
      'unknown territory "nowhere"' // wording-ok: author or tool message, fixture or id, not player wording
    );
  });

  describe("break-even cards", () => {
    const grantOnly = (block: Json, cost: Json): void => {
      const card = find(block, "volunteers");
      card["cost"] = cost;
      card["effects"] = [{ "@type": "grant-units", "@data": { unitTypeId: "foot", count: 2, at: ["westfold"] } }];
    };
    // Two foot recruit for 8 Funds and 4 Manpower.
    const message = "grants units for what they cost to recruit"; // wording-ok: author or tool message, not player wording

    it("refuses a card that sells units at their recruit price, naming the card", () => {
      const issues = issuesOf(withManifest((block) => grantOnly(block, { funds: 8, manpower: 4 }))).join("\n");
      expect(issues).toContain(message);
      expect(issues).toContain('"volunteers"');
    });

    it("compares each resource: one dearer than the units' price is not a discount", () => {
      // Foot cost 4 Funds and 2 Manpower each: 7 Funds and 5 Manpower is cheaper in Funds but dearer in Manpower.
      const dearer = withManifest((block) => grantOnly(block, { funds: 7, manpower: 5 }));
      expect(issuesOf(dearer).join("\n")).toContain(message);
    });

    it("accepts a card that costs less, has a bonus, or carries a trade-off", () => {
      expect(issuesOf(withManifest((block) => grantOnly(block, { funds: 8, manpower: 3 })))).toEqual([]);
      const extra = (effect: Json) =>
        withManifest((block) => {
          grantOnly(block, { funds: 8, manpower: 4 });
          (find(block, "volunteers")["effects"] as Json[]).push(effect);
        });
      expect(issuesOf(extra({ "@type": "grant-stock", "@data": { amount: { funds: 1 } } }))).toEqual([]);
      expect(issuesOf(extra({ "@type": "later-cost", "@data": { resources: { funds: 1 }, turns: 2 } }))).toEqual([]);
      expect(
        issuesOf(
          withManifest((block) => {
            grantOnly(block, { funds: 8, manpower: 4 });
            find(block, "volunteers")["excludedBy"] = ["militias"];
          })
        )
      ).toEqual([]);
    });

    it("can be switched off for a scenario that is still being reworked", () => {
      const document = withManifest((block) => grantOnly(block, { funds: 8, manpower: 4 }));
      document["manifestRules"] = { breakEvenCheck: false };
      expect(issuesOf(document)).toEqual([]);
    });
  });

  it("refuses trust-change and later-cost where they cannot work", () => {
    const effect = (kind: string, data: Json): Json =>
      withManifest((block) => {
        find(block, "drill")["effects"] = [{ "@type": kind, "@data": data }];
      });
    // The fixture has no diplomacy block: the effect loads and does nothing there.
    expect(issuesOf(effect("trust-change", { factionId: "blue", amount: -5 }))).toEqual([]);
    expect(issuesOf(effect("trust-change", { factionId: "green", amount: -5 })).join("\n")).toContain(
      'unknown faction "green"' // wording-ok: author or tool message, not player wording
    );
    expect(issuesOf(effect("trust-change", { factionId: "red", amount: -5 })).join("\n")).toContain("in itself"); // wording-ok: author or tool message, not player wording
    expect(issuesOf(effect("trust-change", { factionId: "blue", amount: 0 })).length).toBeGreaterThan(0);
    expect(issuesOf(effect("later-cost", { resources: { gold: 1 }, turns: 2 })).join("\n")).toContain(
      'unknown resource "gold"' // wording-ok: author or tool message, not player wording
    );
    expect(issuesOf(effect("later-cost", { resources: { funds: 1 }, turns: 0 })).length).toBeGreaterThan(0);
    expect(
      issuesOf(
        withManifest((block) => {
          find(block, "radios")["effects"] = [
            { "@type": "later-cost", "@data": { resources: { funds: 1 }, turns: 2 } }
          ];
        })
      ).join("\n")
    ).toContain("tradeable item cannot"); // wording-ok: author or tool message, not player wording
  });

  it("checks aid tables", () => {
    expect(
      issuesOf(
        withManifest((block) => {
          find(block, "volunteers")["aid"] = { table: [{ upTo: 10, change: 0 }] };
        })
      ).join("\n")
    ).toContain("bands must rise and end at 20"); // wording-ok: author or tool message, fixture or id, not player wording
    expect(
      issuesOf(
        withManifest((block) => {
          find(block, "drill")["aid"] = { table: [{ upTo: 20, change: 0 }] };
        })
      ).join("\n")
    ).toContain("needs a grant-units effect"); // wording-ok: author or tool message, fixture or id, not player wording
  });

  it("refuses a slot building with no manifest block", () => {
    const document = manifestDocument();
    delete document["manifest"];
    expect(issuesOf(document).join("\n")).toContain("has no manifest block"); // wording-ok: author or tool message, fixture or id, not player wording
  });

  it("refuses enemy-next-to-seat without seats", () => {
    const document = manifestDocument();
    (document["factions"] as Json[])[0]!["seatTerritoryId"] = undefined;
    delete (document["factions"] as Json[])[0]!["seatTerritoryId"];
    expect(issuesOf(document).join("\n")).toContain('needs "red" to name a seatTerritoryId'); // wording-ok: author or tool message, fixture or id, not player wording
  });
});
