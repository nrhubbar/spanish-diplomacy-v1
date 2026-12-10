import { moveOrdersAlong, type TargetRef } from "../../engine/actions";
import type {
  AirMission,
  AirMissionKind,
  AirMissionOrder,
  MoveOrder,
  Order,
  Scenario,
  TerritoryId,
  UnitId,
  WithdrawOrder
} from "../../engine/types";
import type { PlanningSession } from "./draft";
import { chosenRoute, flightTargets, forceRoute, offerFor, proposalForces, proposalTargets } from "./offers";
import { planOrders, type Proposal, proposalMission } from "./plan";
import { placeOf, pretickedIds } from "./ticks";

/**
 * What the open proposal would order: the one place a proposal becomes orders, read by the
 * forecast and by Give the order alike, so the forecast shows exactly what is given.
 */

/** The units of a list, by the territory each stands in, in the order first met. */
function byOrigin(session: PlanningSession, unitIds: readonly UnitId[]): ReadonlyMap<TerritoryId, readonly UnitId[]> {
  const groups = new Map<TerritoryId, UnitId[]>();
  for (const id of unitIds) {
    const at = session.game.state.units[id]?.territoryId;
    if (at === undefined) continue;
    groups.set(at, [...(groups.get(at) ?? []), id]);
  }
  return groups;
}

function plainMoves(
  session: PlanningSession,
  from: TerritoryId,
  to: TerritoryId,
  unitIds: readonly UnitId[]
): readonly MoveOrder[] {
  return unitIds.map((unitId): MoveOrder => ({ factionId: session.factionId, from, kind: "move", to, unitId }));
}

export function missionAt(kind: AirMissionKind, target: TargetRef): AirMission | undefined {
  if (kind === "raid") return target.kind === "district" ? { kind, subTerritoryId: target.subTerritoryId } : undefined;
  return target.kind === "territory" ? { kind, territoryId: target.territoryId } : undefined;
}

/**
 * What the open proposal would order, read by the forecast (`operationOn`'s `extra`) and by
 * Give the order, so the forecast shows exactly what is given. Empty until it is complete.
 */
export function proposalOrders(scenario: Scenario, session: PlanningSession): readonly Order[] {
  const { proposal } = session.draft.cursor;
  const from = placeOf(session);
  if (proposal === undefined || from === undefined) return [];
  const { factionId } = session;
  const { target, unitIds } = proposal;
  switch (proposal.action) {
    case "move": {
      if (target?.kind !== "territory") return [];
      const route = chosenRoute(proposal, offerFor(proposalTargets(scenario, session), target));
      return route === undefined
        ? plainMoves(session, from, target.territoryId, unitIds)
        : moveOrdersAlong(factionId, unitIds, route.route);
    }
    case "withdraw":
      return target?.kind !== "territory"
        ? []
        : unitIds.map((unitId): WithdrawOrder => ({
            factionId,
            from,
            kind: "withdraw",
            to: target.territoryId,
            unitId
          }));
    case "invade":
    case "reinforce": {
      const forces = proposalForces(scenario, session);
      // Units that got an order into the place another way since they were ticked are already sent: they keep it.
      const sent = proposal.action === "invade" ? new Set(pretickedIds(scenario, session, from)) : new Set<UnitId>();
      return [
        ...byOrigin(
          session,
          unitIds.filter((id) => !sent.has(id))
        )
      ].flatMap(([origin, ids]) => {
        const route = forceRoute(
          scenario,
          session,
          forces.find((force) => force.from === origin),
          origin,
          ids,
          from
        );
        return route === undefined
          ? plainMoves(session, origin, from, ids)
          : moveOrdersAlong(factionId, ids, route.route);
      });
    }
    case "disband":
      return unitIds.map((unitId) => ({ factionId, kind: "disband", unitId }) as const);
    case "sack":
      return unitIds.map((unitId) => ({ factionId, kind: "sack", unitId }) as const);
    case "patrol":
    case "support":
    case "raid":
    case "recon": {
      const mission = target === undefined ? undefined : missionAt(proposal.action, target);
      return mission === undefined
        ? []
        : flying(scenario, session, proposal, mission).map((unitId): AirMissionOrder => ({
            factionId,
            kind: "air-mission",
            mission,
            unitId
          }));
    }
    default:
      return [];
  }
}

/** The most aircraft that count on Air Support over a place, less those the plan already sends there (other than these). */
function supportRoom(
  scenario: Scenario,
  session: PlanningSession,
  mission: AirMission,
  unitIds: readonly UnitId[]
): number {
  const max = scenario.air?.supportMax;
  if (mission.kind !== "support" || max === undefined) return Number.POSITIVE_INFINITY;
  const already = planOrders(session.draft.plan).filter(
    (order) =>
      order.kind === "air-mission" &&
      order.factionId === session.factionId &&
      !unitIds.includes(order.unitId) &&
      order.mission.kind === "support" &&
      order.mission.territoryId === mission.territoryId
  ).length;
  return Math.max(0, max - already);
}

/**
 * The aircraft of a mission that fly it: every one ticked that can fly it to
 * the target, one order each, at most as many as count on Air Support (`supportMax`).
 */
function flying(
  scenario: Scenario,
  session: PlanningSession,
  proposal: Proposal,
  mission: AirMission
): readonly UnitId[] {
  const kind = proposalMission(proposal);
  const { target } = proposal;
  if (kind === undefined || target === undefined) return [];
  const able = proposal.unitIds.filter(
    (unitId) => offerFor(flightTargets(scenario, session, unitId, kind), target)?.availability.ok === true
  );
  return able.slice(0, supportRoom(scenario, session, mission, able));
}

/** How many aircraft able to fly the open mission are left out by the Air Support cap. */
export function cappedOut(scenario: Scenario, session: PlanningSession, sent: number): number {
  const { proposal } = session.draft.cursor;
  const kind = proposalMission(proposal);
  const target = proposal?.target;
  if (kind !== "support" || proposal === undefined || target === undefined) return 0;
  return (
    proposal.unitIds.filter(
      (unitId) => offerFor(flightTargets(scenario, session, unitId, kind), target)?.availability.ok === true
    ).length - sent
  );
}
