import { boardingRefusal } from "../../engine/movement/routes";
import { judgePlannedMoves } from "../../engine/movement/transit";
import {
  type AirMissionOrder,
  type GameState,
  isMoveOrder,
  type MoveOrder,
  type SackOrder,
  type Scenario,
  type TerritoryId
} from "../../engine/types";
import { validateMoveOrder } from "../../engine/validation";
import { type Feedback, refusedFeedback } from "../../presentation/orders/feedback";
import type { PlannedOrder } from "../session";
import { isAircraft } from "./air";
import { type PlanningSession, withPlan } from "./draft";
import { airOrdersOf, movesOf, removeKeys, unitKey } from "./plan";

/**
 * Why these moves can't be given beside the orders kept, or undefined when they can: the
 * engine's check of each order, then of their armies as the reveal will judge them (trains, trucks,
 * landings, and an army with no unit that can fight). Move and the Invade and Reinforce panes both
 * ask here.
 */
export function movesRefusal(
  scenario: Scenario,
  state: GameState,
  moves: readonly MoveOrder[],
  kept: readonly PlannedOrder[]
): Feedback | undefined {
  for (const move of moves) {
    const verdict = validateMoveOrder(scenario, state, move);
    if (!verdict.ok) return refusedFeedback(verdict.refusal);
  }
  const others = kept.filter(isMoveOrder);
  const full = boardingRefusal(scenario, state, moves, others);
  if (full !== undefined) return refusedFeedback(full);
  const given = new Set(moves.map((move) => move.unitId));
  const held = judgePlannedMoves(scenario, state, [...others, ...moves]).find(
    ({ army, cause }) => cause !== undefined && army.orders.some((order) => given.has(order.unitId))
  );
  return held?.cause === undefined
    ? undefined
    : { cause: held.cause, code: "held-back", from: held.army.orders[0].from, to: held.army.orders[0].to };
}

/** The territories a plan's ground moves go to. */
function groundTargets(scenario: Scenario, { draft, game }: PlanningSession): ReadonlySet<TerritoryId> {
  return new Set(
    movesOf(draft.plan)
      .filter((order) => isMoveOrder(order) && !isAircraft(scenario, game.state, order.unitId))
      .map((order) => order.to)
  );
}

/**
 * Air Support goes with the attack it was planned for. When a change to the plan takes away
 * the last ground move into a territory where none of the player's units stand, the Air Support
 * planned over it is cancelled too, and the feedback says so. Every change to the plan passes
 * through here (`gameSlice`), so each way to cancel an order follows the same rule. Support planned
 * on its own, with no move there before or after, stays.
 */
export function cancelIdleSupport(
  scenario: Scenario,
  before: PlanningSession,
  after: PlanningSession
): PlanningSession {
  const { factionId, game } = after;
  const still = groundTargets(scenario, after);
  const left = new Set(
    [...groundTargets(scenario, before)].filter(
      (to) =>
        !still.has(to) &&
        !Object.values(game.state.units).some(
          (unit) =>
            unit.factionId === factionId && unit.territoryId === to && !isAircraft(scenario, game.state, unit.id)
        )
    )
  );
  // A flight ordered by this very change is the player's choice, whatever it supports.
  const flying = new Set(
    airOrdersOf(before.draft.plan).flatMap((order) =>
      order.kind === "air-mission" && order.mission.kind === "support"
        ? [`${order.unitId}|${order.mission.territoryId}`]
        : []
    )
  );
  const idleAt = (order: AirMissionOrder | SackOrder): TerritoryId | undefined =>
    order.kind === "air-mission" &&
    order.mission.kind === "support" &&
    left.has(order.mission.territoryId) &&
    flying.has(`${order.unitId}|${order.mission.territoryId}`)
      ? order.mission.territoryId
      : undefined;
  const idle = airOrdersOf(after.draft.plan).flatMap((order) => {
    const at = idleAt(order);
    return at === undefined ? [] : [{ at, unitId: order.unitId }];
  });
  if (idle.length === 0) return after;
  const { feedback: told } = after.draft;
  const places = [...new Set(idle.map((each) => each.at))];
  return withPlan(
    after,
    removeKeys(
      after.draft.plan,
      idle.map((each) => unitKey(each.unitId))
    ),
    after.draft.cursor,
    {
      ...(told === undefined ? {} : { before: told }),
      code: "support-cancelled",
      territoryIds: places
    }
  );
}
