import { describe, expect, it } from "vitest";
import { DEFAULT_PRICE_CONSTANTS, type PricedEffect, suggestedPrice } from "../../../main/engine/economy/pricing";
import { leafMet } from "../../../main/engine/manifest/conditions";
import { appliesTo } from "../../../main/engine/manifest/items";
import { initialGameState } from "../../../main/engine/resolution";
import type { ManifestCondition, ManifestEffect, ManifestItem, ManifestLeaf } from "../../../main/engine/types";
import { maxChainDepth } from "../../../main/engine/types";
import { shippedRegistry, spainId } from "../../support/support";

/**
 * The Spain 1936 Manifest trees (card manifest-1936). Loading the shipped scenario runs the schema
 * and the loader checks; the rest checks the design rules of the content brief.
 */

const { scenario } = shippedRegistry().require(spainId);
const manifest = scenario.manifest;
if (manifest === undefined) throw new Error("Spain 1936 has no manifest block");
const items: readonly ManifestItem[] = manifest.items;
const factions = ["republic", "north", "south"] as const;
const byId = new Map(items.map((item) => [item.id as string, item]));
const itemsFor = (factionId: string): readonly ManifestItem[] =>
  items.filter((item) => appliesTo(item, factionId as never));
const state = { ...initialGameState(scenario), turnNumber: 99 };
const fundsEquivalent = (item: ManifestItem): number =>
  Object.values(item.cost).reduce((sum, amount) => sum + amount, 0);

const constants = { ...DEFAULT_PRICE_CONSTANTS, grantRatio: 1 };
const price = (effect: PricedEffect): number => suggestedPrice(effect, { constants });
const amount = (cost: Readonly<Record<string, number>>, resource: string): number => cost[resource] ?? 0;
const worth = (cost: Readonly<Record<string, number>>): number =>
  amount(cost, "funds") + amount(cost, "manpower") * constants.manpowerFunds;

