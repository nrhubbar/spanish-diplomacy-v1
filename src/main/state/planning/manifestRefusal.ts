import { plannedSpend } from "../../engine/economy/catalogue";
import { manifestRefusal } from "../../engine/manifest/status";
import { subtractResources, treasuryOf } from "../../engine/resources";
import type { FactionId, GameState, ManifestOrder, ManifestRefusal, Order, Scenario } from "../../engine/types";

/**
 * Why a Manifest order would be refused, or undefined when it would stand. The order is judged by
 * the engine against the treasury the rest of the plan leaves (Manifest orders pay last, as at
 * reveal), with the slot's own order of this turn replaced.
 */
export function manifestPlanRefusal(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  planned: readonly Order[],
  order: ManifestOrder
): ManifestRefusal | undefined {
  const others = planned.filter((each) => !(each.kind === "manifest" && each.slot === order.slot));
  const left = subtractResources(treasuryOf(state, factionId), plannedSpend(scenario, others, state));
  return manifestRefusal(scenario, { ...state, treasuries: { ...state.treasuries, [factionId]: left } }, order);
}
