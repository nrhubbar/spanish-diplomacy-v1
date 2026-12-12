import { unitKind } from "../../engine/units/lookup";
import { canMove, destinations, plannedMoves } from "../../engine/actions";
import { railPlaces } from "../../engine/movement/network";
import { reachFor } from "../../engine/network/reach";
import type { Refusal, TerritoryId, UnitId } from "../../engine/types";
import type { ForceOffer } from "../../engine/actions";
import type { Scenario } from "../../engine/types";
import type { PlanningSession } from "./draft";
import { planOrders } from "./plan";
import { remembered } from "./memo";
import { placeForces } from "./offers";

/**
 * Why a unit can't join the move being planned, from the rules the
 * order is judged by (`destinations`, `reachFor`), not a copy of them. The move is a send of the
 * side's forces to `target` (Invade and Reinforce): a unit joins when its place's force, the units
 * it can send together (`placeForces`), has it. Every other ground unit of the side is blocked,
 * with the refusal of the force plus that unit: the trains out of room, no railway, out of reach,
 * demoralised against an enemy, no road, and so on.
 */

/**
 * Why one more unit can't join its place's force on the way to `target`, asked once for the place
 * (with the first unit left out): the move's own refusal, the reach's, or else the force's. With
 * none of them the unit is not blocked.
 */
function whyNot(
  scenario: Scenario,
  session: PlanningSession,
  force: ForceOffer | undefined,
  probe: UnitId,
  target: TerritoryId
): Refusal | undefined {
  const {
    factionId,
    game: { state }
  } = session;
  const from = state.units[probe]?.territoryId as TerritoryId;
  const planned = planOrders(session.draft.plan);
  const trial = [...(force?.unitIds ?? []), probe];
  const [found] = destinations(scenario, state, factionId, from, trial, planned, target);
  if (found !== undefined && !found.availability.ok) return found.availability.refusal;
  const reach = reachFor(scenario, state, factionId, trial, plannedMoves(planned)).get(target);
  if (reach?.ok === false && reach.reasons[0] !== undefined) return reach.reasons[0].refusal;
  return force !== undefined && !force.availability.ok ? force.availability.refusal : undefined;
}

/**
 * Every ground unit of the side that can't join a move to `target`, with why: the units a place's
 * force leaves out. A unit already in the force is not listed. The reach is asked once for each
 * place, not for each unit, and the answer is kept for the plan with the forces it reads.
 */
export function forceBlocks(
  scenario: Scenario,
  session: PlanningSession,
  target: TerritoryId
): ReadonlyMap<UnitId, Refusal> {
  return remembered(scenario, session, { kind: "blocks", target }, () => {
    const {
      factionId,
      game: { state }
    } = session;
    const forces = placeForces(scenario, session, target);
    const left = new Map<TerritoryId, UnitId[]>();
    for (const unit of Object.values(state.units)) {
      const group = forces.find((force) => force.from === unit.territoryId)?.unitIds ?? [];
      if (
        unit.factionId !== factionId ||
        unit.territoryId === target ||
        // Aircraft and ships are not held back from an invasion: they join a force that can reach, or they do not.
        ["air", "naval"].includes(unitKind(scenario, state.raised, unit.id)) ||
        group.includes(unit.id)
      )
        continue;
      left.set(unit.territoryId, [...(left.get(unit.territoryId) ?? []), unit.id]);
    }
    const blocked = new Map<UnitId, Refusal>();
    for (const [from, ids] of left) {
      const force = forces.find((each) => each.from === from);
      const movable = ids.filter((id) => canMove(scenario, state, id));
      for (const id of ids) if (!movable.includes(id)) blocked.set(id, { code: "unit-cannot-move" });
      const [probe] = movable;
      const reason = probe === undefined ? undefined : whyNot(scenario, session, force, probe, target);
      if (reason === undefined) continue;
      // The trains' room is judged for the whole force; for a unit it is what the others leave.
      const others = railPlaces(scenario, state, force?.unitIds ?? []);
      const said =
        reason.code === "rail-full"
          ? { ...reason, left: Math.max(0, reason.left - others), places: Math.max(0, reason.places - others) }
          : reason;
      for (const id of movable) blocked.set(id, said);
    }
    return blocked;
  });
}

/**
 * Why one unit can't join the move being planned to `target`, or undefined when it can. With no
 * `target` (no move is being planned), only a unit whose type takes no Move order is held.
 */
export function unitBlockReason(
  scenario: Scenario,
  session: PlanningSession,
  unitId: UnitId,
  target?: TerritoryId
): Refusal | undefined {
  const { state } = session.game;
  if (state.units[unitId]?.factionId !== session.factionId) return undefined;
  if (target === undefined) return canMove(scenario, state, unitId) ? undefined : { code: "unit-cannot-move" };
  return forceBlocks(scenario, session, target).get(unitId);
}
