import { compareIds } from "../../engine/board";
import { canAfford } from "../../engine/economy/resources";
import { placeNeeds } from "../../engine/manifest/effects";
import { entryOf, itemOf, itemsFor } from "../../engine/manifest/items";
import { itemStatus, priceToStart } from "../../engine/manifest/status";
import { slotCount } from "../../engine/manifest/slots";
import type { ItemId, ManifestItem, ManifestOrder, ManifestPlan } from "../../engine/types";
import type { OrderPlanner, PlanningContext } from "../orders/planner";
import { balanceLeft, starves } from "../orders/spending";
import { tradeOffCost } from "./tradeoffs";

/**
 * The computer player's Manifest orders: a seeded plan follower. Its plans are scenario data
 * (`manifest.plans`): ordered lists of items, one chosen by the seed among those that agree with
 * what the faction has done. It fills each free slot with the first item of its plan that is open
 * and affordable, keeps working on what a slot holds, and drops what it is doing for a setback
 * item the moment one opens (an enemy at the seat). With no plan it takes the cheapest open item, its price counted with what its trade-offs cost it (`tradeoffs.ts`).
 * It uses nothing a person cannot: its own view of the state, and the same validator.
 *
 * Spending rule: it plans last, after Recruit and Build, so the army and the works come first and
 * items take what they leave; and an item that would leave next turn's upkeep short is never
 * started (the guard recruits and builds use). A repeatable item is taken only when nothing else
 * is open and affordable, and a slot whose item cannot land (its place was lost) is given up.
 */

/** Every plan the scenario gives this faction. */
function plansOf({ factionId, scenario }: PlanningContext): readonly ManifestPlan[] {
  return (scenario.manifest?.plans ?? []).filter((plan) => plan.factionId === factionId);
}

/** The plans this faction may follow, those that include everything it finished that any plan names. */
export function consistentPlans(context: PlanningContext): readonly ManifestPlan[] {
  const { factionId, state } = context;
  const plans = plansOf(context);
  const named = new Set(plans.flatMap((plan) => plan.items));
  const entry = entryOf(state, factionId);
  const worked = [...Object.keys(entry.done), ...Object.keys(entry.progress)].filter((id) => named.has(id as ItemId));
  const fits = plans.filter((plan) => worked.every((id) => plan.items.includes(id as ItemId)));
  return fits.length > 0 ? fits : plans;
}

/** The plan to follow: the only one that fits, or one chosen by the seed (no draw when there is no choice). */
function chosenPlan(context: PlanningContext): ManifestPlan | undefined {
  const plans = consistentPlans(context);
  if (plans.length <= 1) return plans[0];
  return plans[Math.min(plans.length - 1, Math.floor(context.random() * plans.length))];
}

/** What the faction would like next, in order: its plan, then the cheapest of the rest; repeatable items last. */
function wanted(context: PlanningContext, plan: ManifestPlan | undefined): readonly ManifestItem[] {
  const { factionId, scenario } = context;
  const own = itemsFor(scenario, factionId);
  // Plan order is its priority; among its items, ones with a heavier trade-off (a later cost, trust lost with a side that matters) wait behind lighter ones (the sort is stable, so equals keep plan order).
  const planned = (plan?.items ?? [])
    .flatMap((id) => own.filter((item) => item.id === id))
    .map((item) => ({ item, weight: tradeOffCost(context, item) }))
    .sort((a, b) => a.weight - b.weight)
    .map(({ item }) => item);
  // Items another of its plans names are left alone, so the plan it follows stays the one it follows.
  const named = new Set(plansOf(context).flatMap((candidate) => candidate.items));
  const rest = own
    .filter((item) => !planned.includes(item) && !named.has(item.id))
    .map((item) => ({ item, weighed: cost(item) + tradeOffCost(context, item) }))
    .sort((a, b) => a.weighed - b.weighed || compareIds(a.item.id, b.item.id))
    .map(({ item }) => item);
  const all = [...planned, ...rest];
  return [...all.filter((item) => item.kind !== "repeatable"), ...all.filter((item) => item.kind === "repeatable")];
}

const cost = (item: ManifestItem): number => Object.values(item.cost).reduce((sum, amount) => sum + amount, 0);

export const planManifest: OrderPlanner<ManifestOrder> = (context) => {
  const { factionId, scenario, state } = context;
  if (scenario.manifest === undefined) return [];
  const slots = slotCount(scenario, state, factionId);
  const entry = entryOf(state, factionId);
  const orders: ManifestOrder[] = [];
  const taken = new Set<number>(context.planned.flatMap((order) => (order.kind === "manifest" ? [order.slot] : [])));
  const started = new Set<ItemId>(
    context.planned.flatMap((order) => (order.kind === "manifest" ? [order.itemId] : []))
  );

  const affordable = (item: ManifestItem): boolean =>
    canAfford(
      balanceLeft({ ...context, planned: [...context.planned, ...orders] }),
      priceToStart(state, factionId, item)
    );
  const startable = (item: ManifestItem): boolean => {
    const status = itemStatus(scenario, state, factionId, item);
    if (status.state !== "open" && status.state !== "paused") return false;
    if (started.has(item.id) || !affordable(item)) return false;
    return !starves(context, [...context.planned, ...orders], {
      factionId,
      itemId: item.id,
      kind: "manifest",
      slot: 0
    });
  };
  const give = (item: ManifestItem, slot: number): void => {
    orders.push({ factionId, itemId: item.id, kind: "manifest", slot });
    taken.add(slot);
    started.add(item.id);
  };

  const progressOf = (slot: number): number => entry.progress[entry.slots[slot] as ItemId] ?? 0;
  const leastProgress = (): number | undefined =>
    Array.from({ length: slots }, (_, slot) => slot)
      .filter((slot) => !taken.has(slot))
      .sort((a, b) => progressOf(a) - progressOf(b) || a - b)[0];

  // A setback item opens only under threat: it takes a free slot, or the slot of the item with the least progress.
  for (const item of scenario.manifest.items.filter((candidate) => candidate.setback)) {
    if (!startable(item)) continue;
    const free = Array.from({ length: slots }, (_, slot) => slot).find(
      (slot) => entry.slots[slot] === null && !taken.has(slot)
    );
    const slot = free ?? leastProgress();
    if (slot !== undefined) give(item, slot);
  }

  // A slot is free when it is empty, or its item can never land: it waits for ground the faction no longer holds.
  const waiting = (slot: number): boolean => {
    const working = itemOf(scenario, entry.slots[slot] as ItemId);
    return (
      working !== undefined &&
      (entry.progress[working.id] ?? 0) >= working.turns - 1 &&
      placeNeeds(scenario, state, factionId, working).length > 0
    );
  };
  const free = Array.from({ length: slots }, (_, slot) => slot).filter(
    (slot) => (entry.slots[slot] === null || waiting(slot)) && !taken.has(slot)
  );
  if (free.length === 0) return orders;
  const plan = chosenPlan(context);
  for (const item of wanted(context, plan)) {
    const slot = free.find((candidate) => !taken.has(candidate));
    if (slot === undefined) break;
    if (startable(item)) give(item, slot);
  }
  return orders;
};
