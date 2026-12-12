import { maxChainDepth } from "../../engine/types/manifest";
import { bandsCoverD20, idSet, type Issues } from "./issues";
import type { ScenarioDocument } from "../schema/scenarioSchema";

type Document = ScenarioDocument;
type Manifest = NonNullable<Document["manifest"]>;
type Item = Manifest["items"][number];

/** An item's conditions as the parser leaves them: `{kind, ...data}`. */
interface Cond {
  readonly kind: string;
  readonly itemId?: string;
  readonly of?: readonly Cond[];
  readonly [key: string]: unknown;
}

const asConds = (list: readonly unknown[]): readonly Cond[] => list as readonly Cond[];

/** Items a condition list names with `item-done`, with whether each is optional (inside an `any-of`). */
function doneRefs(list: readonly Cond[]): readonly { readonly itemId: string; readonly optional: boolean }[] {
  return list.flatMap((cond): { readonly itemId: string; readonly optional: boolean }[] => {
    if (cond.kind === "item-done" && cond.itemId !== undefined) return [{ itemId: cond.itemId, optional: false }];
    if (cond.kind === "any-of")
      return (cond.of ?? []).flatMap((leaf): { readonly itemId: string; readonly optional: boolean }[] =>
        leaf.kind === "item-done" && leaf.itemId !== undefined ? [{ itemId: leaf.itemId, optional: true }] : []
      );
    return [];
  });
}

/** Whether a faction can apply the item. */
const applies = (item: Item, factionId: string): boolean =>
  item.factions === undefined || item.factions.includes(factionId);

/** Manifesting loader checks: every reference resolves, no cycles, every item reachable, no chain too deep. */
export function checkManifest(document: Document, issues: Issues): void {
  const manifest = document.manifest;
  const slotBuildings = document.buildings.filter((building) =>
    building.effects.some((effect) => (effect as { kind: string }).kind === "manifest-slots")
  );
  if (manifest === undefined) {
    for (const building of slotBuildings)
      issues.add(`buildings: "${building.id}" gives Manifest slots but the scenario has no manifest block (M1)`);
    return;
  }
  const items = manifest.items as readonly Item[];
  issues.unique("manifest.branches", manifest.branches);
  issues.unique("manifest.items", items);
  if (manifest.slots.base > manifest.slots.max) issues.add("manifest.slots: base cannot exceed max (M1)");
  issues.cited("manifest", manifest, idSet(document.sources));
  const known = conditionKnown(document);
  issues.unique("manifest.plans", manifest.plans);
  manifest.plans.forEach((plan, index) => {
    const path = `manifest.plans[${String(index)}]`;
    issues.ref(`${path}.factionId`, plan.factionId, known.factions, "faction");
    for (const itemId of plan.items) {
      issues.ref(`${path}.items`, itemId, known.items, "item");
      const item = items.find((candidate) => candidate.id === itemId);
      if (item !== undefined && !applies(item, plan.factionId))
        issues.add(`${path}.items: "${itemId}" is not "${plan.factionId}"'s to manifest (M11)`);
    }
    if (new Set(plan.items).size !== plan.items.length) issues.add(`${path}.items: an item is listed twice (M11)`);
  });
  items.forEach((item, index) => {
    checkItem(document, item, `manifest.items[${String(index)}]`, issues, known);
  });
  const byId = new Map(items.map((item) => [item.id, item]));
  checkGraph(document, items, byId, issues);
  checkSeats(document, items, issues);
  checkWindows(items, issues);
  checkUnlocksAndBuildings(document, items, issues);
  if (document.manifestRules?.breakEvenCheck !== false) checkBreakEven(document, items, issues);
  checkPlans(manifest.plans, byId, issues);
}

interface Known {
  readonly branches: ReadonlySet<string>;
  /** The clause types the scenario's diplomacy allows; undefined without a diplomacy block. */
  readonly clauses: ReadonlySet<string> | undefined;
  readonly buildings: ReadonlySet<string>;
  readonly cities: ReadonlySet<string>;
  readonly factions: ReadonlySet<string>;
  readonly grades: ReadonlySet<string>;
  readonly items: ReadonlySet<string>;
  readonly resources: ReadonlySet<string>;
  readonly sources: ReadonlySet<string>;
  readonly territories: ReadonlySet<string>;
  readonly unitTypes: ReadonlySet<string>;
}

