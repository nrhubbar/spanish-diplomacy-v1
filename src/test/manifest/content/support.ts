import { describe, expect, it } from "vitest";
import { DEFAULT_PRICE_CONSTANTS, suggestedPrice, type PricedEffect } from "../../../main/engine/economy/pricing";
import {
  maxChainDepth,
  type BuildingId,
  type FactionId,
  type ManifestCondition,
  type ManifestEffect,
  type ManifestItem,
  type Scenario,
  type ScenarioId,
  type UnitTypeId
} from "../../../main/engine/types";
import { shippedRegistry } from "../../support/support";

/**
 * The shared checks for a Manifest content card: `describeManifestContent` takes
 * the faction ids a card owns and asserts what the brief asks of their trees. The scenario is loaded as
 * shipped, so the schema and the loader's checks have run before any test starts.
 */

export const nameLimit = 28;
export const descriptionLimit = 110;
export const priceTolerance = 0.3;

const constants = DEFAULT_PRICE_CONSTANTS;
/** Rule of the correction round: a grant is priced at its full worth (grant ratio 1). */
const price = (effect: PricedEffect): number => suggestedPrice(effect, { constants: { ...constants, grantRatio: 1 } });
const amountOf = (amount: Readonly<Record<string, number>>, resource: string): number => amount[resource] ?? 0;
const worth = (cost: Readonly<Record<string, number>>): number =>
  amountOf(cost, "funds") + amountOf(cost, "manpower") * constants.manpowerFunds;

export function scenarioOf(scenarioId: string): Scenario {
  return shippedRegistry().require(scenarioId as ScenarioId).scenario;
}

/** Whether a faction may take the item. */
export const appliesTo = (item: ManifestItem, factionId: string): boolean =>
  item.factions === undefined || item.factions.includes(factionId as FactionId);

/**
 * The suggested price of an item: the price table's value for each effect, summed. Assumptions for the
 * inputs the table leaves to the scenario (see project/specs/manifest-content/manifest-1805-a.md):
 * a die modifier or a command bonus touches every battle it can (scope 1); a defence bonus touches a quarter
 * of its battles for each territory named, at most all; a replenish discount sits on 6 Funds a turn; a unit
 * discount applies to one purchase in two, a building discount to one in four; a battle-grade change saves
 * the points between the old row and the new, on 110 Funds of army in 20% of the attacks; a building grant
 * is one building (one site), at its build price; a grant is worth its full price (grant ratio 1); a recruit slot is worth 1 Funds a turn, one for each territory the effect names.
 */
export function suggestedItemPrice(scenario: Scenario, item: ManifestItem): number {
  let total = 0;
  for (const effect of item.effects) total += effectPrice(scenario, effect);
  return total;
}

function effectPrice(scenario: Scenario, effect: ManifestEffect): number {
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
    case "grant-building": {
      return price({
        type: "grant-building",
        sites: 1,
        buildingCostFunds: worth(scenario.index.buildings.get(effect.buildingId)?.cost ?? {})
      });
    }
    case "unlocks-recruit":
      throw new Error("unlocks-recruit has no price input in this helper");
    case "cost-modifier": {
      const cost =
        effect.target === "unit"
          ? scenario.index.unitTypes.get(effect.id as UnitTypeId)?.recruit?.cost
          : scenario.index.buildings.get(effect.id as BuildingId)?.cost;
      const base = cost === undefined ? 0 : amountOf(cost, effect.resource);
      return price({
        type: "cost-modifier",
        savingPerUnitFunds: effect.amount ?? (effect.share ?? 0) * base,
        boughtPerTurn: effect.target === "unit" ? 0.5 : 0.25
      });
    }
    case "battle-grade-modifier": {
      const grade = scenario.d20.grades.find((entry) => entry.id === effect.gradeId);
      const row = grade === undefined ? undefined : effect.side === "attacker" ? grade.attacker : grade.defender;
      return price({
        type: "battle-grade-modifier",
        pointsSaved: Math.max(0, (row?.lossPercent ?? 0) - (effect.lossPercent ?? row?.lossPercent ?? 0)),
        armyFundsPerTurn: 110,
        checkedShare: 0.2
      });
    }
    case "trust-change":
      // The computer's rate: half a Fund a point.
      return 0.5 * effect.amount;
    case "later-cost":
      // What it makes the faction pay later takes that much off what the item should cost.
      return -effect.turns * worth(effect.resources);
  }
}

