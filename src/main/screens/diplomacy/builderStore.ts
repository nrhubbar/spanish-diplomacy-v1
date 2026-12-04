import { useSyncExternalStore } from "react";
import type { Clause, FactionId, Order, TerritoryId } from "../../engine/types";
import type { Section } from "./clauseKit";
import type { PlanKey } from "../../state/planning";

/**
 * The treaty being written, kept while the page is open so a tab switch does not lose it. `others`
 * are the sides across the table (you are always at it); `asks` and `offers` are the two sections.
 * `demand` is the ultimatum flow, which has only a demand and the orders attached to it. `amend`
 * names a waiting draft being changed.
 */
export interface Build {
  readonly amend?: { readonly id: string; readonly revision: number };
  readonly asks: readonly Clause[];
  readonly attach: readonly PlanKey[];
  readonly demand: boolean;
  /** Orders already attached to a demand being changed. */
  readonly kept: readonly Order[];
  readonly lifetime: number;
  /** The section whose menu is open. */
  readonly menu?: Section | undefined;
  readonly offers: readonly Clause[];
  readonly others: readonly FactionId[];
  readonly secret: boolean;
  readonly threat?: TerritoryId | undefined;
}

export const emptyBuild = (others: readonly FactionId[] = [], demand = false): Build => ({ asks: [], attach: [], demand, kept: [], lifetime: 3, offers: [], others, secret: false });

let current: Build = emptyBuild();
const listeners = new Set<() => void>();

const set = (next: Build): void => {
  current = next;
  listeners.forEach((listener) => { listener(); });
};

export function useBuild(): Build {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => current, () => current);
}

export const startBuild = (build: Build): void => { set(build); };
export const changeBuild = (change: (build: Build) => Build): void => { set(change(current)); };
export const resetBuild = (): void => { set(emptyBuild()); };

/** Drafts the player has just changed, so their card can say every mark was cleared. */
export const amendedDrafts = new Set<string>();