function checkItem(document: Document, item: Item, path: string, issues: Issues, known: Known): void {
  issues.ref(`${path}.branch`, item.branch, known.branches, "branch");
  item.factions?.forEach((factionId) => {
    issues.ref(`${path}.factions`, factionId, known.factions, "faction");
  });
  issues.cited(path, item, known.sources);
  for (const resourceId of Object.keys(item.cost)) issues.ref(`${path}.cost`, resourceId, known.resources, "resource");
  const count = item.factions?.length ?? 0;
  if (item.kind === "unique" && count !== 1)
    issues.add(`${path}: unique item "${item.id}" belongs to exactly one faction (M3)`);
  if (item.kind === "contested" && count < 2)
    issues.add(`${path}: contested item "${item.id}" needs two or more factions (M3)`);
  if (item.kind === "repeatable" && count < 1)
    issues.add(`${path}: repeatable item "${item.id}" needs its factions (M3)`);
  if (item.tradeable && item.kind !== "common") issues.add(`${path}: only a common item may be tradeable (M3)`);
  // A treaty hands over the knowledge only: stock, units and buildings are given where they are earned, so a tradeable item has none.
  if (
    item.tradeable &&
    item.effects.some((effect) =>
      ["grant-stock", "grant-units", "grant-building", "trust-change", "later-cost"].includes(effect.kind)
    )
  )
    issues.add(`${path}: a tradeable item cannot grant stock, units or buildings, change trust or cost later (M3)`);
  if (item.setback && item.turns !== 1) issues.add(`${path}: setback item "${item.id}" takes 1 turn (M4)`);
  if (item.kind === "contested" && item.bypass.length > 0)
    issues.add(`${path}: a contested item cannot be bypassed (M3)`);
  if (item.kind === "repeatable" && item.excludedBy.length > 0)
    issues.add(`${path}: a repeatable item cannot be excluded (M3)`);
  for (const excluder of item.excludedBy) {
    issues.ref(`${path}.excludedBy`, excluder, known.items, "item");
    if (excluder === item.id) issues.add(`${path}.excludedBy: "${item.id}" excludes itself (M5)`);
  }
  const conditions = [...asConds(item.requires), ...asConds(item.bypass)];
  for (const cond of conditions.flatMap((entry) => (entry.kind === "any-of" ? (entry.of ?? []) : [entry])))
    checkCondition(cond, `${path}.requires`, issues, known);
  item.effects.forEach((effect, index) => {
    checkEffect(document, item, effect, `${path}.effects[${String(index)}]`, issues, known);
  });
  const aid = (item as { aid?: { table: readonly { upTo: number }[] } }).aid;
  if (aid !== undefined) {
    if (!bandsCoverD20(aid.table)) issues.add(`${path}.aid: bands must rise and end at 20 (M6)`);
    if (!item.effects.some((effect) => effect.kind === "grant-units"))
      issues.add(`${path}.aid: an aid roll needs a grant-units effect (M6)`);
  }
}

/** Every id a condition may name, from the whole document (an absent manifest names no items). */
export function conditionKnown(document: Document): Known {
  return {
    branches: idSet(document.manifest?.branches ?? []),
    buildings: idSet(document.buildings),
    cities: idSet(document.cities),
    clauses: document.diplomacy === undefined ? undefined : new Set(document.diplomacy.clauses),
    factions: idSet(document.factions),
    grades: idSet(document.d20.grades),
    items: idSet(document.manifest?.items ?? []),
    resources: idSet(document.resources),
    sources: idSet(document.sources),
    territories: idSet(document.territories),
    unitTypes: idSet(document.unitTypes)
  };
}