/** The condition list as leaves: an any-of stands for itself. */
const leaves = (conditions: readonly ManifestCondition[]): readonly ManifestCondition[] => conditions;

/** Items a condition list names with item-done, outside any-of. */
const needed = (item: ManifestItem): readonly string[] =>
  leaves(item.requires).flatMap((c) => (c.kind === "item-done" ? [c.itemId] : []));

/** Longest requirement chain through the item, counting itself (an any-of takes its shallowest way in). */
export function chainDepth(items: ReadonlyMap<string, ManifestItem>, item: ManifestItem): number {
  let below = 0;
  for (const cond of item.requires) {
    if (cond.kind === "item-done") below = Math.max(below, chainDepth(items, items.get(cond.itemId) as ManifestItem));
    if (cond.kind === "any-of") {
      const ways = cond.of.map((leaf) =>
        leaf.kind === "item-done" ? chainDepth(items, items.get(leaf.itemId) as ManifestItem) : 0
      );
      below = Math.max(below, Math.min(...ways));
    }
  }
  return below + 1;
}

export interface PlanReport {
  /** Conditions that cannot be judged without playing: left to the engine's own checks. */
  readonly unchecked: readonly string[];
  readonly problems: readonly string[];
}

/**
 * Walks a plan in order and says what would stop it. Checked statically: the item applies to the faction, nothing
 * finished earlier closes it, every item-done it needs came earlier, each place it needs is held at the start, and
 * a place a grant names is held at the start. Not checked: turn conditions (assumed met by the time the plan reaches
 * the item), and an enemy next to the seat (a setback item has no place in a plan).
 */
export function walkPlan(scenario: Scenario, factionId: string, planItems: readonly string[]): PlanReport {
  const manifest = scenario.manifest;
  if (manifest === undefined) throw new Error("no manifest block");
  const byId = new Map(manifest.items.map((item) => [item.id as string, item]));
  const held = new Set(
    scenario.subTerritories.filter((sub) => sub.startHolder === factionId).map((sub) => sub.territoryId as string)
  );
  const cities = new Set(
    scenario.cities.filter((city) => city.initialController === factionId).map((city) => city.id as string)
  );
  const buildings = scenario.subTerritories.filter((sub) => sub.startHolder === factionId);
  const done = new Set<string>();
  const problems: string[] = [];
  const unchecked: string[] = [];
  const holds = (cond: ManifestCondition): boolean | undefined => {
    switch (cond.kind) {
      case "item-done":
        return done.has(cond.itemId);
      case "item-excluded":
        return [...done].some((id) => byId.get(cond.itemId)?.excludedBy.includes(id as never) === true);
      case "holds-territory":
        return held.has(cond.territoryId);
      case "holds-city":
        return cities.has(cond.cityId);
      case "has-building":
        return buildings.some(
          (sub) =>
            sub.buildings.includes(cond.buildingId) &&
            (cond.territoryId === undefined || sub.territoryId === cond.territoryId)
        );
      case "turn-at-least":
      case "turn-at-most":
      case "enemy-next-to-seat":
        return undefined;
      default:
        return undefined;
    }
  };
  for (const id of planItems) {
    const item = byId.get(id);
    if (item === undefined) {
      problems.push(`${id}: unknown item`);
      continue;
    }
    if (!appliesTo(item, factionId)) problems.push(`${id}: not ${factionId}'s`);
    if (item.setback) problems.push(`${id}: a setback item has no place in a plan`);
    const closer = item.excludedBy.find((other) => done.has(other));
    if (closer !== undefined) problems.push(`${id}: closed by ${closer}, finished earlier in the plan`);
    for (const cond of item.requires) {
      if (cond.kind === "any-of") {
        const results = cond.of.map(holds);
        if (!results.some((r) => r === true || r === undefined)) problems.push(`${id}: none of an any-of holds`);
        continue;
      }
      const result = holds(cond);
      if (result === undefined) unchecked.push(`${id}: ${cond.kind}`);
      else if (!result)
        problems.push(`${id}: needs ${cond.kind} ${JSON.stringify(cond)} which is not met at that point`);
    }
    for (const effect of item.effects) {
      if (
        (effect.kind === "grant-units" || effect.kind === "grant-building") &&
        !effect.at.some((place) => held.has(place))
      )
        problems.push(`${id}: ${effect.kind} names no place the faction holds at the start`);
    }
    done.add(id);
  }
  return { problems, unchecked };
}

