import { dockedQuery } from "../../presentation/screens/breakpoints";
import { useSyncExternalStore } from "react";

function subscribe(onChange: () => void): () => void {
  if (typeof window.matchMedia !== "function") return () => undefined;
  const query = window.matchMedia(dockedQuery);
  query.addEventListener("change", onChange);
  return () => {
    query.removeEventListener("change", onChange);
  };
}

function docked(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(dockedQuery).matches;
}

/** Whether the card host is docked right (wide or landscape) rather than at the bottom. */
export function useDocked(): boolean {
  return useSyncExternalStore(subscribe, docked, () => false);
}
