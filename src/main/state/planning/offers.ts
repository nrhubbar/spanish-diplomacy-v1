import {
  type ActionOffer,
  actionsFor,
  type ForceOffer,
  forcesFor,
  type RouteChoice,
  type TargetOffer,
  type TargetRef,
  type TargetRequest,
  targetsFor
} from "../../engine/actions";
import { type ReachableDefence, reachableDefence } from "../../engine/d20/reach";
import type { AirMissionKind, FactionId, Scenario, TerritoryId, UnitId } from "../../engine/types";
import { isAircraft } from "./air";
import type { PlanningSession } from "./draft";
import { remembered } from "./memo";
import { planOrders, type Proposal, proposalMission } from "./plan";
import { placeOf, placeUnitIds } from "./ticks";

/**
 * What the open card offers, read from the engine (`engine/actions`): the actions of its subject,
 * the targets of the open proposal, and the forces that can reach a place. The costly answers are
 * kept for the plan (`memo.ts`).
 */

/** The engine's targets for a request (`targetsFor`), kept for the plan. */
export function targetsAsked(
  scenario: Scenario,
  session: PlanningSession,
  request: TargetRequest
): readonly TargetOffer[] {
  return remembered(scenario, session, { kind: "targets", request }, () =>
    targetsFor(scenario, session.game.state, session.factionId, request, planOrders(session.draft.plan))
  );
}

/**
 * Two offers of one kind as one: available for every unit either is available for, else refused
 * with the first one's reason (as the engine words an offer for several units).
 */
export function joinOffers(first: ActionOffer, second: ActionOffer): ActionOffer {
  if (!second.availability.ok) return first;
  if (!first.availability.ok) return second;
  return { ...first, unitIds: [...first.unitIds, ...second.unitIds] };
}

/**
 * What the open subject offers (`actionsFor`): a place's actions for `placeUnitIds`, or a unit's
 * own. An aircraft ticked in its place's card is disbanded from there, as from its own
 * card, so Disband covers every unit ticked.
 */
export function offersHere(scenario: Scenario, session: PlanningSession): readonly ActionOffer[] {
  const { subject } = session.draft.cursor;
  if (subject === undefined) return [];
  const planned = planOrders(session.draft.plan);
  const {
    factionId,
    game: { state }
  } = session;
  if (subject.kind === "unit") return actionsFor(scenario, state, factionId, subject, planned);
  const unitIds = placeUnitIds(session);
  const offers = actionsFor(
    scenario,
    state,
    factionId,
    { kind: "place", territoryId: subject.territoryId, unitIds },
    planned
  );
  const ground = offers.find((offer) => offer.kind === "disband");
  // The engine's place offer covers aircraft ticked alone; ticked with ground units, they are added here.
  const aircraft = unitIds
    .filter((unitId) => isAircraft(scenario, state, unitId) && ground?.unitIds.includes(unitId) !== true)
    .flatMap((unitId) =>
      actionsFor(scenario, state, factionId, { kind: "unit", unitId }, planned).filter(
        (offer) => offer.kind === "disband"
      )
    );
  if (aircraft.length === 0) return offers;
  const disband = (ground === undefined ? aircraft : [ground, ...aircraft]).reduce(joinOffers);
  return ground === undefined ? [...offers, disband] : offers.map((offer) => (offer === ground ? disband : offer));
}

/** The open proposal's target list: where a Move (an aircraft's: a rebase), a Withdraw or a mission can go (`targetsFor`); empty otherwise. */
export function proposalTargets(scenario: Scenario, session: PlanningSession): readonly TargetOffer[] {
  const { proposal } = session.draft.cursor;
  const from = placeOf(session);
  if (proposal === undefined || from === undefined) return [];
  if (proposal.action === "move" || proposal.action === "withdraw")
    return targetsAsked(scenario, session, { from, kind: proposal.action, unitIds: proposal.unitIds });
  const [unitId] = proposal.unitIds;
  const mission = proposalMission(proposal);
  if (mission === undefined || unitId === undefined) return [];
  return flightTargets(scenario, session, unitId, mission);
}

/** Invade and Reinforce: every force of the faction that can reach a place (`forcesFor`). */
export function placeForces(scenario: Scenario, session: PlanningSession, target: TerritoryId): readonly ForceOffer[] {
  return remembered(scenario, session, { kind: "forces", target }, () =>
    forcesFor(scenario, session.game.state, session.factionId, target, planOrders(session.draft.plan))
  );
}

/** What another side could bring into a place this turn (`reachableDefence`), kept as the reach is. */
export function defenderReach(
  scenario: Scenario,
  session: PlanningSession,
  territoryId: TerritoryId,
  factionId: FactionId
): ReachableDefence {
  return remembered(scenario, session, { factionId, kind: "reach", territoryId }, () =>
    reachableDefence(scenario, session.game.state, territoryId, factionId)
  );
}

/** The forces of the open Invade or Reinforce (`placeForces`); none otherwise. */
export function proposalForces(scenario: Scenario, session: PlanningSession): readonly ForceOffer[] {
  const { proposal } = session.draft.cursor;
  if (proposal?.subject.kind !== "place" || (proposal.action !== "invade" && proposal.action !== "reinforce"))
    return [];
  return placeForces(scenario, session, proposal.subject.territoryId);
}

/** The territory a target names: itself, or the territory of its district. */
export function targetTerritory(scenario: Scenario, target: TargetRef): TerritoryId | undefined {
  return target.kind === "territory"
    ? target.territoryId
    : scenario.index.subTerritories.get(target.subTerritoryId)?.territoryId;
}

function sameTarget(a: TargetRef, b: TargetRef): boolean {
  return a.kind === "territory"
    ? b.kind === "territory" && a.territoryId === b.territoryId
    : b.kind === "district" && a.subTerritoryId === b.subTerritoryId;
}

/** The offer for a target in a list, if it is one. */
export function offerFor(targets: readonly TargetOffer[], target: TargetRef): TargetOffer | undefined {
  return targets.find((offer) => sameTarget(offer.target, target));
}

/** The route a Move takes to its target: the one chosen, else the best. */
export function chosenRoute(proposal: Proposal, offer: TargetOffer | undefined): RouteChoice | undefined {
  return offer?.routes[proposal.routeIndex ?? 0] ?? offer?.routes[0];
}

/** The best route for some units of one force to reach the target: the force's own when they are all of it, else asked again. */
export function forceRoute(
  scenario: Scenario,
  session: PlanningSession,
  force: ForceOffer | undefined,
  from: TerritoryId,
  unitIds: readonly UnitId[],
  target: TerritoryId
): RouteChoice | undefined {
  if (
    force !== undefined &&
    force.unitIds.length === unitIds.length &&
    force.unitIds.every((id) => unitIds.includes(id))
  )
    return force.routes[0];
  const offers = targetsAsked(scenario, session, { from, kind: "move", unitIds });
  return offerFor(offers, { kind: "territory", territoryId: target })?.routes[0];
}

/** One aircraft's targets for a mission (`targetsFor`), kept as the proposal's are. */
export function flightTargets(
  scenario: Scenario,
  session: PlanningSession,
  unitId: UnitId,
  mission: AirMissionKind
): readonly TargetOffer[] {
  return targetsAsked(scenario, session, { kind: "fly", mission, unitId });
}