/** The mutually exclusive pairs among the items: a closes b and b closes a. */
export function exclusionPairs(items: readonly ManifestItem[]): readonly (readonly [string, string])[] {
  const pairs: [string, string][] = [];
  for (const a of items) {
    for (const b of a.excludedBy) {
      const other = items.find((item) => item.id === b);
      if (other !== undefined && other.excludedBy.includes(a.id) && a.id < b) pairs.push([a.id, b]);
    }
  }
  return pairs;
}

/** What an effect is and what it applies to, without its size. */
export function effectSignature(effect: ManifestEffect): string {
  switch (effect.kind) {
    case "roll-modifier":
      return `roll:${effect.role}`;
    case "defence-roll":
      return `defence:${effect.territoryIds.join("+")}`;
    case "command-bonus":
      return `command:${String(effect.roll)}`;
    case "rally":
      return "rally";
    case "replenish-discount":
      return `replenish:${effect.resource}`;
    case "recruit-slots":
      return `slots:${effect.territoryIds.join("+")}`;
    case "grant-units":
      return `units:${effect.unitTypeId}@${effect.at.join("+")}`;
    case "grant-stock":
      return `stock:${Object.keys(effect.amount).sort().join("+")}`;
    case "grant-building":
      return `building:${effect.buildingId}@${effect.at.join("+")}`;
    case "unlocks-recruit":
      return `unlocks:${effect.unitTypeId}`;
    case "cost-modifier":
      return `cost:${effect.target}:${effect.id}:${effect.resource}`;
    case "battle-grade-modifier":
      return `grade:${effect.side}:${effect.gradeId}`;
    case "trust-change":
      return `trust:${effect.factionId}`;
    case "later-cost":
      return "later-cost";
  }
}
export const itemSignature = (item: ManifestItem): string => item.effects.map(effectSignature).sort().join("|");

export interface ContentOptions {
  readonly scenarioId?: string;
  /** Items a side may take, inclusive. */
  readonly itemRange?: readonly [number, number];
  /** The ceiling counts only the items the side's own file holds, not common or rivalry items. */
  readonly ownItemsOnly?: boolean;
}