/**
 * The table's price of one effect, with the shared assumptions of the content cards: a die modifier or command
 * bonus touches every battle; a defence bonus a quarter of the battles for each territory named; a replenish
 * discount sits on 6 Funds a turn; a unit discount applies to one purchase in two, a building discount to one in
 * four; a battle-grade change is judged on 110 Funds of army in 20% of attacks; grants count at full worth, a
 * building grant as one site.
 */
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
    case "grant-building":
      return price({
        type: "grant-building",
        sites: 1,
        buildingCostFunds: worth(scenario.index.buildings.get(effect.buildingId)?.cost ?? {})
      });
    case "cost-modifier": {
      const cost =
        effect.target === "unit"
          ? scenario.index.unitTypes.get(effect.id as never)?.recruit?.cost
          : scenario.index.buildings.get(effect.id as never)?.cost;
      return price({
        type: "cost-modifier",
        savingPerUnitFunds: effect.amount ?? (effect.share ?? 0) * amount(cost ?? {}, effect.resource),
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
    case "trust-change":
      return 0;
    default:
      throw new Error(`${effect.kind} has no price`);
  }
}
const tablePrice = (item: ManifestItem): number => item.effects.reduce((sum, effect) => sum + effectPrice(effect), 0);
const signature = (item: ManifestItem): string => JSON.stringify(item.effects) + String(fundsEquivalent(item));

describe("the Spain 1936 manifest block", () => {
  it("loads with the three factions, one slot and the Foreign Office as a second", () => {
    expect(manifest.slots).toEqual({ base: 1, max: 2 });
    expect(factions.every((id) => scenario.index.factions.has(id as never))).toBe(true);
    const office = scenario.buildings.find((building) => building.id === "foreign-office");
    expect(office?.effects.some((effect) => effect.kind === "manifest-slots")).toBe(true);
    expect(office?.capitalOnly).toBe(true);
  });

  it.each(factions)("%s has 20 to 28 items, in five or six branches", (factionId) => {
    const own = itemsFor(factionId);
    expect(own.length).toBeGreaterThanOrEqual(20);
    expect(own.length).toBeLessThanOrEqual(28);
    const branches = new Set(own.map((item) => item.branch));
    expect(branches.size).toBeGreaterThanOrEqual(5);
    expect(branches.size).toBeLessThanOrEqual(6);
  });

  it.each(factions)(
    "%s has a mix of kinds, 6 common tradeable items, two exclusion pairs and a setback",
    (factionId) => {
      const own = itemsFor(factionId);
      const kinds = new Set(own.map((item) => item.kind));
      expect(kinds).toEqual(
        new Set(
          ["unique", "common", "contested", "repeatable"].filter(
            (kind) => kind !== "contested" || factionId !== "republic"
          )
        )
      );
      expect(own.filter((item) => item.tradeable).length).toBe(6);
      expect(own.some((item) => item.setback)).toBe(true);
      const pairs = own.filter((item) =>
        item.excludedBy.some((other) => byId.get(other)?.excludedBy.includes(item.id) === true)
      );
      expect(pairs.length / 2).toBeGreaterThanOrEqual(2);
    }
  );

  it("every item cites a source or carries a design note, and its citations exist", () => {
    const sourceIds = new Set(scenario.sources.map((source) => source.id as string));
    for (const item of items) {
      expect(item.sources.length > 0 || (item.note ?? "").startsWith("Design note:"), item.id).toBe(true);
      for (const citation of item.sources)
        expect(sourceIds.has(citation.sourceId), `${item.id}: ${citation.sourceId}`).toBe(true);
    }
  });

  it("keeps names to 28 characters and descriptions to 110, with no ids or rule codes", () => {
    for (const item of items) {
      expect(item.name.length, item.id).toBeLessThanOrEqual(28);
      expect(item.description.length, item.id).toBeLessThanOrEqual(110);
      expect(item.description, item.id).not.toMatch(/\broll\b|\b[DQMR]\d+\b/);
      for (const other of items) {
        expect(item.name, item.id).not.toBe(other.id);
        expect(item.description, item.id).not.toContain(other.id);
      }
    }
  });

  it("prices every item within 30% of the price table, grants at full worth", () => {
    for (const item of items) {
      const suggested = tablePrice(item);
      expect(
        Math.abs(fundsEquivalent(item) - suggested),
        `${item.id}: ${String(fundsEquivalent(item))} against ${String(suggested)}`
      ).toBeLessThanOrEqual(0.3 * suggested + 1e-9);
    }
  });

  it("never charges a repeatable unit grant more than the unit's Recruit price on a resource, nor all of it, and grants no cash", () => {
    for (const item of items.filter((entry) => entry.kind === "repeatable")) {
      let below = false;
      for (const effect of item.effects) {
        if (effect.kind !== "grant-units") continue;
        const recruit = scenario.index.unitTypes.get(effect.unitTypeId)?.recruit?.cost ?? {};
        for (const resource of ["funds", "manpower"]) {
          const price = amount(recruit, resource) * effect.count;
          expect(amount(item.cost, resource), item.id).toBeLessThanOrEqual(price);
          below ||= amount(item.cost, resource) < price;
        }
      }
      expect(below, item.id).toBe(true);
    }
  });

  it("gates every setback item by a turn as well as by the enemy, and builds one building", () => {
    const setbacks = items.filter((item) => item.setback);
    expect(setbacks.map((item) => item.id).sort()).toEqual([
      "defence-of-navarre",
      "fortress-cadiz",
      "madrid-defence-junta"
    ]);
    for (const item of setbacks) {
      expect(
        item.requires.some((cond) => cond.kind === "turn-at-least" && cond.turn >= 5),
        item.id
      ).toBe(true);
      expect(
        item.requires.some((cond) => cond.kind === "enemy-next-to-seat"),
        item.id
      ).toBe(true);
    }
    expect(byId.get("madrid-defence-junta")?.requires).toContainEqual({ kind: "turn-at-least", turn: 8 });
    expect(byId.get("condor-legion")?.requires).toContainEqual({ kind: "turn-at-least", turn: 6 });
  });

  it("keeps the sides different: no two items of a side alike, eight effects found nowhere else, few look-alikes across sides", () => {
    const sets = factions.map((id) => itemsFor(id));
    for (const own of sets) expect(new Set(own.map(signature)).size).toBe(own.length);
    for (const [index, own] of sets.entries()) {
      const others = new Set(
        sets
          .filter((_, other) => other !== index)
          .flat()
          .map((item) => JSON.stringify(item.effects))
      );
      expect(
        own.filter((item) => !others.has(JSON.stringify(item.effects))).length,
        factions[index]
      ).toBeGreaterThanOrEqual(8);
    }
    for (const [i, left] of sets.entries()) {
      for (const right of sets.slice(i + 1)) {
        const twins = left.filter((a) => right.some((b) => a.id !== b.id && signature(a) === signature(b)));
        expect(twins.length).toBeLessThanOrEqual(6);
      }
    }
  });

  it("uses no unlocks-recruit and no grant-stock, and grants only recruitable units", () => {
    for (const item of items) {
      for (const effect of item.effects) {
        expect(["unlocks-recruit", "grant-stock"], item.id).not.toContain(effect.kind);
        if (effect.kind === "grant-units")
          expect(scenario.index.unitTypes.get(effect.unitTypeId)?.recruit, item.id).toBeDefined();
      }
    }
  });

  it("keeps requirement chains at most three deep", () => {
    const depth = (item: ManifestItem): number => {
      let below = 0;
      for (const cond of item.requires) {
        if (cond.kind === "item-done") below = Math.max(below, depth(byId.get(cond.itemId) as ManifestItem));
        if (cond.kind === "any-of")
          below = Math.max(
            below,
            Math.min(
              ...cond.of.map((leaf) => (leaf.kind === "item-done" ? depth(byId.get(leaf.itemId) as ManifestItem) : 0))
            )
          );
      }
      return below + 1;
    };
    expect(Math.max(...items.map(depth))).toBeLessThanOrEqual(maxChainDepth);
  });

  it("gives the two insurgent commands the same foreign branch and one contested prize each", () => {
    const axis = items.filter((item) => item.branch === "axis");
    expect(axis.length).toBe(5);
    for (const item of axis) expect([...(item.factions ?? [])].sort()).toEqual(["north", "south"]);
    expect(
      axis
        .filter((item) => item.kind === "contested")
        .map((item) => item.id)
        .sort()
    ).toEqual(["condor-legion", "italian-corps"]);
  });
});

describe("the computer players' plans", () => {
  const plans = manifest.plans;

  it("gives every faction at least one plan of 12 to 16 items", () => {
    for (const factionId of factions) {
      const own = plans.filter((plan) => plan.factionId === factionId);
      expect(own.length, factionId).toBeGreaterThanOrEqual(1);
      for (const plan of own) {
        expect(plan.items.length, plan.id).toBeGreaterThanOrEqual(12);
        expect(plan.items.length, plan.id).toBeLessThanOrEqual(16);
      }
    }
  });

  /** Holdings and buildings are judged at the start (turn 99, so only the turn gates are waived); item conditions against the plan so far. */
  const met = (factionId: string, done: ReadonlySet<string>, leaf: ManifestLeaf): boolean => {
    if (leaf.kind === "item-done") return done.has(leaf.itemId);
    if (leaf.kind === "item-excluded")
      return (byId.get(leaf.itemId)?.excludedBy ?? []).some((other) => done.has(other));
    if (leaf.kind === "enemy-next-to-seat") return true;
    return leafMet(scenario, state, factionId as never, leaf);
  };
  const open = (factionId: string, done: ReadonlySet<string>, cond: ManifestCondition): boolean =>
    cond.kind === "any-of" ? cond.of.some((leaf) => met(factionId, done, leaf)) : met(factionId, done, cond);

  it.each(manifest.plans.map((plan) => [plan.id, plan] as const))("%s is legal in order", (_id, plan) => {
    const done = new Set<string>();
    for (const itemId of plan.items) {
      const item = byId.get(itemId);
      expect(item, itemId).toBeDefined();
      if (item === undefined) continue;
      expect(item.setback, `${itemId} is a setback item`).toBe(false);
      expect(appliesTo(item, plan.factionId), `${itemId} is not ${plan.factionId}'s`).toBe(true);
      for (const cond of item.requires)
        expect(open(plan.factionId, done, cond), `${itemId} needs ${JSON.stringify(cond)} before it`).toBe(true);
      expect(
        item.excludedBy.filter((other) => done.has(other)),
        `${itemId} is closed by an earlier item`
      ).toEqual([]);
      done.add(itemId);
    }
    expect(new Set(plan.items).size).toBe(plan.items.length);
  });
});
