import { canMove, destinations, plannedMoves } from "../../engine/actions";
import { unitKindIn } from "../../engine/air/pieces";
import { railPlaces } from "../../engine/movement/network";
import { reachFor } from "../../engine/network/reach";
import type { Refusal, TerritoryId, UnitId } from "../../engine/types";
import type { Scenario } from "../../engine/types";
import type { PlanningSession } from "./draft";
import { planOrders } from "./plan";
import { placeForces, remembered } from "./proposal";

/**
 * Milestone 5 (rail-reasons): why a unit can't join the move being planned, from the rules the
 * order is judged by (`destinations`, `reachFor`), not a copy of them. The move is a send of the
 * side's forces to `target` (Invade and Reinforce): a unit joins when its place's force, the units
 * it can send together (`placeForces`), has it. Every other ground unit of the side is blocked,
 * with the refusal of the force plus that unit: the trains out of room, no railway, out of reach,
 * demoralised against an enemy, no road, and so on.
 */

/** The reason `unitId` can't join the force `group` (its place's own, maybe none yet) in a move to `target`. */
function whyNot(scenario: Scenario, session: PlanningSession, group: readonly UnitId[], unitId: UnitId, target: TerritoryId): Refusal {
  const { factionId, game: { state } } = session;
  if (!canMove(scenario, state, unitId)) return { code: "unit-cannot-move" };
  const from = state.units[unitId]?.territoryId as TerritoryId;
  const planned = planOrders(session.draft.plan);
  const trial = [...group, unitId];
  const [found] = destinations(scenario, state, factionId, from, trial, planned, target);
  const refusal = found !== undefined && !found.availability.ok ? found.availability.refusal : undefined;
  const reach = reachFor(scenario, state, factionId, trial, plannedMoves(planned)).get(target);
  const reason = refusal ?? (reach?.ok === false ? reach.reasons[0]?.refusal : undefined) ?? { code: "out-of-reach" } as const;
  if (reason.code !== "rail-full") return reason;
  // The trains' room is judged for the whole force; for this unit it is what the others leave.
  const others = railPlaces(scenario, state, group);
  return { ...reason, left: Math.max(0, reason.left - others), places: reason.places - others };
}

/**
 * Every ground unit of the side that can't join a move to `target`, with why: the units a place's
 * force leaves out. A unit already in the force is not listed.
 */
export function forceBlocks(scenario: Scenario, session: PlanningSession, target: TerritoryId): ReadonlyMap<UnitId, Refusal> {
  return remembered(session, `blocks|${scenario.id}|${target}`, () => {
    const { factionId, game: { state } } = session;
    const forces = placeForces(scenario, session, target);
    const blocked = new Map<UnitId, Refusal>();
    for (const unit of Object.values(state.units)) {
      if (unit.factionId !== factionId || unit.territoryId === target || unitKindIn(scenario, state.raised, unit.id) === "air") continue;
      const group = forces.find((force) => force.from === unit.territoryId)?.unitIds ?? [];
      if (!group.includes(unit.id)) blocked.set(unit.id, whyNot(scenario, session, group, unit.id, target));
    }
    return blocked;
  });
}

/**
 * Why one unit can't join the move being planned to `target`, or undefined when it can. With no
 * `target` (no move is being planned), only a unit whose type takes no Move order is held.
 */
export function unitBlockReason(scenario: Scenario, session: PlanningSession, unitId: UnitId, target?: TerritoryId): Refusal | undefined {
  const { state } = session.game;
  if (state.units[unitId]?.factionId !== session.factionId) return undefined;
  if (target === undefined) return canMove(scenario, state, unitId) ? undefined : { code: "unit-cannot-move" };
  return forceBlocks(scenario, session, target).get(unitId);
}
