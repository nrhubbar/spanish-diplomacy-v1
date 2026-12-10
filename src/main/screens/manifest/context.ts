import type { FactionId, GameState, ItemId, Order, Scenario } from "../../engine/types";
import type { ManifestModel } from "../../presentation/screens/manifest/model";

/** What every part of the Manifest screen reads: the game as the side sees it, the orders of this turn, and the item open. */
export interface ManifestContext {
  /** Whether orders can be given now: a turn of this side is being planned. */
  readonly act: boolean;
  readonly factionId: FactionId;
  readonly model: ManifestModel;
  /** Every order of this turn's plan, whatever its kind: the engine judges a Manifest order against all of them. */
  readonly planned: readonly Order[];
  readonly scenario: Scenario;
  readonly select: (itemId: ItemId | undefined) => void;
  readonly selected: ItemId | undefined;
  readonly state: GameState;
}
