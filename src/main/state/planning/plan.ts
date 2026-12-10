import {
  type AirMissionKind,
  type AirMissionOrder,
  type Breach,
  isUnitOrder,
  type MoveOrder,
  type Order,
  type SackOrder,
  type SubTerritoryId,
  type TerritoryId,
  type UnitId,
  type UnitOrder,
  type WithdrawOrder
} from "../../engine/types";
import { type ActionKind, isMissionAction, type TargetRef } from "../../engine/actions";
import type { Feedback, PlanKeyShape } from "../../presentation/orders/feedback";

/**
 * What the player has ordered this turn (the plan) apart from what
 * the player is looking at (the cursor). The plan is the engine's orders, keyed, in the order
 * given; save-orders and End Turn send exactly `planOrders(plan)`, and a reload rebuilds it with
 * `planFromOrders`. The cursor is never saved.
 */

/** The action kinds and target references, from the engine's actions module. */
export type { ActionKind, TargetRef } from "../../engine/actions";

/** A stable key: one order per unit, numbered slots for recruits and builds. */
export type PlanKey = PlanKeyShape;
export interface PlanEntry {
  readonly key: PlanKey;
  readonly order: Order;
}
/** What the player has ordered this turn: the engine's orders, keyed, in the order given. */
export interface Plan {
  readonly entries: readonly PlanEntry[];
}

export const emptyPlan: Plan = { entries: [] };

/** What save-orders and End Turn send. */
export function planOrders(plan: Plan): readonly Order[] {
  return plan.entries.map((entry) => entry.order);
}

/** Replaces the entries with the same keys where they stand, and appends the new ones in turn. The same plan when nothing is given. */
export function setEntries(plan: Plan, entries: readonly PlanEntry[]): Plan {
  if (entries.length === 0) return plan;
  const incoming = new Map(entries.map((entry) => [entry.key, entry]));
  const known = new Set(plan.entries.map((entry) => entry.key));
  return {
    entries: [
      ...plan.entries.map((entry) => incoming.get(entry.key) ?? entry),
      ...[...incoming.values()].filter((entry) => !known.has(entry.key))
    ]
  };
}

/** The plan without these keys. The same plan when none of them is in it. */
export function removeKeys(plan: Plan, keys: readonly PlanKey[]): Plan {
  const dropped = new Set(keys);
  const entries = plan.entries.filter((entry) => !dropped.has(entry.key));
  return entries.length === plan.entries.length ? plan : { entries };
}

/** The key a unit's order has: a unit takes one order a turn. */
export function unitKey(unitId: UnitId): PlanKey {
  return `unit:${unitId}`;
}

/** The lowest slot of `prefix` no entry of the plan uses. */
function freeSlot(plan: Plan, prefix: string): number {
  const used = new Set(plan.entries.map((entry) => entry.key));
  let slot = 0;
  while (used.has(`${prefix}:${String(slot)}` as PlanKey)) slot += 1;
  return slot;
}

/**
 * The key an order takes in the plan: a unit's order by its unit, so it replaces the unit's
 * other order; a Recruit or Build order the next free slot at its place. Adding several, take
 * each key from the plan the one before was added to (`withOrders`).
 */
export function keyOf(order: Order, plan: Plan): PlanKey {
  if (isUnitOrder(order)) return unitKey(order.unitId);
  if (order.kind === "recruit") return `recruit:${order.territoryId}:${freeSlot(plan, `recruit:${order.territoryId}`)}`;
  if (order.kind === "manifest") return `manifest:${String(order.slot)}` as PlanKey;
  return `build:${order.subTerritoryId}:${freeSlot(plan, `build:${order.subTerritoryId}`)}`;
}

/** The plan with these orders given in turn, each keyed against the plan the one before made. */
export function withOrders(plan: Plan, orders: readonly Order[]): Plan {
  return orders.reduce((current, order) => setEntries(current, [{ key: keyOf(order, current), order }]), plan);
}

