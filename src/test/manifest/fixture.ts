import { loadPackage } from "../../main/scenarios/loader";
import type { Scenario } from "../../main/engine/types";
import { type Json, modularMap, modularScenario } from "../support/modularFixture";

/**
 * The tiny manifest fixture: the modular tiny-front scenario with a `manifest` block that uses every
 * condition, exclusion, bypass, setback, item kind and effect once. Built in code so each test
 * starts from a fresh copy and may break one thing.
 */

const assetPaths = new Set([
  "src/test/fixtures/scenarios/tiny-front/geometry.svg",
  "src/test/fixtures/scenarios/tiny-front/foot.svg"
]);
const note = "Invented for tests.";
const entry = (type: string, data?: Json): Json =>
  data === undefined ? { "@type": type } : { "@type": type, "@data": data };
const done = (itemId: string): Json => entry("item-done", { itemId });

const item = (id: string, branch: string, kind: string, factions: string[] | undefined, rest: Json): Json => ({
  id,
  branch,
  name: id,
  description: `Does ${id}.`,
  kind,
  ...(factions === undefined ? {} : { factions }),
  cost: { funds: 2 },
  turns: 1,
  note,
  effects: [],
  ...rest
});

export function manifestBlock(): Json {
  return {
    branches: [
      { id: "army", name: "Army" },
      { id: "state", name: "State" },
      { id: "common", name: "Common" },
      { id: "aid", name: "Aid" }
    ],
    items: [
      item("drill", "army", "unique", ["red"], {
        turns: 1,
        cost: { funds: 3 },
        effects: [entry("roll-modifier", { role: "attack", roll: 1 })],
        requires: [entry("turn-at-least", { turn: 1 })]
      }),
      item("columns", "army", "unique", ["red"], {
        turns: 2,
        cost: { manpower: 2 },
        requires: [done("drill")],
        excludedBy: ["militias"],
        effects: [
          entry("cost-modifier", { target: "unit", id: "foot", resource: "funds", amount: 1 }),
          entry("recruit-slots", { extra: 1, territoryIds: ["westfold"] })
        ]
      }),
      item("militias", "army", "unique", ["red"], {
        turns: 2,
        requires: [done("drill")],
        excludedBy: ["columns"],
        effects: [entry("replenish-discount", { resource: "funds", share: 0.5 }), entry("rally")]
      }),
      item("staff-college", "army", "unique", ["red"], {
        requires: [
          entry("any-of", {
            of: [entry("has-building", { buildingId: "palace" }), entry("holds-city", { cityId: "west-town" })]
          })
        ],
        effects: [entry("command-bonus", { roll: 1 })]
      }),
      item("home-defence", "army", "unique", ["red"], {
        setback: true,
        cost: { funds: 1 },
        requires: [entry("enemy-next-to-seat")],
        effects: [
          entry("defence-roll", { roll: 2, territoryIds: ["westfold"] }),
          entry("grant-building", { buildingId: "barracks", at: ["westfold"] })
        ]
      }),
      item("volunteers", "aid", "unique", ["red"], {
        turns: 2,
        cost: { funds: 4 },
        requires: [entry("holds-territory", { territoryId: "westfold" }), entry("holds-airfield")].slice(0, 1),
        effects: [entry("grant-units", { unitTypeId: "foot", count: 2, at: ["westfold"] })],
        aid: {
          table: [
            { upTo: 5, change: -1 },
            { upTo: 15, change: 0 },
            { upTo: 20, change: 1 }
          ]
        }
      }),
      item("loan", "state", "repeatable", ["red", "blue"], {
        cost: { manpower: 1 },
        effects: [entry("grant-stock", { amount: { funds: 5 } })]
      }),
      item("depot-works", "state", "unique", ["blue"], {
        bypass: [entry("has-building", { buildingId: "barracks", territoryId: "harbor" })],
        effects: [entry("grant-stock", { amount: { funds: 1 } })]
      }),
      item("depot-stock", "state", "unique", ["blue"], {
        requires: [done("depot-works")],
        effects: [entry("grant-stock", { amount: { funds: 4 } })]
      }),
      item("early-call-up", "army", "unique", ["blue"], {
        requires: [entry("turn-at-most", { turn: 3 })],
        effects: [entry("roll-modifier", { role: "defence", roll: 1 })]
      }),
      item("state-control", "state", "unique", ["blue"], {
        excludedBy: ["merchants"],
        effects: [entry("grant-stock", { amount: { manpower: 1 } })]
      }),
      item("merchants", "state", "unique", ["blue"], {
        excludedBy: ["state-control"],
        effects: [entry("grant-stock", { amount: { funds: 3 } })]
      }),
      item("smugglers", "state", "unique", ["blue"], {
        requires: [entry("item-excluded", { itemId: "merchants" })],
        effects: [entry("grant-stock", { amount: { funds: 2 } })]
      }),
      item("radios", "common", "common", undefined, {
        tradeable: true,
        effects: [entry("roll-modifier", { role: "defence", roll: 1 })]
      }),
      item("infiltration", "common", "common", undefined, {
        tradeable: true,
        effects: [entry("battle-grade-modifier", { side: "attacker", gradeId: "attack-checked", lossPercent: 5 })]
      }),
      item("tank-doctrine", "common", "common", undefined, {
        tradeable: true,
        effects: [entry("unlocks-recruit", { unitTypeId: "tank" })]
      }),
      item("anti-tank", "common", "common", undefined, {
        requires: [
          entry("any-of", {
            of: [entry("item-done", { itemId: "infiltration" }), entry("unlocked", { unitTypeId: "tank" })]
          })
        ],
        effects: [entry("battle-grade-modifier", { side: "defender", gradeId: "gives-ground", lossPercent: 5 })]
      }),
      item("condor", "aid", "contested", ["red", "blue"], {
        turns: 2,
        cost: { funds: 4 },
        effects: [entry("grant-units", { unitTypeId: "tank", count: 1, at: ["westfold", "harbor"] })]
      })
    ],
    plans: [
      { id: "red-army", factionId: "red", items: ["drill", "columns", "staff-college", "volunteers", "loan"] },
      { id: "red-militia", factionId: "red", items: ["drill", "militias", "infiltration", "condor"] },
      {
        id: "blue-state",
        factionId: "blue",
        items: ["depot-stock", "merchants", "smugglers", "radios", "infiltration"]
      }
    ],
    note
  };
}

