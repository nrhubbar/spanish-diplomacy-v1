import { type PlanningSession, withPlan } from "./draft";
import type { Draft, Plan, PlanEntry, PlanKey } from "./plan";

/**
 * Revision 3 (item 1): what Undo needs to take a drop back exactly: the dragged units' plan
 * entries before the drop and the ones the drop gave. Undo puts the earlier ones back where the
 * given ones stand (a unit that had another order gets it back; one that had the same order keeps
 * it), and only while every given entry is still in the plan as given: once the player has
 * ordered those units again, Undo is gone rather than wiping the new orders.
 */
export interface DropUndo {
  readonly before: readonly PlanEntry[];
  readonly given: readonly PlanEntry[];
}

/** The plan's entries for these keys, in plan order. */
export function entriesFor(plan: Plan, keys: readonly PlanKey[]): readonly PlanEntry[] {
  return plan.entries.filter((entry) => keys.includes(entry.key));
}

const same = (a: PlanEntry, b: PlanEntry | undefined): boolean => b !== undefined && a.key === b.key && JSON.stringify(a.order) === JSON.stringify(b.order);

/**
 * Whether the plan still holds exactly what the drop gave. Revision 4 (item 4): Change order gives
 * nothing, only takes orders back; its Undo stands while those units still have no order.
 */
export function canUndoDrop(plan: Plan, undo: DropUndo): boolean {
  if (undo.given.length === 0) return undo.before.length > 0 && undo.before.every((entry) => !plan.entries.some((each) => each.key === entry.key));
  return undo.given.every((entry) => same(entry, plan.entries.find((each) => each.key === entry.key)));
}

/** The plan with the drop taken back (`canUndoDrop`); the same plan otherwise. */
export function undoDropPlan(plan: Plan, undo: DropUndo): Plan {
  if (!canUndoDrop(plan, undo)) return plan;
  const given = new Set(undo.given.map((entry) => entry.key));
  const before = new Map(undo.before.map((entry) => [entry.key, entry]));
  // Each earlier entry of a unit given an order goes back where its new one stands; the rest (orders
  // taken back, or cancelled with them, Revision 4) go back at the end.
  const entries = plan.entries.flatMap((entry): PlanEntry[] => {
    if (!given.has(entry.key)) return [entry];
    const earlier = before.get(entry.key);
    return earlier === undefined ? [] : [earlier];
  });
  const present = new Set(entries.map((entry) => entry.key));
  return { entries: [...entries, ...undo.before.filter((entry) => !given.has(entry.key) && !present.has(entry.key))] };
}

/** Undo after a drop: the plan as it was for those units; the cursor stays. */
export function undoDrop(session: PlanningSession, undo: DropUndo): PlanningSession {
  const plan = undoDropPlan(session.draft.plan, undo);
  return plan === session.draft.plan ? session : withPlan(session, plan);
}

/** A drop that could not be given whole: the draft as it was before it, plan, cursor and ticks. */
export function restoreDraft(session: PlanningSession, draft: Draft): PlanningSession {
  return { ...session, draft };
}
