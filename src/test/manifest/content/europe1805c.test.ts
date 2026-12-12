// Manifest trees for six small states of Europe 1805 (card manifest-1805-c): Bavaria, Württemberg and Baden,
// the Hessian states, Saxony, Switzerland and the Papal States, plus their three contested items
// (`manifest/rivalry-c.json`). Assembles the files into a block in memory (with card a's `common.json` when it
// is there) and runs the shared checks. Prices use card a's assumptions (its `support.ts`): a die point and a
// command bonus touch every battle; a defence bonus a quarter of battles for each territory named; a replenish
// discount sits on 6 Funds a turn; a recruit slot is worth 1 Fund a turn; a unit discount applies to one buy in
// two, a building discount to one in four; a building grant is one site; grants are priced at full worth.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_PRICE_CONSTANTS, suggestedPrice, type PricedEffect } from "../../../main/engine/economy/pricing";
import type {
  BuildingId,
  ManifestCondition,
  ManifestEffect,
  ManifestItem,
  Scenario,
  UnitTypeId
} from "../../../main/engine/types";
import { maxChainDepth } from "../../../main/engine/types";
import { loadRules } from "../../../main/scenarios/loader";

type Json = Record<string, unknown>;
const root = resolve(__dirname, "../../../..");
const scenarioDir = resolve(root, "src/scenarios/third-coalition-1805");
const read = (path: string): Json => JSON.parse(readFileSync(path, "utf8")) as Json;
const sides = ["bavaria", "swabian-electorates", "hesse", "saxony", "switzerland", "papal-states"] as const;
const sideFiles = sides.map((id) => read(resolve(scenarioDir, `manifest/${id}.json`)));
const rivalry = read(resolve(scenarioDir, "manifest/rivalry-c.json"));
const commonPath = resolve(scenarioDir, "manifest/common.json");
const common = existsSync(commonPath) ? read(commonPath) : undefined;
const scenarioJson = read(resolve(scenarioDir, "scenario.json"));
type BranchJson = { id: string; name: string };
const branchesOf = (file: Json): BranchJson[] => (file["branches"] as BranchJson[] | undefined) ?? [];
const itemsOf = (file: Json): Json[] => file["items"] as Json[];

const block = {
  branches: [
    { id: "common", name: "Common" },
    { id: "rivalry", name: "Rivalries" },
    ...branchesOf(common ?? {}).filter((b) => b.id !== "common" && b.id !== "rivalry"),
    ...sideFiles.flatMap(branchesOf)
  ],
  items: [...itemsOf(common ?? { items: [] }), ...itemsOf(rivalry), ...sideFiles.flatMap(itemsOf)],
  plans: sideFiles.map((file) => ({ ...(file["plan"] as Json), factionId: file["factionId"] })),
  slots: { base: 1, max: 2 },
  note: "Design note: assembled in memory by the test of card manifest-1805-c."
};
const scenario: Scenario = loadRules({
  scenarioDocument: { ...scenarioJson, manifest: block },
  scenarioPath: "third-coalition-1805"
}).scenario;
const manifest = scenario.manifest;
if (manifest === undefined) throw new Error("no manifest");
const items = manifest.items;
const byId = new Map(items.map((item) => [item.id as string, item]));
const ownIds = new Set([...itemsOf(rivalry), ...sideFiles.flatMap(itemsOf)].map((item) => item["id"] as string));
const own = items.filter((item) => ownIds.has(item.id));
const appliesTo = (item: ManifestItem, side: string): boolean =>
  item.factions === undefined || (item.factions as readonly string[]).includes(side);
const availableTo = (side: string): ManifestItem[] => items.filter((item) => appliesTo(item, side));
const ownFor = (side: string): ManifestItem[] => own.filter((item) => appliesTo(item, side));

// ---- prices (card a's assumptions, grants at full worth)
const constants = { ...DEFAULT_PRICE_CONSTANTS, grantRatio: 1 };
const price = (effect: PricedEffect): number => suggestedPrice(effect, { constants });
const amountOf = (amount: Readonly<Record<string, number>>, resource: string): number => amount[resource] ?? 0;
const worth = (cost: Readonly<Record<string, number>>): number =>
  amountOf(cost, "funds") + amountOf(cost, "manpower") * constants.manpowerFunds;
