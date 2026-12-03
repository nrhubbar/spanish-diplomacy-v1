import type { Order } from "../../engine/types";
import { type Draft, emptyDraft, planFromOrders, planOrders } from "./plan";

/**
 * Every order a draft saves: the plan's, in the order given. Each save and End Turn send exactly
 * these, so time running out (T5) never drops a basket.
 */
export function submittedDraftOrders(draft: Draft): readonly Order[] {
  return planOrders(draft.plan);
}

/** The draft whose saved orders these are (a reload): the plan rebuilt, nothing selected. */
export function draftFrom(orders: readonly Order[]): Draft {
  return orders.length === 0 ? emptyDraft : { cursor: {}, plan: planFromOrders(orders) };
}
