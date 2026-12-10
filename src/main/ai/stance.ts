import type { FactionId, GameState, Order, Scenario, TerritoryId } from "../engine/types";

/**
 * What a `hold` faction may still do of the orders its planners made: nothing that attacks. Its
 * units move only within ground it controls; it flies no raids, and Air Support only over ground it
 * controls. Patrols and reconnaissance, and every other kind of order, stay.
 */
export function holdOnly(
  _scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  orders: readonly Order[]
): readonly Order[] {
  const ownGround = (territoryId: TerritoryId): boolean => {
    const control = state.control[territoryId];
    return control?.kind === "controlled" && control.factionId === factionId;
  };
  return orders.filter((order) => {
    if (order.kind === "move") return ownGround(order.to) && (order.legs ?? []).every((leg) => ownGround(leg.to));
    if (order.kind !== "air-mission") return true;
    const { mission } = order;
    return mission.kind === "support" ? ownGround(mission.territoryId) : mission.kind !== "raid";
  });
}