/** One leaf (never an any-of): every id it names resolves, and a diplomacy leaf has a diplomacy that allows it. */
export function checkCondition(cond: Cond, path: string, issues: Issues, known: Known): void {
  const text = (key: string): string => String(cond[key]);
  const places = (): void => {
    for (const id of (cond["of"] as readonly string[] | undefined) ?? [])
      issues.ref(path, id, known.territories, "territory");
  };
  switch (cond.kind) {
    case "item-done":
    case "item-excluded":
      issues.ref(path, text("itemId"), known.items, "item");
      break;
    case "unlocked":
      issues.ref(path, text("unitTypeId"), known.unitTypes, "unit type");
      break;
    case "holds-territory":
      issues.ref(path, text("territoryId"), known.territories, "territory");
      break;
    case "holds-city":
      issues.ref(path, text("cityId"), known.cities, "city");
      break;
    case "holds-airfield":
      if (cond["territoryId"] !== undefined) issues.ref(path, text("territoryId"), known.territories, "territory");
      break;
    case "has-building":
      issues.ref(path, text("buildingId"), known.buildings, "building");
      if (cond["territoryId"] !== undefined) issues.ref(path, text("territoryId"), known.territories, "territory");
      break;
    case "enemy-next-to-seat":
      // Judged per faction the item applies to, in `checkSeats`.
      break;
    case "holds-count":
      places();
      break;
    case "side-holds-at-most":
      places();
      issues.ref(path, text("faction"), known.factions, "faction");
      break;
    case "side-alive":
      if (cond["faction"] !== undefined) issues.ref(path, text("faction"), known.factions, "faction");
      break;
    case "side-gone":
      issues.ref(path, text("faction"), known.factions, "faction");
      break;
    case "treaty-in-force":
    case "trust-at-least":
      issues.ref(path, text("with"), known.factions, "faction");
      if (known.clauses === undefined) issues.add(`${path}: "${cond.kind}" needs a diplomacy block (G2)`);
      else if (cond.kind === "treaty-in-force" && !known.clauses.has(text("clause")))
        issues.add(`${path}: clause "${text("clause")}" is not one the scenario's diplomacy allows (G2)`);
      break;
    default:
      break;
  }
}

interface Effect {
  readonly kind: string;
  readonly [key: string]: unknown;
}

function checkEffect(document: Document, item: Item, effect: Effect, path: string, issues: Issues, known: Known): void {
  const list = (key: string): readonly string[] => (effect[key] as readonly string[] | undefined) ?? [];
  for (const territoryId of list("territoryIds")) issues.ref(path, territoryId, known.territories, "territory");
  // A building may be granted at a territory, a district or a city; units only at territories.
  if (effect.kind !== "grant-building")
    for (const territoryId of list("at")) issues.ref(path, territoryId, known.territories, "territory");
  switch (effect.kind) {
    case "replenish-discount":
      issues.ref(path, String(effect["resource"]), known.resources, "resource");
      break;
    case "grant-stock":
      for (const resourceId of Object.keys(effect["amount"] as object))
        issues.ref(path, resourceId, known.resources, "resource");
      break;
    case "grant-units": {
      issues.ref(path, String(effect["unitTypeId"]), known.unitTypes, "unit type");
      const type = document.unitTypes.find((candidate) => candidate.id === effect["unitTypeId"]);
      if (type !== undefined && type.recruit === undefined)
        issues.add(`${path}: "${type.id}" cannot be recruited, so it cannot be granted (M7)`);
      break;
    }
    case "unlocks-recruit": {
      const type = document.unitTypes.find((candidate) => candidate.id === effect["unitTypeId"]);
      if (type === undefined) issues.ref(path, String(effect["unitTypeId"]), known.unitTypes, "unit type");
      else if (type.recruit === undefined)
        issues.add(`${path}: "${type.id}" cannot be recruited, so nothing is unlocked (M7)`);
      break;
    }
    case "grant-building": {
      issues.ref(path, String(effect["buildingId"]), known.buildings, "building");
      const building = document.buildings.find((candidate) => candidate.id === effect["buildingId"]);
      const parts = list("at").flatMap((place) => {
        if (known.territories.has(place)) {
          const subs = document.subTerritories.filter((sub) => sub.territoryId === place);
          if (subs.length === 0)
            issues.add(`${path}: "${place}" has no sub-territories, so a building cannot be granted there (M7)`);
          return subs;
        }
        const district = document.subTerritories.find((sub) => sub.id === place);
        if (district !== undefined) return [district];
        const city = document.cities.find((candidate) => candidate.id === place);
        if (city === undefined) {
          issues.add(`${path}: unknown place "${place}": name a territory, a district or a city (L3)`);
          return [];
        }
        return document.subTerritories.filter((sub) => sub.id === city.subTerritoryId);
      });
      const capitals = new Set(document.territories.map((territory) => territory.capitalSubTerritoryId));
      const sitable = parts.some(
        (sub) =>
          sub.buildable.includes(String(effect["buildingId"])) &&
          (building?.capitalOnly !== true || capitals.has(sub.id)) &&
          (building?.cityOnly !== true || document.cities.some((city) => city.subTerritoryId === sub.id))
      );
      if (building !== undefined && parts.length > 0 && !sitable)
        issues.add(`${path}: "${building.id}" may not stand in any of those places (M7)`);
      break;
    }
    case "cost-modifier": {
      issues.ref(path, String(effect["resource"]), known.resources, "resource");
      issues.ref(
        path,
        String(effect["id"]),
        effect["target"] === "unit" ? known.unitTypes : known.buildings,
        effect["target"] === "unit" ? "unit type" : "building"
      );
      if ((effect["amount"] === undefined) === (effect["share"] === undefined))
        issues.add(`${path}: give a cost-modifier either an amount or a share (M7)`);
      break;
    }
    case "trust-change": {
      issues.ref(path, String(effect["factionId"]), known.factions, "faction");
      // Without a diplomacy block there is no ledger, so the effect does nothing (a scenario may drop its diplomacy).
      if (item.factions?.includes(String(effect["factionId"])) === true)
        issues.add(`${path}: "${item.id}" changes a faction's trust in itself (M16)`);
      break;
    }
    case "later-cost":
      for (const resourceId of Object.keys(effect["resources"] as object))
        issues.ref(path, resourceId, known.resources, "resource");
      break;
    case "battle-grade-modifier":
      issues.ref(path, String(effect["gradeId"]), known.grades, "grade");
      if (effect["lossPercent"] === undefined && effect["demoralized"] === undefined)
        issues.add(`${path}: "${item.id}" changes nothing; give a lossPercent or demoralized (M7)`);
      break;
    default:
      break;
  }
}

