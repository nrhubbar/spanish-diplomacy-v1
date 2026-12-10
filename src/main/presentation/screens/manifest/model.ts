import { entryOf, itemsFor } from "../../../engine/manifest/items";
import { itemStatus, type ItemStatus, priceToStart } from "../../../engine/manifest/status";
import { slotCount } from "../../../engine/manifest/slots";
import type {
  BranchId,
  FactionId,
  GameState,
  ItemId,
  ManifestCondition,
  ManifestItem,
  ManifestOrder,
  Resources,
  Scenario
} from "../../../engine/types";

/**
 * What the Manifest screen draws, worked out once from the scenario, the player's view of the
 * state and the orders of this turn: every item of the side with its mark, its place in the
 * branches and the items it needs, closes and opens, and the slots as they will stand once the
 * orders are carried out. The engine's `itemStatus` is the only judge of what an item may do.
 */

/** The ways an item is drawn. Each has its own icon, outline and word, so none is told by colour. */
export type Mark = "active" | "closed" | "done" | "locked" | "open" | "paused" | "planned" | "taken";

export interface ItemNode {
  readonly branchId: BranchId;
  readonly closes: readonly ItemId[];
  /** Links in the longest chain of items it needs; 0 when it needs none. */
  readonly depth: number;
  readonly id: ItemId;
  readonly item: ManifestItem;
  readonly mark: Mark;
  readonly opens: readonly ItemId[];
  /** Turns of work done. */
  readonly progress: number;
  /** The turn at whose end it is ready, started this turn (or carried on). */
  readonly readyTurn: number;
  readonly requires: readonly ItemId[];
  /** The slot it is in, or planned for. */
  readonly slot?: number;
  readonly status: ItemStatus;
  readonly takenBy?: FactionId;
}

export interface SlotView {
  readonly itemId?: ItemId;
  /** The slot's index, from 0. */
  readonly slot: number;
  /** The item is there by this turn's order, not yet. */
  readonly planned: boolean;
}

export interface Lane {
  readonly id: BranchId;
  readonly items: readonly ItemId[];
  readonly name: string;
}

export interface ManifestModel {
  readonly byId: ReadonlyMap<ItemId, ItemNode>;
  readonly lanes: readonly Lane[];
  readonly nodes: readonly ItemNode[];
  /** The building that gives a second slot, while the side has not got it. */
  readonly slotBuilding?: string;
  readonly slots: readonly SlotView[];
  readonly turn: number;
}

/** The items a condition names as done, through any-of too. */
function doneLeaves(condition: ManifestCondition): readonly ItemId[] {
  if (condition.kind === "item-done") return [condition.itemId];
  return condition.kind === "any-of"
    ? condition.of.flatMap((leaf) => (leaf.kind === "item-done" ? [leaf.itemId] : []))
    : [];
}

/** Links in the longest chain below each item; a loop is cut where it closes. */
function depths(
  items: readonly ManifestItem[],
  needs: ReadonlyMap<ItemId, readonly ItemId[]>
): ReadonlyMap<ItemId, number> {
  const known = new Map<ItemId, number>();
  const walk = (id: ItemId, seen: ReadonlySet<ItemId>): number => {
    const cached = known.get(id);
    if (cached !== undefined) return cached;
    const below = (needs.get(id) ?? []).filter((need) => !seen.has(need));
    const depth = below.length === 0 ? 0 : 1 + Math.max(...below.map((need) => walk(need, new Set([...seen, id]))));
    known.set(id, depth);
    return depth;
  };
  items.forEach((item) => walk(item.id, new Set()));
  return known;
}

/** The mark an item is drawn with, from what the engine says and what this turn's orders change. */
function markOf(status: ItemStatus, ordered: boolean, displaced: boolean): Mark {
  if (status.state === "done") return "done";
  if (ordered) return "planned";
  if (displaced) return "paused";
  switch (status.state) {
    case "active":
      return "active";
    case "paused":
      return "paused";
    case "open":
      return "open";
    case "closed":
      return "closed";
    case "taken":
      return "taken";
    case "locked":
    case "ruled-out":
    case "foreign":
      return "locked";
  }
}

/** The model for a side, or undefined when the scenario has no Manifest block. `ordered` are the Manifest orders of this turn's plan. */
export function manifestModel(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  ordered: readonly ManifestOrder[]
): ManifestModel | undefined {
  const rules = scenario.manifest;
  if (rules === undefined) return undefined;
  const items = itemsFor(scenario, factionId);
  const own = new Set(items.map((item) => item.id));
  const entry = entryOf(state, factionId);
  const count = slotCount(scenario, state, factionId);
  const byOrder = new Map(ordered.map((order) => [order.slot, order.itemId]));
  const needs = new Map(
    items.map((item) => [item.id, [...new Set(item.requires.flatMap(doneLeaves))].filter((id) => own.has(id))])
  );
  const depth = depths(items, needs);
  const displaced = new Set<ItemId>();
  for (const [slot, itemId] of byOrder) {
    const held = entry.slots[slot];
    if (held !== null && held !== undefined && held !== itemId) displaced.add(held);
  }
  const orderedItems = new Set(byOrder.values());
  const nodes = items.map((item): ItemNode => {
    const status = itemStatus(scenario, state, factionId, item);
    const mark = markOf(status, orderedItems.has(item.id) && status.state !== "active", displaced.has(item.id));
    const slot =
      mark === "planned"
        ? [...byOrder].find(([, id]) => id === item.id)?.[0]
        : status.state === "active"
          ? status.slot
          : undefined;
    const progress = mark === "done" ? item.turns : (entry.progress[item.id] ?? 0);
    return {
      branchId: item.branch,
      closes: items.filter((other) => other.excludedBy.includes(item.id)).map((other) => other.id),
      depth: depth.get(item.id) ?? 0,
      id: item.id,
      item,
      mark,
      opens: items.filter((other) => needs.get(other.id)?.includes(item.id) === true).map((other) => other.id),
      progress,
      readyTurn: state.turnNumber - 1 + item.turns - progress,
      requires: needs.get(item.id) ?? [],
      ...(slot === undefined ? {} : { slot }),
      status,
      ...(status.state === "taken" ? { takenBy: status.by } : {})
    };
  });
  const lanes = rules.branches
    .map((branch): Lane => ({
      id: branch.id,
      items: nodes.filter((node) => node.branchId === branch.id).map((node) => node.id),
      name: branch.name
    }))
    .filter((lane) => lane.items.length > 0);
  const slots = Array.from({ length: count }, (_, slot): SlotView => {
    const planned = byOrder.get(slot);
    const held = planned ?? entry.slots[slot] ?? undefined;
    return {
      ...(held === undefined ? {} : { itemId: held }),
      planned: planned !== undefined && planned !== entry.slots[slot],
      slot
    };
  });
  const office =
    count < rules.slots.max
      ? scenario.buildings.find((building) => building.effects.some((effect) => effect.kind === "manifest-slots"))
      : undefined;
  return {
    byId: new Map(nodes.map((node) => [node.id, node])),
    lanes,
    nodes,
    ...(office === undefined ? {} : { slotBuilding: office.name }),
    slots,
    turn: state.turnNumber
  };
}

/** What starting the item costs now: nothing for a paused item, whose price was paid. */
export function priceNow(state: GameState, factionId: FactionId, node: ItemNode): Resources {
  return priceToStart(state, factionId, node.item);
}
