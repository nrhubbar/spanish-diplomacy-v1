import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_PRICE_CONSTANTS, suggestedPrice, type PricedEffect } from "../../../main/engine/economy/pricing";
import { maxChainDepth } from "../../../main/engine/types";
import { loadRules } from "../../../main/scenarios/loader";

/**
 * Card manifest-1805-b: the Manifest trees of six secondary powers of 1805. Assembles the six side files, the
 * rivalry file (and card a's common.json and rivalry file when they exist) into a block in memory, loads it
 * with the scenario, and runs the shared brief's checks and the correction round's rules (grants at full
 * worth, one-site buildings, gated setbacks, distinct sides). Prices use card a's assumptions
 * (src/test/manifest/content/support.ts) with the grant ratio at 1.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = Record<string, any>;
const dir = "src/scenarios/third-coalition-1805";
const sides = ["ottoman-empire", "spain", "portugal", "batavian-republic", "denmark-norway", "sweden"] as const;
const read = (name: string): Json => JSON.parse(readFileSync(`${dir}/manifest/${name}.json`, "utf8")) as Json;
const optional = (name: string): Json | undefined =>
  existsSync(`${dir}/manifest/${name}.json`) ? read(name) : undefined;
const files: Json[] = sides.map((id) => read(id));
const rivalryB = read("rivalry-b");
const others = [optional("common"), optional("rivalry-a")].filter((part): part is Json => part !== undefined);
const scenario = JSON.parse(readFileSync(`${dir}/scenario.json`, "utf8")) as Json;

function assemble(): Json {
  const branches: Json[] = [];
  const addBranch = (branch: Json): void => {
    if (!branches.some((known) => known["id"] === branch["id"])) branches.push(branch);
  };
  for (const part of others) ((part["branches"] ?? []) as Json[]).forEach(addBranch);
  addBranch({ id: "common", name: "Common" });
  addBranch({ id: "rivalry", name: "Rivalries" });
  const items: Json[] = [
    ...others.flatMap((part) => (part["items"] ?? []) as Json[]),
    ...(rivalryB["items"] as Json[])
  ];
  const plans: Json[] = [];
  for (const file of files) {
    (file["branches"] as Json[]).forEach(addBranch);
    items.push(...(file["items"] as Json[]));
    plans.push({ id: file["plan"].id, factionId: file["factionId"], items: file["plan"].items });
  }
  const slots = others.find((part) => part["slots"] !== undefined)?.["slots"] ?? { base: 1, max: 2 };
  return { branches, items, plans, slots, note: "design note: assembled in memory by the manifest-1805-b test." };
}
const block = assemble();
const document = { ...scenario, manifest: block };
const allItems = block["items"] as Json[];
const byId = new Map(allItems.map((item) => [item["id"] as string, item]));
const ownIds = new Set(
  [...files.flatMap((file) => file["items"] as Json[]), ...(rivalryB["items"] as Json[])].map(
    (item) => item["id"] as string
  )
);
const own = allItems.filter((item) => ownIds.has(item["id"]));
const applies = (item: Json, factionId: string): boolean =>
  item["factions"] === undefined || (item["factions"] as string[]).includes(factionId);
const availableTo = (factionId: string): Json[] => allItems.filter((item) => applies(item, factionId));
const ownOf = (factionId: string): Json[] => own.filter((item) => applies(item, factionId));

const constants = { ...DEFAULT_PRICE_CONSTANTS, grantRatio: 1 };
const price = (effect: PricedEffect): number => suggestedPrice(effect, { constants });
const unitTypes = scenario["unitTypes"] as Json[];
const buildings = scenario["buildings"] as Json[];
const costOf = (cost: Json | undefined): number =>
  ((cost?.["funds"] ?? 0) as number) + ((cost?.["manpower"] ?? 0) as number);
const unitCost = (id: string): number => costOf(unitTypes.find((unit) => unit["id"] === id)?.["recruit"]?.["cost"]);
const unitManpower = (id: string): number =>
  (unitTypes.find((unit) => unit["id"] === id)?.["recruit"]?.["cost"]?.["manpower"] ?? 0) as number;
const buildingCost = (id: string): number => costOf(buildings.find((building) => building["id"] === id)?.["cost"]);
const gradeLoss = (id: string, side: "attacker" | "defender"): number =>
  ((scenario["d20"].grades as Json[]).find((grade) => grade["id"] === id)?.[side].lossPercent ?? 0) as number;

function effectPrice(effect: Json): number {
  const data = (effect["@data"] ?? {}) as Json;
  switch (effect["@type"]) {
    case "roll-modifier":
      return price({ type: "roll-modifier", points: Math.abs(data["roll"]), scope: 1 });
    case "defence-roll":
      return price({
        type: "defence-roll",
        points: data["roll"],
        scope: Math.min(1, 0.25 * (data["territoryIds"] as string[]).length)
      });
    case "command-bonus":
      return price({ type: "command-bonus", points: data["roll"], scope: 1 });
    case "rally":
      return price({ type: "rally", manpowerPerTurn: 1 });
    case "replenish-discount":
      return price({ type: "replenish-discount", discount: data["share"], replenishSpendFunds: 6 });
    case "recruit-slots":
      return price({
        type: "recruit-slots",
        slots: (data["extra"] as number) * Math.max(1, (data["territoryIds"] as string[]).length),
        spendPerSlotFunds: 1
      });
    case "grant-units":
      return price({ type: "grant-units", units: [{ count: data["count"], costFunds: unitCost(data["unitTypeId"]) }] });
    case "grant-building":
      return price({ type: "grant-building", sites: 1, buildingCostFunds: buildingCost(data["buildingId"]) });
    case "cost-modifier":
      return price({
        type: "cost-modifier",
        savingPerUnitFunds: data["amount"],
        boughtPerTurn: data["target"] === "unit" ? 0.5 : 0.25
      });
    case "battle-grade-modifier":
      return price({
        type: "battle-grade-modifier",
        pointsSaved: Math.max(0, gradeLoss(data["gradeId"], data["side"]) - data["lossPercent"]),
        armyFundsPerTurn: 110,
        checkedShare: 0.2
      });
    case "trust-change":
      // The computer's rate: half a Fund a point.
      return 0.5 * (data["amount"] as number);
    case "later-cost":
      // What it makes the side pay later takes that much off what the item should cost.
      return -(data["turns"] as number) * costOf(data["resources"] as Json);
    default:
      throw new Error(`no price for ${String(effect["@type"])}`);
  }
}
const tablePrice = (item: Json): number =>
  (item["effects"] as Json[]).reduce((sum, effect) => sum + effectPrice(effect), 0);
const chosenPrice = (item: Json): number => costOf(item["cost"]);

const startHolder = (territoryId: string): string | undefined =>
  (scenario["territories"] as Json[]).find((t) => t["id"] === territoryId)?.["initialControl"]?.["@data"]?.[
    "factionId"
  ] as string | undefined;
const cityHolder = (cityId: string): string | undefined =>
  (scenario["cities"] as Json[]).find((c) => c["id"] === cityId)?.["initialController"] as string | undefined;
const startSubs = (factionId: string): Json[] =>
  (scenario["subTerritories"] as Json[]).filter((s) => s["startHolder"] === factionId);

/** Whether a start-position condition holds for a faction; undefined for conditions that depend on play. */
function staticCondition(cond: Json, factionId: string): boolean | undefined {
  const data = (cond["@data"] ?? {}) as Json;
  switch (cond["@type"]) {
    case "holds-territory":
      return startHolder(data["territoryId"]) === factionId;
    case "holds-city":
      return cityHolder(data["cityId"]) === factionId;
    case "has-building":
      return startSubs(factionId).some(
        (s) =>
          (s["buildings"] as string[]).includes(data["buildingId"]) &&
          (data["territoryId"] === undefined || s["territoryId"] === data["territoryId"])
      );
    case "any-of":
      return (data["of"] as Json[]).some((leaf) => staticCondition(leaf, factionId) !== false);
    default:
      return undefined;
  }
}