/** Cycles, chain depth, reachability and exclusions that cut an item off from its own parents. */
function checkGraph(document: Document, items: readonly Item[], byId: ReadonlyMap<string, Item>, issues: Issues): void {
  const parents = (item: Item): readonly string[] =>
    doneRefs(asConds(item.requires))
      .map((ref) => ref.itemId)
      .filter((id) => byId.has(id));
  // Cycles: depth-first, naming the item the loop returns to.
  const state = new Map<string, "open" | "done">();
  const cyclic = new Set<string>();
  const visit = (item: Item): void => {
    state.set(item.id, "open");
    for (const parentId of parents(item)) {
      const parent = byId.get(parentId);
      if (parent === undefined) continue;
      const seen = state.get(parentId);
      if (seen === "open") cyclic.add(parentId);
      else if (seen === undefined) visit(parent);
    }
    state.set(item.id, "done");
  };
  for (const item of items) if (!state.has(item.id)) visit(item);
  for (const id of cyclic) issues.add(`manifest.items: "${id}" is part of a requirement cycle (M8)`);
  if (cyclic.size > 0) return;

  // Depth: an item in a chain counts itself; an any-of takes its shallowest way in.
  const depths = new Map<string, number>();
  const depthOf = (item: Item): number => {
    const known = depths.get(item.id);
    if (known !== undefined) return known;
    let below = 0;
    for (const cond of asConds(item.requires)) {
      if (cond.kind === "item-done" && cond.itemId !== undefined) below = Math.max(below, depthOfId(cond.itemId));
      if (cond.kind === "any-of") {
        const leaves = cond.of ?? [];
        const ways = leaves.map((leaf) =>
          leaf.kind === "item-done" && leaf.itemId !== undefined ? depthOfId(leaf.itemId) : 0
        );
        below = Math.max(below, Math.min(...ways));
      }
    }
    depths.set(item.id, below + 1);
    return below + 1;
  };
  const depthOfId = (id: string): number => {
    const item = byId.get(id);
    return item === undefined ? 0 : depthOf(item);
  };
  for (const item of items) {
    if (depthOf(item) > maxChainDepth)
      issues.add(
        `manifest.items: "${item.id}" sits ${String(depthOf(item))} items deep; chains are at most ${String(maxChainDepth)} (M9)`
      );
  }

  // Exclusions: an item may not exclude one of the items it needs, or that its needs exclude.
  const needs = (item: Item, seen = new Set<string>()): ReadonlySet<string> => {
    for (const cond of asConds(item.requires)) {
      if (cond.kind !== "item-done" || cond.itemId === undefined || seen.has(cond.itemId)) continue;
      seen.add(cond.itemId);
      const parent = byId.get(cond.itemId);
      if (parent !== undefined) needs(parent, seen);
    }
    return seen;
  };
  for (const item of items) {
    const chain = new Set([item.id, ...needs(item)]);
    for (const id of chain) {
      const member = byId.get(id);
      const clash = member?.excludedBy.find((excluder) => chain.has(excluder));
      if (member !== undefined && clash !== undefined)
        issues.add(
          `manifest.items: "${item.id}" can never be started: "${id}" is closed by "${clash}", which it also needs (M10)`
        );
    }
  }

  // Reachability: for every faction an item applies to, some order of finishing items reaches it.
  for (const faction of document.factions) {
    const reached = new Set<string>();
    let grew = true;
    while (grew) {
      grew = false;
      for (const item of items) {
        if (reached.has(item.id) || !applies(item, faction.id)) continue;
        const open = asConds(item.requires).every((cond) => {
          if (cond.kind === "item-done") return cond.itemId !== undefined && reached.has(cond.itemId);
          if (cond.kind === "any-of")
            return (cond.of ?? []).some(
              (leaf) => leaf.kind !== "item-done" || (leaf.itemId !== undefined && reached.has(leaf.itemId))
            );
          return true;
        });
        if (open) {
          reached.add(item.id);
          grew = true;
        }
      }
    }
    for (const item of items) {
      if (applies(item, faction.id) && !reached.has(item.id))
        issues.add(`manifest.items: "${item.id}" can never be reached by "${faction.id}" (M10)`);
    }
  }
}