/** Registers the brief's checks for the given sides. */
export function describeManifestContent(
  label: string,
  factionIds: readonly string[],
  options: ContentOptions = {}
): void {
  const scenario = scenarioOf(options.scenarioId ?? "third-coalition-1805");
  const manifest = scenario.manifest;
  const [least, most] = options.itemRange ?? [20, 28];
  describe(`Manifest content: ${label}`, () => {
    it("loads, with a block the loader accepted", () => {
      expect(manifest).toBeDefined();
      for (const id of factionIds)
        expect(
          scenario.factions.some((faction) => faction.id === id),
          id
        ).toBe(true);
    });

    const items = manifest?.items ?? [];
    const byId = new Map(items.map((item) => [item.id as string, item]));

    for (const factionId of factionIds) {
      describe(factionId, () => {
        const mine = items.filter((item) => appliesTo(item, factionId));

        it(`has ${String(least)} to ${String(most)} items to take`, () => {
          expect(mine.length).toBeGreaterThanOrEqual(least);
          const counted = options.ownItemsOnly
            ? mine.filter((item) => item.factions?.length === 1 && item.factions[0] === factionId)
            : mine;
          expect(counted.length).toBeLessThanOrEqual(most);
        });

        it("has branches of its own and a mix of kinds", () => {
          const own = mine.filter((item) => item.kind !== "common");
          expect(new Set(own.map((item) => item.branch)).size).toBeGreaterThanOrEqual(4);
          const kinds = new Set(mine.map((item) => item.kind));
          for (const kind of ["unique", "common", "repeatable"] as const) expect(kinds.has(kind), kind).toBe(true);
          expect(mine.filter((item) => item.kind === "unique").length).toBeGreaterThan(mine.length / 2);
        });

        it("gives every item sources or a design note", () => {
          for (const item of mine) expect(item.sources.length > 0 || (item.note ?? "").length > 0, item.id).toBe(true);
          for (const item of mine.filter((entry) => entry.sources.length === 0))
            expect(item.note, item.id).toMatch(/^design note:/);
        });

        it("keeps names and descriptions short and plain", () => {
          for (const item of mine) {
            expect(item.name.length, item.id).toBeLessThanOrEqual(nameLimit);
            expect(item.description.length, item.id).toBeLessThanOrEqual(descriptionLimit);
            expect(item.description, item.id).not.toMatch(/\broll\b|\bd20\b|[a-z]+-[a-z]+-[a-z]+/i);
            expect(item.description.endsWith("."), item.id).toBe(true);
          }
        });

        it("chains requirements at most three deep", () => {
          for (const item of mine) expect(chainDepth(byId, item), item.id).toBeLessThanOrEqual(maxChainDepth);
        });

        it("has two exclusion pairs and a setback item", () => {
          expect(exclusionPairs(mine).length).toBeGreaterThanOrEqual(2);
          expect(mine.some((item) => item.setback)).toBe(true);
        });

        it("prices each item within 30% of the table's suggestion", () => {
          for (const item of mine) {
            const suggested = suggestedItemPrice(scenario, item);
            const chosen = worth(item.cost);
            expect(
              Math.abs(chosen - suggested),
              `${item.id}: chosen ${String(chosen)}, suggested ${String(suggested)}`
            ).toBeLessThanOrEqual(priceTolerance * suggested + 1e-9);
          }
        });

        it("never unlocks a unit type", () => {
          for (const item of mine)
            expect(
              item.effects.some((effect) => effect.kind === "unlocks-recruit"),
              item.id
            ).toBe(false);
        });

        it("has a legal computer plan of 12 to 26 items", () => {
          const plans = (manifest?.plans ?? []).filter((plan) => plan.factionId === factionId);
          expect(plans.length).toBeGreaterThanOrEqual(1);
          for (const plan of plans) {
            expect(plan.items.length).toBeGreaterThanOrEqual(12);
            expect(plan.items.length).toBeLessThanOrEqual(26);
            expect(walkPlan(scenario, factionId, plan.items).problems, plan.id).toEqual([]);
          }
        });
      });
    }

    const own = (factionId: string): readonly ManifestItem[] =>
      items.filter((item) => item.factions?.length === 1 && item.factions[0] === factionId);

    it("keeps the sides apart: eight effects of its own each, six shared at most between two, none twice in one side", () => {
      for (const factionId of factionIds) {
        const mine = own(factionId);
        const others = factionIds.filter((id) => id !== factionId).flatMap((id) => own(id));
        const taken = new Set(others.map(itemSignature));
        if (factionIds.length > 1)
          expect(
            mine.filter((item) => !taken.has(itemSignature(item))).length,
            `${factionId} items with an effect of their own`
          ).toBeGreaterThanOrEqual(8);
        const seen = new Set<string>();
        for (const item of mine) {
          const key = `${itemSignature(item)}@${String(worth(item.cost))}`;
          expect(seen.has(key), `${item.id} repeats an effect and price of its own side`).toBe(false);
          seen.add(key);
        }
      }
      for (const a of factionIds) {
        for (const b of factionIds) {
          if (a >= b) continue;
          const keys = new Set(own(b).map((item) => `${itemSignature(item)}@${String(worth(item.cost))}`));
          const shared = own(a).filter((item) => keys.has(`${itemSignature(item)}@${String(worth(item.cost))}`));
          expect(shared.length, `${a} and ${b} share ${shared.map((item) => item.id).join(", ")}`).toBeLessThanOrEqual(
            6
          );
        }
      }
    });

    it("grants nothing repeatable but units, for less than the unit's recruit price", () => {
      for (const item of items.filter(
        (entry) => entry.kind === "repeatable" && entry.factions?.some((id) => factionIds.includes(id))
      )) {
        for (const effect of item.effects) {
          expect(
            effect.kind === "grant-stock" || effect.kind === "grant-building",
            `${item.id} repeats a stock or building grant`
          ).toBe(false);
          if (effect.kind === "grant-units") {
            const unit = scenario.index.unitTypes.get(effect.unitTypeId)?.recruit?.cost ?? {};
            // The break-even rule: no resource above the units' recruit price, and at least one below.
            for (const [resource, amount] of Object.entries(unit))
              expect(amountOf(item.cost, resource), item.id).toBeLessThanOrEqual(effect.count * amount);
            expect(worth(item.cost), item.id).toBeLessThan(effect.count * worth(unit));
          }
        }
      }
    });

    it("gates every setback by turn, and builds in a part that lacks the building", () => {
      for (const item of items.filter(
        (entry) => entry.setback && entry.factions?.some((id) => factionIds.includes(id))
      )) {
        expect(
          item.requires.some((cond) => cond.kind === "turn-at-least" && cond.turn >= 3),
          `${item.id} needs a turn gate of 3 or later`
        ).toBe(true);
        expect(item.turns).toBe(1);
      }
      for (const item of items.filter((entry) => entry.factions?.some((id) => factionIds.includes(id)))) {
        for (const effect of item.effects) {
          if (effect.kind !== "grant-building") continue;
          const capital = scenario.index.territories.get(effect.at[0] as never)?.capitalSubTerritoryId;
          const sub = scenario.subTerritories.find((entry) => entry.id === capital);
          expect(
            sub?.buildings.includes(effect.buildingId),
            `${item.id}: the capital part of ${String(effect.at[0])} already has it`
          ).toBe(false);
        }
      }
    });

    it("keeps contested items out of the side files' own tree (they live in rivalry files)", () => {
      for (const item of items.filter((entry) => entry.kind === "contested"))
        expect(item.id.startsWith("rivalry-"), item.id).toBe(true);
      expect(manifest?.branches.some((branch) => branch.id === "rivalry")).toBe(true);
    });

    it("lets every common item be taken by every side it owns", () => {
      for (const item of items.filter((entry) => entry.kind === "common")) {
        expect(
          needed(item).every((id) => byId.has(id)),
          item.id
        ).toBe(true);
      }
    });
  });
}

/** The building that adds a Manifest slot, with the sub-territory every given side builds it in. */
export function slotBuildingChecks(scenario: Scenario, factionIds: readonly string[]): readonly string[] {
  const building = scenario.buildings.find((entry) => entry.effects.some((effect) => effect.kind === "manifest-slots"));
  if (building === undefined) return ["no building gives Manifest slots"];
  const problems: string[] = [];
  for (const id of factionIds) {
    const faction = scenario.factions.find((entry) => entry.id === id);
    const seat = scenario.territories.find((territory) => territory.id === faction?.seatTerritoryId);
    const capital = scenario.subTerritories.find((sub) => sub.id === seat?.capitalSubTerritoryId);
    if (capital === undefined || !capital.buildable.includes(building.id))
      problems.push(`${id}: ${building.id} cannot be built in its capital`);
  }
  return problems;
}