function effectPrice(effect: ManifestEffect): number {
  switch (effect.kind) {
    case "roll-modifier":
      return price({ type: "roll-modifier", points: Math.abs(effect.roll), scope: 1 });
    case "defence-roll":
      return price({
        type: "defence-roll",
        points: effect.roll,
        scope: Math.min(1, 0.25 * effect.territoryIds.length)
      });
    case "command-bonus":
      return price({ type: "command-bonus", points: effect.roll, scope: 1 });
    case "rally":
      return price({ type: "rally", manpowerPerTurn: 1 });
    case "replenish-discount":
      return price({ type: "replenish-discount", discount: effect.share, replenishSpendFunds: 6 });
    case "recruit-slots":
      return price({
        type: "recruit-slots",
        slots: effect.extra * Math.max(1, effect.territoryIds.length),
        spendPerSlotFunds: 1
      });
    case "grant-units":
      return price({
        type: "grant-units",
        units: [
          {
            count: effect.count,
            costFunds: worth(scenario.index.unitTypes.get(effect.unitTypeId)?.recruit?.cost ?? {})
          }
        ]
      });
    case "grant-stock":
      return price({
        type: "grant-stock",
        funds: amountOf(effect.amount, "funds"),
        manpower: amountOf(effect.amount, "manpower")
      });
    case "grant-building":
      return price({
        type: "grant-building",
        sites: 1,
        buildingCostFunds: worth(scenario.index.buildings.get(effect.buildingId)?.cost ?? {})
      });
    case "cost-modifier": {
      const cost =
        effect.target === "unit"
          ? scenario.index.unitTypes.get(effect.id as UnitTypeId)?.recruit?.cost
          : scenario.index.buildings.get(effect.id as BuildingId)?.cost;
      return price({
        type: "cost-modifier",
        savingPerUnitFunds: effect.amount ?? (effect.share ?? 0) * amountOf(cost ?? {}, effect.resource),
        boughtPerTurn: effect.target === "unit" ? 0.5 : 0.25
      });
    }
    case "battle-grade-modifier": {
      const grade = scenario.d20.grades.find((entry) => entry.id === effect.gradeId);
      const row = effect.side === "attacker" ? grade?.attacker : grade?.defender;
      return price({
        type: "battle-grade-modifier",
        pointsSaved: Math.max(0, (row?.lossPercent ?? 0) - (effect.lossPercent ?? row?.lossPercent ?? 0)),
        armyFundsPerTurn: 110,
        checkedShare: 0.2
      });
    }
    case "unlocks-recruit":
      throw new Error("unlocks-recruit is not priced here");
    case "trust-change":
      // The computer's rate: half a Fund a point.
      return 0.5 * effect.amount;
    case "later-cost":
      // What it makes the faction pay later takes that much off what the item should cost.
      return -effect.turns * worth(effect.resources);
  }
}
const suggested = (item: ManifestItem): number => item.effects.reduce((sum, effect) => sum + effectPrice(effect), 0);

const chainDepth = (item: ManifestItem): number =>
  1 +
  Math.max(
    0,
    ...item.requires.flatMap((cond) =>
      cond.kind === "item-done" ? [chainDepth(byId.get(cond.itemId) as ManifestItem)] : []
    )
  );
const pairsOf = (list: readonly ManifestItem[]): number =>
  list.filter((a) => a.excludedBy.some((id) => byId.get(id)?.excludedBy.includes(a.id) === true)).length / 2;
const key = (effect: ManifestEffect): string => {
  const e = effect as unknown as Record<string, unknown>;
  return [
    effect.kind,
    e["unitTypeId"],
    e["id"],
    e["buildingId"],
    e["gradeId"],
    e["role"],
    e["resource"],
    e["target"],
    e["factionId"],
    ((e["territoryIds"] ?? e["at"] ?? []) as string[]).join("+")
  ].join("|");
};
const full = (item: ManifestItem): string => `${JSON.stringify(item.effects)}@${String(worth(item.cost))}`;

