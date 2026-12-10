import type { Clause, FactionId, Order, TerritoryId } from "../../../engine/types";
import type { PlanKeyShape } from "../../orders/feedback";
import type { Section } from "./clauseKit";

/**
 * The treaty being written. The `ui` slice keeps it, so this module stays in the first load and
 * imports types only (the builders that open one are in `starts.ts`).
 *
 * `others` are the sides across the table (you are always at it); `asks`
 * and `offers` are the two sections. `demand` is the ultimatum flow, which has only a demand and the
 * orders attached to it. `amend` names a waiting draft being changed. `attach` holds the keys of the
 * plan's entries attached to a demand.
 */
export interface Build {
  readonly amend?: { readonly id: string; readonly revision: number };
  readonly asks: readonly Clause[];
  readonly attach: readonly PlanKeyShape[];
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

export const emptyBuild = (others: readonly FactionId[] = [], demand = false): Build => ({
  asks: [],
  attach: [],
  demand,
  kept: [],
  lifetime: 3,
  offers: [],
  others,
  secret: false
});