/** The document, with a `tank` unit type (recruitable once `tank-doctrine` unlocks it) and a Foreign Office. */
export function manifestDocument(): Json {
  const doc = modularScenario();
  const unitTypes = doc["unitTypes"] as Json[];
  const buildings = doc["buildings"] as Json[];
  const subs = (doc["subTerritories"] as Json[]).map((sub) =>
    sub["id"] === "west-town-quarter"
      ? { ...sub, buildable: [...(sub["buildable"] as string[]), "foreign-office"] }
      : sub
  );
  return {
    ...doc,
    unitTypes: [
      ...unitTypes,
      {
        id: "tank",
        name: "Tank",
        attack: 6,
        defence: 3,
        kind: "ground",
        symbol: "armour",
        orders: ["move", "withdraw", "replenish"],
        recruit: { cost: { funds: 6, manpower: 1 }, establishment: 300, trainingTurns: 2, requires: ["barracks"] }
      }
    ],
    buildings: [
      ...buildings,
      {
        id: "foreign-office",
        name: "Foreign Office",
        cost: { funds: 10 },
        turns: 1,
        capitalOnly: true,
        effects: [{ "@type": "manifest-slots", "@data": { slots: 1 } }],
        note
      }
    ],
    subTerritories: subs,
    manifest: manifestBlock()
  };
}

export function manifestMap(): Json {
  const map = modularMap();
  const symbols = map["unitSymbols"] as Record<string, string>;
  return { ...map, unitSymbols: { ...symbols, tank: symbols["foot"] } };
}

export function load(document: Json = manifestDocument()): Scenario {
  return loadPackage({
    assetPaths,
    mapDocument: manifestMap(),
    mapPath: "m",
    scenarioDocument: document,
    scenarioPath: "s"
  }).scenario;
}

/** The document with `change` applied to a copy of its manifest block. */
export function withManifest(change: (block: Json) => void): Json {
  const doc = manifestDocument();
  const block = doc["manifest"] as Json;
  change(block);
  return doc;
}

export const items = (block: Json): Json[] => block["items"] as Json[];