/** A setback item, or an enemy-next-to-seat condition, needs a seat for every faction the item applies to. */
function checkSeats(document: Document, items: readonly Item[], issues: Issues): void {
  for (const item of items) {
    const conditions = [...asConds(item.requires), ...asConds(item.bypass)].flatMap((cond) =>
      cond.kind === "any-of" ? (cond.of ?? []) : [cond]
    );
    if (!item.setback && !conditions.some((cond) => cond.kind === "enemy-next-to-seat")) continue;
    for (const faction of document.factions) {
      if (applies(item, faction.id) && faction.seatTerritoryId === undefined)
        issues.add(`manifest.items: "${item.id}" needs "${faction.id}" to name a seatTerritoryId (M4)`);
    }
  }
}

/** A turn window that closes before it opens. */
function checkWindows(items: readonly Item[], issues: Issues): void {
  for (const item of items) {
    const turns = (kind: string): number[] =>
      asConds(item.requires).flatMap((cond) => (cond.kind === kind ? [Number(cond["turn"])] : []));
    const least = Math.max(0, ...turns("turn-at-least"));
    const most = Math.min(Number.POSITIVE_INFINITY, ...turns("turn-at-most"));
    if (least > most)
      issues.add(
        `manifest.items: "${item.id}" needs turn ${String(least)} or later and turn ${String(most)} or earlier (M12)`
      );
  }
}

