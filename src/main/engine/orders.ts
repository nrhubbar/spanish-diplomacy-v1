import { onGroundBoard } from "./units/lookup";
import { isSeaZone } from "./lookup";
import { isShip } from "./movement/voyage";
import type { Armies } from "./board";
import type {
  GameState,
  InvalidOrderOutcome,
  MoveOrder,
  Order,
  Refusal,
  RejectedOrderOutcome,
  Scenario,
  UnitId,
  UnitState
} from "./types";
import { validateOrder } from "./validation";

/** The orders an army follows when it has no move order. They are derived, never submitted. */
export type StandingOrder = "entrench" | "rest";

/**
 * An army without a move order entrenches when it is healthy and rests when it
 * is demoralized. A demoralized army can never entrench.
 */
export function standingOrder(unit: Pick<UnitState, "morale">): StandingOrder {
  return unit.morale.demoralized ? "rest" : "entrench";
}

/**
 * Orders validate against the start-of-turn state; every order of a unit ordered
 * twice is invalid. Impossible moves disband their army (`invalid`); other failed orders are
 * rejected without disbanding (`rejected`).
 */
export function partitionOrders(
  scenario: Scenario,
  state: GameState,
  orders: readonly Order[]
): {
  readonly invalid: readonly InvalidOrderOutcome[];
  readonly rejected: readonly RejectedOrderOutcome[];
  readonly valid: readonly MoveOrder[];
} {
  const orderCount = new Map<UnitId, number>();
  for (const order of orders) {
    if ("unitId" in order) orderCount.set(order.unitId, (orderCount.get(order.unitId) ?? 0) + 1);
  }

  const manifestSlots = new Set<string>();
  const invalid: InvalidOrderOutcome[] = [];
  const rejected: RejectedOrderOutcome[] = [];
  const valid: MoveOrder[] = [];
  const fail = (order: Order, refusal: Refusal): void => {
    if (order.kind === "move")
      invalid.push({ kind: "invalid-order", men: state.units[order.unitId]?.strength ?? 0, order, refusal });
    else rejected.push({ kind: "rejected-order", order, refusal });
  };
  for (const order of orders) {
    if ("unitId" in order && (orderCount.get(order.unitId) ?? 0) > 1) {
      fail(order, { code: "one-order-per-unit" });
      continue;
    }
    if (order.kind === "manifest") {
      // One order per slot a turn; the later one is not carried out.
      const key = `${order.factionId}|${String(order.slot)}`;
      if (manifestSlots.has(key)) {
        fail(order, { code: "manifest-slot-used" });
        continue;
      }
      manifestSlots.add(key);
    }
    const validation = validateOrder(scenario, state, order);
    if (!validation.ok) fail(order, validation.refusal);
    else if (order.kind === "move") valid.push(order);
  }
  return { invalid, rejected, valid };
}

/**
 * A move is a reinforcement when its faction controls the destination at the start
 * of the turn, or an army of its faction stays there: it has no move order, was not disbanded
 * for an impossible one (`armies` no longer holds those), and stands on the board through the
 * ground steps (`onGroundBoard`: never aircraft). Every other move is an advance.
 */
export function classifyMoves(
  scenario: Scenario,
  state: Pick<GameState, "control" | "raised">,
  armies: Armies,
  valid: readonly MoveOrder[]
): { readonly advances: readonly MoveOrder[]; readonly reinforcements: readonly MoveOrder[] } {
  const moving = new Set(valid.map((order) => order.unitId));
  const staying = new Set(
    Object.values(armies)
      .filter((unit) => !moving.has(unit.id) && onGroundBoard(scenario, state.raised, unit.id))
      .map((unit) => `${unit.factionId}|${unit.territoryId}`)
  );
  const isReinforcement = (order: MoveOrder): boolean => {
    // At sea nothing is taken: a move into a zone, and any ship's move, only goes there (battles at sea are the sea rules').
    if (isSeaZone(scenario, order.to) || isShip(scenario, state.raised, order.unitId)) return true;
    const destination = state.control[order.to];
    return (
      (destination?.kind === "controlled" && destination.factionId === order.factionId) ||
      staying.has(`${order.factionId}|${order.to}`)
    );
  };
  return { advances: valid.filter((order) => !isReinforcement(order)), reinforcements: valid.filter(isReinforcement) };
}