/** The plan these saved orders came from (a reload from the host). */
export function planFromOrders(orders: readonly Order[]): Plan {
  return withOrders(emptyPlan, orders);
}

type OrderOfKind<K extends Order["kind"]> = Extract<Order, { readonly kind: K }>;

/** The plan's orders of these kinds, in the order given. */
export function ordersOfKind<K extends Order["kind"]>(plan: Plan, ...kinds: readonly K[]): readonly OrderOfKind<K>[] {
  return plan.entries.flatMap((entry) =>
    kinds.includes(entry.order.kind as K) ? [entry.order as OrderOfKind<K>] : []
  );
}

/** The plan's entries of these kinds, in the order given. */
export function entriesOfKind<K extends Order["kind"]>(
  plan: Plan,
  ...kinds: readonly K[]
): readonly (PlanEntry & { readonly order: OrderOfKind<K> })[] {
  return plan.entries.filter((entry): entry is PlanEntry & { readonly order: OrderOfKind<K> } =>
    kinds.includes(entry.order.kind as K)
  );
}

/** The plan's moves and withdrawals. */
export function movesOf(plan: Plan): readonly (MoveOrder | WithdrawOrder)[] {
  return ordersOfKind(plan, "move", "withdraw");
}

/** The plan's air missions and Sack orders. */
export function airOrdersOf(plan: Plan): readonly (AirMissionOrder | SackOrder)[] {
  return ordersOfKind(plan, "air-mission", "sack");
}

/** The order a unit has in the plan, if any. */
export function unitOrderOf(plan: Plan, unitId: UnitId): UnitOrder | undefined {
  const key = unitKey(unitId);
  return plan.entries.find((entry) => entry.key === key)?.order as UnitOrder | undefined;
}

/** The units with an order of these kinds in the plan. */
export function unitsOrdered(plan: Plan, ...kinds: readonly UnitOrder["kind"][]): ReadonlySet<UnitId> {
  return new Set(
    plan.entries.flatMap(({ order }) => (isUnitOrder(order) && kinds.includes(order.kind) ? [order.unitId] : []))
  );
}

/** What the player is looking at. Never saved. */
export type Subject =
  | { readonly kind: "place"; readonly territoryId: TerritoryId }
  /** An aircraft or a general, opened from a place card. */
  | { readonly kind: "unit"; readonly unitId: UnitId };

export interface Proposal {
  /** The action; an aircraft's mission is an action of its own (`proposalMission`). */
  readonly action: ActionKind;
  /** A chosen alternative route, when there is one. */
  readonly routeIndex?: number;
  readonly subject: Subject;
  /** Once chosen. A raid choosing its district holds the territory it chose first. */
  readonly target?: TargetRef;
  /** The units it applies to. */
  readonly unitIds: readonly UnitId[];
}

/** The mission a proposal flies: its action, when that is a mission (Patrol, Air Support, Raid, Recon). */
export function proposalMission(proposal: Pick<Proposal, "action"> | undefined): AirMissionKind | undefined {
  return proposal !== undefined && isMissionAction(proposal.action) ? proposal.action : undefined;
}

export interface Cursor {
  /** Set only once units are chosen; otherwise the proposal applies to the place's units that have no order. */
  readonly chosenUnitIds?: readonly UnitId[];
  /** A district row opened in the card. */
  readonly districtId?: SubTerritoryId;
  readonly proposal?: Proposal;
  readonly subject?: Subject;
}

/** An order held back because it would break a promise: what it would break, and the draft as it will be if the player gives it anyway. */
export interface HeldOrder {
  readonly breaches: readonly Breach[];
  readonly held: Draft;
}

export interface Draft {
  readonly breach?: HeldOrder;
  readonly cursor: Cursor;
  readonly feedback?: Feedback;
  readonly plan: Plan;
}

export const emptyDraft: Draft = { cursor: {}, plan: emptyPlan };