/** An `unlocked` requirement some item of the faction can satisfy, and a `has-building` for a building somebody can hold. */
function checkUnlocksAndBuildings(document: Document, items: readonly Item[], issues: Issues): void {
  const unlocks = (item: Item): readonly string[] =>
    item.effects.flatMap((effect) => (effect.kind === "unlocks-recruit" ? [effect.unitTypeId] : []));
  const standing = new Set<string>([
    ...document.subTerritories.flatMap((sub) => sub.buildings),
    ...document.subTerritories.flatMap((sub) => sub.buildable),
    ...items.flatMap((item) =>
      item.effects.flatMap((effect) => (effect.kind === "grant-building" ? [effect.buildingId] : []))
    )
  ]);
  for (const item of items) {
    const leaves = [...asConds(item.requires), ...asConds(item.bypass)].flatMap((cond) =>
      cond.kind === "any-of" ? (cond.of ?? []) : [cond]
    );
    for (const leaf of leaves) {
      if (leaf.kind === "unlocked") {
        for (const faction of document.factions.filter((candidate) => applies(item, candidate.id))) {
          if (!items.some((other) => applies(other, faction.id) && unlocks(other).includes(String(leaf["unitTypeId"]))))
            issues.add(
              `manifest.items: "${item.id}" needs "${String(leaf["unitTypeId"])}" unlocked, and no item of "${faction.id}" does that (M13)`
            );
        }
      }
      if (leaf.kind === "has-building" && !standing.has(String(leaf["buildingId"])))
        issues.add(
          `manifest.items: "${item.id}" needs "${String(leaf["buildingId"])}", which nobody can hold or build (M13)`
        );
    }
  }
}

/**
 * An item that grants units must not simply sell them at the recruit price. It passes with any one of:
 * - its price: no resource costs more than the units' recruit price, and at least one costs less
 *   (checked for each resource; a unit type with no recruit price has nothing to compare with, so the item is left alone);
 * - a bonus: an effect besides grant-units (a discount, stock, a building, ...), or a trust gain (needs a diplomacy block);
 * - a trade-off: a later-cost, an `excludedBy` (it shuts another card), or trust lost (needs a diplomacy block, and the
 *   named side is not a declared rival of the item's owner, for whom it costs nothing).
 */
function checkBreakEven(document: Document, items: readonly Item[], issues: Issues): void {
  const rivals = document.diplomacy?.trust.rivals ?? [];
  const rivalOf = (a: string, b: string): boolean =>
    rivals.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
  for (const item of items) {
    const grants = item.effects.flatMap((effect) => (effect.kind === "grant-units" ? [effect] : []));
    if (grants.length === 0) continue;
    const price: Record<string, number> = {};
    let known = true;
    for (const grant of grants) {
      const cost = document.unitTypes.find((candidate) => candidate.id === grant.unitTypeId)?.recruit?.cost;
      if (cost === undefined) known = false;
      else for (const [id, amount] of Object.entries(cost)) price[id] = (price[id] ?? 0) + grant.count * amount;
    }
    if (!known) continue;
    const owners = (item.factions ?? document.factions.map((faction) => faction.id)) as readonly string[];
    const cheaper =
      Object.entries(item.cost).every(([id, amount]) => amount <= (price[id] ?? 0)) &&
      Object.entries(price).some(([id, amount]) => (item.cost[id] ?? 0) < amount);
    const hasDiplomacy = document.diplomacy !== undefined;
    const bonus = item.effects.some(
      (effect) =>
        (effect.kind !== "grant-units" && effect.kind !== "trust-change" && effect.kind !== "later-cost") ||
        (effect.kind === "trust-change" && effect.amount > 0 && hasDiplomacy)
    );
    const tradeOff =
      item.excludedBy.length > 0 ||
      item.effects.some(
        (effect) =>
          effect.kind === "later-cost" ||
          (effect.kind === "trust-change" &&
            effect.amount < 0 &&
            hasDiplomacy &&
            !owners.some((owner) => rivalOf(owner, effect.factionId)))
      );
    if (!cheaper && !bonus && !tradeOff)
      issues.add(
        `manifest.items: "${item.id}" grants units for what they cost to recruit (${Object.entries(price)
          .map(([id, amount]) => `${String(amount)} ${id}`)
          .join(
            ", "
          )}); make one resource cheaper and none dearer, add a bonus effect (a discount, stock, a building, trust gained) or a trade-off (trust lost with a side that is not a rival, a later cost, or excluding another item) (M15)`
      );
  }
}

/** A plan that lists both of a pair of items that rule each other out cannot be followed. */
function checkPlans(plans: Manifest["plans"], byId: ReadonlyMap<string, Item>, issues: Issues): void {
  for (const plan of plans) {
    for (const id of plan.items) {
      const clash = byId.get(id)?.excludedBy.find((excluder) => plan.items.includes(excluder));
      if (clash !== undefined)
        issues.add(`manifest.plans: "${plan.id}" lists both "${id}" and "${clash}", which rule each other out (M14)`);
    }
  }
}
