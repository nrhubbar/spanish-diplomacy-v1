import { useSyncExternalStore } from "react";
import type { Order } from "../../engine/types";

/** Where the card host docks right instead of sitting at the bottom; the stylesheet uses the same query. */
export const dockedQuery = "(min-width: 900px), (orientation: landscape)";

function subscribe(onChange: () => void): () => void {
  if (typeof window.matchMedia !== "function") return () => undefined;
  const query = window.matchMedia(dockedQuery);
  query.addEventListener("change", onChange);
  return () => { query.removeEventListener("change", onChange); };
}

function docked(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(dockedQuery).matches;
}

/** Whether the card host is docked right (wide or landscape) rather than at the bottom. */
export function useDocked(): boolean {
  return useSyncExternalStore(subscribe, docked, () => false);
}

/** The count on the Orders button: every order the player has given this turn. */
export function ordersCount(orders: readonly Order[]): number {
  return orders.length;
}
