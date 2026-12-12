import type { Breach, FactionId, ItemId, TerritoryId } from "../types";

/** The diplomacy area's turn-only data: ground handed over by treaty this turn, which the control step must keep. */
export interface DiplomacyScratch {
  /** Breaches the reveal step has already found (a sender leaving its pacts to go to war), for the income step to charge. */
  readonly breaches?: readonly Breach[];
  readonly handed: readonly { readonly territoryId: TerritoryId; readonly from: FactionId; readonly to: FactionId }[];
  /** Manifest items treaties gave this turn; they land in the receiver's finished items in the training step, so they stand from the next turn. */
  readonly items?: readonly { readonly from: FactionId; readonly itemId: ItemId; readonly to: FactionId }[];
}

declare module "../phases/draft" {
  interface TurnScratch {
    readonly diplomacy?: DiplomacyScratch;
  }
}