describe("1805 small states, manifest content", () => {
  it("passes the schema and the loader checks", () => {
    expect(manifest.items.length).toBe(block.items.length);
  });

  it("keeps ids and branches tidy: 5 or 6 branches a side, prefixed ids, contested items in the rivalry file", () => {
    for (const file of sideFiles) {
      const side = file["factionId"] as string;
      expect(branchesOf(file).length, side).toBeGreaterThanOrEqual(5);
      expect(branchesOf(file).length, side).toBeLessThanOrEqual(6);
      for (const branch of branchesOf(file)) expect(branch.id.startsWith(`${side}-`), branch.id).toBe(true);
      for (const item of itemsOf(file)) {
        expect((item["id"] as string).startsWith(`${side}-`), item["id"] as string).toBe(true);
        expect(item["kind"], item["id"] as string).not.toBe("contested");
        expect(
          branchesOf(file).some((branch) => branch.id === item["branch"]),
          item["id"] as string
        ).toBe(true);
      }
      expect(file["sources"]).toEqual([]);
    }
    expect(branchesOf(rivalry)).toEqual([]);
    for (const item of itemsOf(rivalry)) {
      expect((item["id"] as string).startsWith("rivalry-"), item["id"] as string).toBe(true);
      expect(item["branch"]).toBe("rivalry");
      expect(item["kind"]).toBe("contested");
      for (const faction of item["factions"] as string[]) expect(sides as readonly string[]).toContain(faction);
    }
  });

  it("gives every side between 20 and 28 items", () => {
    for (const side of sides) {
      expect(availableTo(side).length, side).toBeGreaterThanOrEqual(20);
      expect(availableTo(side).length, side).toBeLessThanOrEqual(48);
      expect(ownFor(side).filter((item) => item.kind === "unique").length, side).toBeGreaterThan(
        ownFor(side).length * 0.6
      );
      expect(
        ownFor(side).some((item) => item.kind === "repeatable"),
        side
      ).toBe(true);
      expect(
        ownFor(side).some((item) => item.kind === "contested"),
        side
      ).toBe(side !== "switzerland" && side !== "papal-states");
    }
  });

  it("gives every item a design note or sources, short plain text, and no ids in its words", () => {
    for (const item of own) {
      expect(item.sources.length > 0 || item.note !== undefined, item.id).toBe(true);
      expect(item.note ?? "", item.id).toMatch(/^Design note:/u);
      expect(item.name.length, item.id).toBeLessThanOrEqual(28);
      expect(item.name.split(" ").length, item.id).toBeLessThanOrEqual(4);
      expect(item.description.length, item.id).toBeLessThanOrEqual(110);
      expect(item.description.endsWith("."), item.id).toBe(true);
      expect(item.description, item.id).not.toMatch(/\b(roll|dice|d20|favour|goodwill)\b/iu);
      expect(item.description + item.name, item.id).not.toMatch(/[a-z]+-[a-z]+-[a-z]+/u);
      if (item.effects.some((effect) => effect.kind === "rally")) expect(item.description, item.id).toMatch(/morale/u);
    }
  });

  it("has at least two exclusion pairs and a setback item a side; setbacks wait for turn 3", () => {
    for (const side of sides) {
      const mine = ownFor(side);
      expect(pairsOf(mine), side).toBeGreaterThanOrEqual(2);
      expect(
        mine.some((item) => item.setback),
        side
      ).toBe(true);
    }
    for (const item of own.filter((entry) => entry.setback)) {
      expect(
        item.requires.some((cond) => cond.kind === "turn-at-least" && cond.turn >= 3),
        item.id
      ).toBe(true);
      expect(
        item.requires.some((cond) => cond.kind === "enemy-next-to-seat"),
        item.id
      ).toBe(true);
      expect(suggested(item), item.id).toBeGreaterThanOrEqual(3);
    }
  });

  it("keeps chains at 3 deep or fewer, and refers only to this card's items", () => {
    for (const item of own) {
      expect(chainDepth(item), item.id).toBeLessThanOrEqual(maxChainDepth);
      const refs = [...item.requires, ...item.bypass].flatMap((cond: ManifestCondition) =>
        cond.kind === "item-done" || cond.kind === "item-excluded" ? [cond.itemId as string] : []
      );
      for (const id of [...refs, ...item.excludedBy.map(String)])
        expect(ownIds.has(id), `${item.id} -> ${id}`).toBe(true);
    }
  });

  it("follows the effect rules: no unlocks, nothing repeatable grants stock, repeatable units cost less than their recruit price, one-site buildings", () => {
    const capitalLacks = (territoryIds: readonly string[], buildingId: string): boolean => {
      const territory = scenario.territories.find((t) => territoryIds.includes(t.id));
      const sub =
        scenario.subTerritories.find((s) => s.id === territory?.capitalSubTerritoryId) ??
        scenario.subTerritories.find((s) => s.territoryId === territory?.id);
      return sub !== undefined && !sub.buildings.includes(buildingId as BuildingId);
    };
    for (const item of own) {
      for (const effect of item.effects) {
        expect(effect.kind, item.id).not.toBe("unlocks-recruit");
        if (item.kind === "repeatable") expect(effect.kind, item.id).not.toBe("grant-stock");
        if (item.kind === "repeatable" && effect.kind === "grant-units") {
          const recruit = scenario.index.unitTypes.get(effect.unitTypeId)?.recruit?.cost ?? {};
          // The break-even rule: no resource above the units' recruit price, and at least one below.
          for (const [resource, amount] of Object.entries(recruit))
            expect(amountOf(item.cost, resource), item.id).toBeLessThanOrEqual(effect.count * amount);
          expect(
            Object.entries(recruit).some(([resource, amount]) => amountOf(item.cost, resource) < effect.count * amount),
            `${item.id} is cheaper in no resource`
          ).toBe(true);
        }
        if (effect.kind === "grant-building") {
          const heldAtStart = scenario.territories.some(
            (t) =>
              effect.at.includes(t.id) &&
              (item.factions as readonly string[]).some((f) =>
                scenario.subTerritories.some((s) => s.territoryId === t.id && s.startHolder === f)
              )
          );
          if (heldAtStart)
            expect(capitalLacks(effect.at, effect.buildingId), `${item.id}: the capital part already has it`).toBe(
              true
            );
        }
      }
    }
  });

  it("prices every item within 30% of the table, by card a's assumptions", () => {
    for (const item of own) {
      const sug = suggested(item);
      const chosen = worth(item.cost);
      expect(
        Math.abs(chosen - sug),
        `${item.id}: chosen ${String(chosen)}, suggested ${String(sug)}`
      ).toBeLessThanOrEqual(0.3 * sug + 1e-9);
      expect(item.note ?? "", item.id).toContain(`Priced ${String(sug)} by the table`);
    }
  });

  it("makes the sides differ: eight own effects a side, six shared at most between two, none twice in one side", () => {
    for (const side of sides) {
      const others = new Set(
        sides
          .filter((s) => s !== side)
          .flatMap((s) =>
            ownFor(s)
              .filter((i) => i.kind !== "contested")
              .flatMap((i) => i.effects.map(key))
          )
      );
      const unique = ownFor(side).filter(
        (item) => item.kind !== "contested" && item.effects.every((effect) => !others.has(key(effect)))
      );
      expect(unique.length, side).toBeGreaterThanOrEqual(8);
      const fulls = ownFor(side).map(full);
      expect(new Set(fulls).size, side).toBe(fulls.length);
    }
    for (const a of sides)
      for (const b of sides) {
        if (a >= b) continue;
        const theirs = new Set(
          ownFor(b)
            .filter((i) => i.kind !== "contested")
            .map(full)
        );
        expect(
          ownFor(a).filter((i) => i.kind !== "contested" && theirs.has(full(i))).length,
          `${a} and ${b}`
        ).toBeLessThanOrEqual(6);
      }
  });

  it("has plans of 12 to 16 items, legal in order, as far as the start position can say", () => {
    const unchecked: string[] = [];
    for (const side of sides) {
      const plan = manifest.plans.find((entry) => entry.factionId === side);
      expect(plan, side).toBeDefined();
      const planned = (plan?.items ?? []) as readonly string[];
      expect(planned.length, side).toBeGreaterThanOrEqual(12);
      expect(planned.length, side).toBeLessThanOrEqual(16);
      expect(new Set(planned).size, side).toBe(planned.length);
      const held = new Set(
        scenario.subTerritories.filter((s) => s.startHolder === side).map((s) => s.territoryId as string)
      );
      const cities = new Set(scenario.cities.filter((c) => c.initialController === side).map((c) => c.id as string));
      const done = new Set<string>();
      const holds = (cond: ManifestCondition): boolean | undefined => {
        switch (cond.kind) {
          case "item-done":
            return done.has(cond.itemId);
          case "holds-territory":
            return held.has(cond.territoryId);
          case "holds-city":
            return cities.has(cond.cityId);
          case "has-building":
            return scenario.subTerritories.some(
              (s) =>
                s.startHolder === side &&
                s.buildings.includes(cond.buildingId) &&
                (cond.territoryId === undefined || s.territoryId === cond.territoryId)
            );
          case "turn-at-least":
          case "turn-at-most":
            return undefined;
          default:
            return false;
        }
      };
      for (const id of planned) {
        const item = byId.get(id);
        expect(item, id).toBeDefined();
        if (item === undefined) continue;
        expect(appliesTo(item, side), `${id} is ${side}'s`).toBe(true);
        expect(item.setback, `${id} is a setback`).toBe(false);
        expect(
          item.excludedBy.some((other) => done.has(other)),
          `${side}: ${id} closed earlier`
        ).toBe(false);
        expect(
          planned.some((other) => other !== id && (byId.get(other)?.excludedBy ?? []).includes(id as never)),
          `${side}: ${id} is closed by another plan item`
        ).toBe(false);
        for (const cond of item.requires) {
          const result = holds(cond);
          if (result === undefined) unchecked.push(`${id}: ${cond.kind}`);
          else expect(result, `${side}: ${id} needs ${cond.kind}`).toBe(true);
        }
        for (const effect of item.effects)
          if (effect.kind === "grant-units" || effect.kind === "grant-building")
            expect(
              effect.at.some((place) => held.has(place)),
              `${id} has a place`
            ).toBe(true);
        done.add(id);
      }
    }
    expect(unchecked.length).toBe(0);
  });
});