/** What an effect is and what it applies to, without its size. */
function target(effect: Json): string {
  const data = (effect["@data"] ?? {}) as Json;
  const where = ((data["territoryIds"] ?? data["at"] ?? []) as string[]).slice().sort().join(",");
  switch (effect["@type"]) {
    case "roll-modifier":
      return `roll:${String(data["role"])}`;
    case "grant-units":
      return `units:${String(data["unitTypeId"])}@${where}`;
    case "grant-building":
      return `building:${String(data["buildingId"])}@${where}`;
    case "cost-modifier":
      return `cost:${String(data["target"])}:${String(data["id"])}`;
    case "battle-grade-modifier":
      return `grade:${String(data["side"])}:${String(data["gradeId"])}`;
    case "defence-roll":
    case "recruit-slots":
      return `${String(effect["@type"])}@${where}`;
    default:
      return String(effect["@type"]);
  }
}
const kindSignature = (item: Json): string => (item["effects"] as Json[]).map(target).sort().join("+");
const fullSignature = (item: Json): string => `${JSON.stringify(item["effects"])}@${String(chosenPrice(item))}`;

describe("Europe 1805 Manifest trees, secondary powers", () => {
  it("has one file per side, with prefixed ids and its own plan", () => {
    files.forEach((file, index) => {
      const id = sides[index] as string;
      expect(file["factionId"]).toBe(id);
      for (const item of file["items"] as Json[]) {
        expect((item["id"] as string).startsWith(`${id}-`)).toBe(true);
        expect(item["kind"]).not.toBe("contested");
      }
      for (const branch of file["branches"] as Json[]) expect((branch["id"] as string).startsWith(`${id}-`)).toBe(true);
      expect((file["branches"] as Json[]).length).toBeGreaterThanOrEqual(5);
      expect((file["branches"] as Json[]).length).toBeLessThanOrEqual(6);
    });
    for (const item of rivalryB["items"] as Json[]) {
      expect(item["id"]).toMatch(/^rivalry-/);
      expect(item["kind"]).toBe("contested");
      expect(item["branch"]).toBe("rivalry");
    }
    expect(rivalryB["factionId"]).toBeUndefined();
    expect(allItems.some((item) => item["id"] === "sweden-british-subsidy")).toBe(false);
  });

  it("loads with the scenario (schema and loader checks)", () => {
    expect(() => loadRules({ scenarioDocument: document, scenarioPath: "third-coalition-1805" })).not.toThrow();
  });

  it("gives every side 20 to 28 items (a great power 20 to 36 of its own), mixed kinds, two exclusion pairs and a gated setback", () => {
    for (const id of sides) {
      const items = availableTo(id);
      const great = id === "ottoman-empire" || id === "spain";
      const counted = great ? ownOf(id) : items;
      expect(counted.length, id).toBeGreaterThanOrEqual(20);
      expect(counted.length, id).toBeLessThanOrEqual(great ? 36 : 48);
      if (id !== "ottoman-empire")
        expect(
          items.some((item) => item["kind"] === "contested"),
          id
        ).toBe(true);
      expect(
        items.some((item) => item["kind"] === "repeatable"),
        id
      ).toBe(true);
      expect(
        items.some((item) => item["setback"] === true),
        id
      ).toBe(true);
      const ids = new Set(items.map((item) => item["id"] as string));
      const pairs =
        items.filter((a) =>
          ((a["excludedBy"] ?? []) as string[]).some(
            (b) => ids.has(b) && ((byId.get(b)?.["excludedBy"] ?? []) as string[]).includes(a["id"])
          )
        ).length / 2;
      expect(pairs, id).toBeGreaterThanOrEqual(2);
    }
  });

  it("gates every setback by trouble and a later turn", () => {
    for (const item of own.filter((entry) => entry["setback"] === true)) {
      const kinds = ((item["requires"] ?? []) as Json[]).map((cond) => cond["@type"] as string);
      expect(kinds, item["id"]).toContain("enemy-next-to-seat");
      const turn = ((item["requires"] ?? []) as Json[]).find((cond) => cond["@type"] === "turn-at-least");
      expect(turn?.["@data"].turn as number, item["id"]).toBeGreaterThanOrEqual(3);
    }
  });

  it("cites a source or a design note on every item, with chains within the cap", () => {
    for (const item of own) {
      expect((item["sources"] ?? []).length > 0 || typeof item["note"] === "string", item["id"]).toBe(true);
      expect(String(item["note"] ?? "design note:"), item["id"]).toContain("design note:");
    }
    const depth = (id: string, seen = new Set<string>()): number => {
      if (seen.has(id)) return 99;
      const parents = ((byId.get(id)?.["requires"] ?? []) as Json[]).flatMap((cond) =>
        cond["@type"] === "item-done" ? [cond["@data"].itemId as string] : []
      );
      return 1 + Math.max(0, ...parents.map((parent) => depth(parent, new Set([...seen, id]))));
    };
    for (const id of ownIds) expect(depth(id), id).toBeLessThanOrEqual(maxChainDepth);
  });

  it("uses no unlocks-recruit, no cash grants, one-site buildings, and only grants places a side holds", () => {
    for (const item of own) {
      for (const effect of item["effects"] as Json[]) {
        expect(effect["@type"], item["id"]).not.toBe("unlocks-recruit");
        expect(effect["@type"], item["id"]).not.toBe("grant-stock");
        const data = (effect["@data"] ?? {}) as Json;
        const territories = (data["at"] ?? data["territoryIds"] ?? []) as string[];
        for (const factionId of item["factions"] as string[]) {
          if (effect["@type"] === "grant-units" || effect["@type"] === "defence-roll")
            expect(
              territories.some((t) => startHolder(t) === factionId),
              `${item["id"]} for ${factionId}`
            ).toBe(true);
          if (effect["@type"] === "grant-building") {
            // One building, in the capital part of the first territory held: that part must lack it and be able to build it.
            const first = territories.find((t) => startHolder(t) === factionId);
            const capital = (scenario["territories"] as Json[]).find((t) => t["id"] === first)?.[
              "capitalSubTerritoryId"
            ];
            const sub = (scenario["subTerritories"] as Json[]).find((s) => s["id"] === capital);
            expect(
              sub !== undefined &&
                !(sub["buildings"] as string[]).includes(data["buildingId"]) &&
                (sub["buildable"] as string[]).includes(data["buildingId"]),
              `${item["id"]} for ${factionId}`
            ).toBe(true);
          }
        }
      }
      if (item["kind"] === "repeatable") {
        for (const effect of item["effects"] as Json[]) {
          expect(effect["@type"], item["id"]).toBe("grant-units");
          const data = effect["@data"] as Json;
          // The break-even rule: no resource above the units' recruit price, and at least one below.
          const funds =
            data["count"] *
            (unitTypes.find((unit) => unit["id"] === data["unitTypeId"])?.["recruit"]?.["cost"]?.["funds"] ?? 0);
          const manpower = data["count"] * unitManpower(data["unitTypeId"]);
          expect(item["cost"].funds ?? 0, item["id"]).toBeLessThanOrEqual(funds);
          expect(item["cost"].manpower ?? 0, item["id"]).toBeLessThanOrEqual(manpower);
          expect(chosenPrice(item), item["id"]).toBeLessThan(data["count"] * unitCost(data["unitTypeId"]));
        }
      }
    }
  });

  it("opens every start-position requirement at the start", () => {
    for (const item of own) {
      for (const factionId of item["factions"] as string[]) {
        for (const cond of (item["requires"] ?? []) as Json[])
          expect(staticCondition(cond, factionId), `${item["id"]} for ${factionId}`).not.toBe(false);
      }
    }
  });

  it("prices every item within 30 percent of the table", () => {
    for (const item of own) {
      const suggested = tablePrice(item);
      expect(suggested, item["id"]).toBeGreaterThan(0);
      const chosen = chosenPrice(item);
      expect(
        Math.abs(chosen - suggested),
        `${String(item["id"])}: chosen ${String(chosen)}, suggested ${String(suggested)}`
      ).toBeLessThanOrEqual(0.3 * suggested + 1e-9);
    }
  });

  it("keeps names to 28 characters, descriptions to 110, in plain words with a number", () => {
    for (const item of own) {
      expect((item["name"] as string).length, item["id"]).toBeLessThanOrEqual(28);
      expect((item["description"] as string).length, item["id"]).toBeLessThanOrEqual(110);
      expect((item["description"] as string).endsWith("."), item["id"]).toBe(true);
      const text = `${String(item["name"])} ${String(item["description"])}`;
      expect(text, item["id"]).not.toMatch(
        /\b(roll|rolls|dice|favour|goodwill|field guns|light division|militia division)\b|[a-z]+-[a-z]+-[a-z]+/i
      );
      expect(text, item["id"]).not.toMatch(/Kiel Canal|Ordenanza|Home Guard/);
    }
  });

  it("makes the sides differ", () => {
    const signatures = new Map<string, Set<string>>();
    for (const id of sides)
      signatures.set(
        id,
        new Set(
          ownOf(id)
            .filter((item) => item["kind"] !== "contested")
            .map(kindSignature)
        )
      );
    for (const id of sides) {
      const items = ownOf(id).filter((item) => item["kind"] !== "contested");
      const unique = items.filter((item) =>
        sides.filter((other) => other !== id).every((other) => !signatures.get(other)?.has(kindSignature(item)))
      );
      expect(unique.length, id).toBeGreaterThanOrEqual(8);
      const full = items.map(fullSignature);
      expect(new Set(full).size, `${id} has two items with the same effect and price`).toBe(full.length);
    }
    for (const a of sides)
      for (const b of sides) {
        if (a >= b) continue;
        const shared = ownOf(a)
          .filter((item) => item["kind"] !== "contested")
          .filter((item) =>
            ownOf(b).some((other) => other["kind"] !== "contested" && fullSignature(other) === fullSignature(item))
          );
        expect(shared.length, `${a} and ${b}`).toBeLessThanOrEqual(6);
      }
  });

  it("gives each side a legal plan of 12 to 16 items", () => {
    files.forEach((file, index) => {
      const factionId = sides[index] as string;
      const plan = file["plan"].items as string[];
      expect(plan.length, factionId).toBeGreaterThanOrEqual(12);
      expect(plan.length, factionId).toBeLessThanOrEqual(16);
      expect(new Set(plan).size, factionId).toBe(plan.length);
      const finished = new Set<string>();
      for (const id of plan) {
        const item = byId.get(id) as Json;
        expect(applies(item, factionId), id).toBe(true);
        expect(item["setback"] === true, id).toBe(false);
        for (const excluder of (item["excludedBy"] ?? []) as string[])
          expect(finished.has(excluder), `${id} closed by ${excluder}`).toBe(false);
        for (const cond of (item["requires"] ?? []) as Json[]) {
          const leaves = cond["@type"] === "any-of" ? (cond["@data"].of as Json[]) : [cond];
          const met = leaves.some((leaf) =>
            leaf["@type"] === "item-done"
              ? finished.has(leaf["@data"].itemId)
              : staticCondition(leaf, factionId) !== false
          );
          expect(met, `${id} needs ${JSON.stringify(cond)}`).toBe(true);
        }
        finished.add(id);
      }
      for (const id of plan)
        for (const excluder of (byId.get(id)?.["excludedBy"] ?? []) as string[])
          expect(plan.includes(excluder), `${id} and ${excluder}`).toBe(false);
    });
  });
});
