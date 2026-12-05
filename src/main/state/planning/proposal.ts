import {
  type ActionKind,
  type ActionOffer,
  actionsFor,
  type ForceOffer,
  forcesFor,
  groundOf,
  moveOrdersAlong,
  type RouteChoice,
  type TargetOffer,
  type TargetRef,
  targetsFor
} from "../../engine/actions";
import type { AirMission, AirMissionKind, AirMissionOrder, FactionId, GameState, MoveOrder, Order, Scenario, TerritoryId, UnitId, UnitState, WithdrawOrder } from "../../engine/types";
import { type ReachableDefence, reachableDefence } from "../../engine/d20/reach";
import { validateOrder } from "../../engine/validation";
import { entriesFor } from "./dropUndo";
import { type Feedback, refusedFeedback } from "../../presentation/feedback";
import { isAircraft } from "./air";
import { omit } from "./cursor";
import { planDisband } from "./disband";
import { feedback, type PlanningSession, withCursor, withPlan } from "./draft";
import { movesRefusal } from "./orders";
import { removeEntries } from "./builds";
import { type Cursor, movesOf, type Plan, planOrders, type Proposal, proposalMission, removeKeys, type Subject, unitKey, withOrders } from "./plan";

/**
 * Contract 2.1, U-15 to U-21: the three patterns as transitions of the cursor. A tap opens a
 * subject's card (a place, or an aircraft or general in it); an action starts a proposal; a target
 * list, or the forces of Invade and Reinforce, fill it; the forecast shows what it would do, and
 * nothing reaches the plan before Give the order. Dig in and Replenish are one tap. The engine's
 * action query (`engine/actions`) answers every rule question; `proposalOrders` is the one place a
 * proposal becomes orders, read by the forecast and by Give the order alike.
 */

/** The territory a cursor is about: its place, or where its unit stands. */
export function placeOf(session: Pick<PlanningSession, "draft" | "game">): TerritoryId | undefined {
  const subject = session.draft.cursor.subject;
  if (subject === undefined) return undefined;
  return subject.kind === "place" ? subject.territoryId : session.game.state.units[subject.unitId]?.territoryId;
}

/** The faction's units in a territory: all of them, or only those that stand on the ground (aircraft fly from their own rows). */
function unitsIn(session: PlanningSession, territoryId: TerritoryId, groundOnly?: Scenario): readonly UnitState[] {
  return Object.values(session.game.state.units).filter((unit) => unit.factionId === session.factionId && unit.territoryId === territoryId
    && (groundOnly === undefined || !isAircraft(groundOnly, session.game.state, unit.id)));
}

/**
 * U-20, Revision 2: the units a place's next order applies to, the ones ticked in its card (and
 * glowing on the map). Revision 3 (item 11): none until the player ticks them (opening a place
 * unticks every unit); aircraft and generals are units like the rest, so a ticked aircraft counts too.
 */
export function placeUnitIds(session: PlanningSession): readonly UnitId[] {
  const { chosenUnitIds, subject } = session.draft.cursor;
  if (subject?.kind !== "place" || chosenUnitIds === undefined) return [];
  return unitsIn(session, subject.territoryId).map((unit) => unit.id).filter((id) => chosenUnitIds.includes(id));
}

/**
 * Note 2 of the playtest: the units already ordered into an enemy or contested place, which its
 * Invade section shows ticked. They are the ground units whose Move or Withdraw in the plan goes
 * to the place (what the combined forecast counts, `operationOn`); a unit ordered elsewhere is not
 * one. Nothing on a place the faction holds: that is Reinforce.
 */
export function pretickedIds(scenario: Scenario, session: PlanningSession, territoryId: TerritoryId): readonly UnitId[] {
  const { factionId, game: { state } } = session;
  if (groundOf(state, factionId, territoryId) === "friendly") return [];
  const ids = movesOf(session.draft.plan).flatMap((order) => {
    const unit = state.units[order.unitId];
    return order.to === territoryId && unit?.factionId === factionId && !isAircraft(scenario, state, order.unitId) ? [order.unitId] : [];
  });
  return [...new Set(ids)];
}

/** The units ticked for the next Give the order of an open invasion: those not already ordered into the place. */
export function invadeAdding(scenario: Scenario, session: PlanningSession, territoryId: TerritoryId): readonly UnitId[] {
  const { proposal } = session.draft.cursor;
  if (proposal?.action !== "invade" || proposal.subject.kind !== "place" || proposal.subject.territoryId !== territoryId) return [];
  const ordered = pretickedIds(scenario, session, territoryId);
  return proposal.unitIds.filter((id) => !ordered.includes(id));
}

/** The units an open place's Invade section shows ticked: those already ordered there (`pretickedIds`), and those ticked since for the next Give the order. */
export function invadeTicked(scenario: Scenario, session: PlanningSession, territoryId: TerritoryId): ReadonlySet<UnitId> {
  const { proposal } = session.draft.cursor;
  const adding = proposal?.action === "invade" && proposal.subject.kind === "place" && proposal.subject.territoryId === territoryId ? proposal.unitIds : [];
  return new Set([...pretickedIds(scenario, session, territoryId), ...adding]);
}

/** Revision 3 (item 11): the units Tick all ticks: every unit of the side on the ground there with no order yet (aircraft fly from their own rows). */
export function tickableUnitIds(scenario: Scenario, session: PlanningSession): readonly UnitId[] {
  const { subject } = session.draft.cursor;
  if (subject?.kind !== "place") return [];
  // Revision 4 (item 4): Tick all is No order yet's, so a unit with an order stays out of it.
  const ordered = new Set(session.draft.plan.entries.map((entry) => entry.key));
  return unitsIn(session, subject.territoryId, scenario).map((unit) => unit.id).filter((id) => !ordered.has(unitKey(id)));
}

/**
 * The units an order would apply to now, the ones the map glows: the open proposal's, or the
 * place's (`placeUnitIds`). While a place's invasion is open in its card, both: the ticks of its
 * own units and of the forces sent in.
 */
export function selectedUnitIdsOf(session: PlanningSession): readonly UnitId[] {
  const { proposal } = session.draft.cursor;
  if (proposal?.action === "invade") return [...placeUnitIds(session), ...proposal.unitIds];
  if (proposal !== undefined) return proposal.unitIds;
  return placeUnitIds(session);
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
 * own. Revision 2: an aircraft ticked in its place's card is disbanded from there, as from its own
 * card, so Disband covers every unit ticked.
 */
export function offersHere(scenario: Scenario, session: PlanningSession): readonly ActionOffer[] {
  const { subject } = session.draft.cursor;
  if (subject === undefined) return [];
  const planned = planOrders(session.draft.plan);
  const { factionId, game: { state } } = session;
  if (subject.kind === "unit") return actionsFor(scenario, state, factionId, subject, planned);
  const unitIds = placeUnitIds(session);
  const offers = actionsFor(scenario, state, factionId, { kind: "place", territoryId: subject.territoryId, unitIds }, planned);
  const ground = offers.find((offer) => offer.kind === "disband");
  // The engine's place offer covers aircraft ticked alone; ticked with ground units, they are added here.
  const aircraft = unitIds.filter((unitId) => isAircraft(scenario, state, unitId) && ground?.unitIds.includes(unitId) !== true)
    .flatMap((unitId) => actionsFor(scenario, state, factionId, { kind: "unit", unitId }, planned).filter((offer) => offer.kind === "disband"));
  if (aircraft.length === 0) return offers;
  const disband = (ground === undefined ? aircraft : [ground, ...aircraft]).reduce(joinOffers);
  return ground === undefined ? [...offers, disband] : offers.map((offer) => (offer === ground ? disband : offer));
}

/** The open proposal's target list: where a Move (an aircraft's: a rebase), a Withdraw or a mission can go (`targetsFor`); empty otherwise. */
export function proposalTargets(scenario: Scenario, session: PlanningSession): readonly TargetOffer[] {
  const { proposal } = session.draft.cursor;
  const from = placeOf(session);
  if (proposal === undefined || from === undefined) return [];
  const planned = planOrders(session.draft.plan);
  const { factionId, game: { state } } = session;
  if (proposal.action === "move" || proposal.action === "withdraw") {
    const request = { from, kind: proposal.action, unitIds: proposal.unitIds } as const;
    return remembered(session, `targets|${scenario.id}|${request.kind}|${from}|${request.unitIds.join(",")}`, () => targetsFor(scenario, state, factionId, request, planned));
  }
  const [unitId] = proposal.unitIds;
  const mission = proposalMission(proposal);
  if (mission === undefined || unitId === undefined) return [];
  return flightTargets(scenario, session, unitId, mission);
}

/**
 * The engine's reach is costly and a card asks the same question several times a render (the
 * rows, the pins, the forecast): the last answers for a plan and a state are kept. Plans and states
 * are never changed in place, so a new one asks afresh.
 */
const answers = new WeakMap<Plan, { readonly found: Map<string, unknown>; readonly state: GameState }>();

export function remembered<T>(session: PlanningSession, key: string, ask: () => T): T {
  const { plan } = session.draft;
  const { state } = session.game;
  let entry = answers.get(plan);
  if (entry?.state !== state) {
    entry = { found: new Map(), state };
    answers.set(plan, entry);
  }
  const fullKey = `${session.factionId}|${key}`;
  if (entry.found.has(fullKey)) return entry.found.get(fullKey) as T;
  const answer = ask();
  entry.found.set(fullKey, answer);
  return answer;
}

/** Invade and Reinforce: every force of the faction that can reach a place (`forcesFor`). */
export function placeForces(scenario: Scenario, session: PlanningSession, target: TerritoryId): readonly ForceOffer[] {
  return remembered(session, `forces|${scenario.id}|${target}`, () => forcesFor(scenario, session.game.state, session.factionId, target, planOrders(session.draft.plan)));
}

/** Revision 3 (item 8): what another side could bring into a place this turn (`reachableDefence`), kept as the reach is. */
export function defenderReach(scenario: Scenario, session: PlanningSession, territoryId: TerritoryId, factionId: FactionId): ReachableDefence {
  return remembered(session, `reach|${scenario.id}|${territoryId}|${factionId}`, () => reachableDefence(scenario, session.game.state, territoryId, factionId));
}

/** The forces of the open Invade or Reinforce (`placeForces`); none otherwise. */
export function proposalForces(scenario: Scenario, session: PlanningSession): readonly ForceOffer[] {
  const { proposal } = session.draft.cursor;
  if (proposal?.subject.kind !== "place" || (proposal.action !== "invade" && proposal.action !== "reinforce")) return [];
  return placeForces(scenario, session, proposal.subject.territoryId);
}

/** The territory a target names: itself, or the territory of its district. */
export function targetTerritory(scenario: Scenario, target: TargetRef): TerritoryId | undefined {
  return target.kind === "territory" ? target.territoryId : scenario.index.subTerritories.get(target.subTerritoryId)?.territoryId;
}

function sameTarget(a: TargetRef, b: TargetRef): boolean {
  return a.kind === "territory" ? b.kind === "territory" && a.territoryId === b.territoryId : b.kind === "district" && a.subTerritoryId === b.subTerritoryId;
}

/** The offer for a target in a list, if it is one. */
export function offerFor(targets: readonly TargetOffer[], target: TargetRef): TargetOffer | undefined {
  return targets.find((offer) => sameTarget(offer.target, target));
}

/** U-21: the route a Move takes to its target: the one chosen, else the best. */
export function chosenRoute(proposal: Proposal, offer: TargetOffer | undefined): RouteChoice | undefined {
  return offer?.routes[proposal.routeIndex ?? 0] ?? offer?.routes[0];
}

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

/** The best route for some units of one force to reach the target: the force's own when they are all of it, else asked again. */
export function forceRoute(scenario: Scenario, session: PlanningSession, force: ForceOffer | undefined, from: TerritoryId, unitIds: readonly UnitId[], target: TerritoryId): RouteChoice | undefined {
  if (force !== undefined && force.unitIds.length === unitIds.length && force.unitIds.every((id) => unitIds.includes(id))) return force.routes[0];
  const offers = remembered(session, `targets|${scenario.id}|move|${from}|${unitIds.join(",")}`, () => targetsFor(scenario, session.game.state, session.factionId, { from, kind: "move", unitIds }, planOrders(session.draft.plan)));
  return offerFor(offers, { kind: "territory", territoryId: target })?.routes[0];
}

function plainMoves(session: PlanningSession, from: TerritoryId, to: TerritoryId, unitIds: readonly UnitId[]): readonly MoveOrder[] {
  return unitIds.map((unitId): MoveOrder => ({ factionId: session.factionId, from, kind: "move", to, unitId }));
}

function missionAt(kind: AirMissionKind, target: TargetRef): AirMission | undefined {
  if (kind === "raid") return target.kind === "district" ? { kind, subTerritoryId: target.subTerritoryId } : undefined;
  return target.kind === "territory" ? { kind, territoryId: target.territoryId } : undefined;
}

/**
 * U-15: what the open proposal would order, read by the forecast (`operationOn`'s `extra`) and by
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
      return route === undefined ? plainMoves(session, from, target.territoryId, unitIds) : moveOrdersAlong(factionId, unitIds, route.route);
    }
    case "withdraw":
      return target?.kind !== "territory" ? [] : unitIds.map((unitId): WithdrawOrder => ({ factionId, from, kind: "withdraw", to: target.territoryId, unitId }));
    case "invade":
    case "reinforce": {
      const forces = proposalForces(scenario, session);
      // Units that got an order into the place another way since they were ticked are already sent: they keep it.
      const sent = proposal.action === "invade" ? new Set(pretickedIds(scenario, session, from)) : new Set<UnitId>();
      return [...byOrigin(session, unitIds.filter((id) => !sent.has(id)))].flatMap(([origin, ids]) => {
        const route = forceRoute(scenario, session, forces.find((force) => force.from === origin), origin, ids, from);
        return route === undefined ? plainMoves(session, origin, from, ids) : moveOrdersAlong(factionId, ids, route.route);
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
      return mission === undefined ? [] : flying(scenario, session, proposal, mission).map((unitId): AirMissionOrder => ({ factionId, kind: "air-mission", mission, unitId }));
    }
    default:
      return [];
  }
}

/** One aircraft's targets for a mission (`targetsFor`), kept as the proposal's are. */
function flightTargets(scenario: Scenario, session: PlanningSession, unitId: UnitId, mission: AirMissionKind): readonly TargetOffer[] {
  return remembered(session, `fly|${scenario.id}|${unitId}|${mission}`, () => targetsFor(scenario, session.game.state, session.factionId, { kind: "fly", mission, unitId }, planOrders(session.draft.plan)));
}

/** The most aircraft that count on Air Support over a place, less those the plan already sends there (other than these). */
function supportRoom(scenario: Scenario, session: PlanningSession, mission: AirMission, unitIds: readonly UnitId[]): number {
  const max = scenario.air?.supportMax;
  if (mission.kind !== "support" || max === undefined) return Number.POSITIVE_INFINITY;
  const already = planOrders(session.draft.plan).filter((order) => order.kind === "air-mission" && order.factionId === session.factionId && !unitIds.includes(order.unitId)
    && order.mission.kind === "support" && order.mission.territoryId === mission.territoryId).length;
  return Math.max(0, max - already);
}

/**
 * Revision 3 (item 27): the aircraft of a mission that fly it: every one ticked that can fly it to
 * the target, one order each, at most as many as count on Air Support (`supportMax`).
 */
function flying(scenario: Scenario, session: PlanningSession, proposal: Proposal, mission: AirMission): readonly UnitId[] {
  const kind = proposalMission(proposal);
  const { target } = proposal;
  if (kind === undefined || target === undefined) return [];
  const able = proposal.unitIds.filter((unitId) => offerFor(flightTargets(scenario, session, unitId, kind), target)?.availability.ok === true);
  return able.slice(0, supportRoom(scenario, session, mission, able));
}

/** How many aircraft able to fly the open mission are left out by the Air Support cap. */
function cappedOut(scenario: Scenario, session: PlanningSession, sent: number): number {
  const { proposal } = session.draft.cursor;
  const kind = proposalMission(proposal);
  const target = proposal?.target;
  if (kind !== "support" || proposal === undefined || target === undefined) return 0;
  return proposal.unitIds.filter((unitId) => offerFor(flightTargets(scenario, session, unitId, kind), target)?.availability.ok === true).length - sent;
}

/** A cursor on a subject, or on nothing. */
function cursorOn(subject: Subject | undefined): Cursor {
  return subject === undefined ? {} : { subject };
}

/** U-10: a tap opens a place's card, or an aircraft's or general's from it; undefined closes the card. Nothing planned changes (U-31). */
export function openSubject(session: PlanningSession, subject: Subject | undefined): PlanningSession {
  // Revision 3 (item 8): another side's unit opens too, to read its details; it offers no orders.
  if (subject?.kind === "unit" && session.game.state.units[subject.unitId] === undefined) return session;
  return withCursor(session, cursorOn(subject));
}

/**
 * The proposal that forces are sent by: the open Invade or Reinforce, or, on a place that offers
 * Invade with nothing open, a new invasion with no units yet (Revision 2: an enemy place's card
 * lists its invasion's forces, and the first one ticked starts it).
 */
function sendingProposal(scenario: Scenario, session: PlanningSession): Proposal | undefined {
  const { proposal, subject } = session.draft.cursor;
  if (proposal?.action === "invade" || proposal?.action === "reinforce") return proposal;
  if (proposal !== undefined || subject?.kind !== "place") return undefined;
  return offersHere(scenario, session).some((offer) => offer.kind === "invade") ? { action: "invade", subject, unitIds: [] } : undefined;
}

/** The session sending these units; an invasion left with none ends, so a tap on the map opens places again. */
function sending(scenario: Scenario, session: PlanningSession, proposal: Proposal): PlanningSession {
  if (proposal.action === "invade" && proposal.unitIds.length === 0) return withCursor(session, omit(session.draft.cursor, "proposal"));
  return fitted(scenario, session, proposal);
}

/**
 * U-20, Revision 2: a tick on a unit's row, or a tap on its icon on the map. A unit of the open
 * place joins or leaves the units its next order applies to (an open invasion of that place
 * stays; any other proposal closes, as its units have changed). A unit of a force that can reach
 * the place joins or leaves the invasion (or the open Reinforce).
 */
export function toggleUnit(scenario: Scenario, session: PlanningSession, unitId: UnitId): PlanningSession {
  const { cursor } = session.draft;
  const { proposal, subject } = cursor;
  const flip = (ids: readonly UnitId[]): readonly UnitId[] => (ids.includes(unitId) ? ids.filter((id) => id !== unitId) : [...ids, unitId]);
  if (subject?.kind !== "place") return session;
  const unit = session.game.state.units[unitId];
  if (unit?.territoryId === subject.territoryId && unit.factionId === session.factionId) {
    const kept = proposal?.action === "invade" ? cursor : omit(cursor, "proposal");
    return withCursor(session, { ...kept, chosenUnitIds: flip(placeUnitIds(session)) });
  }
  const send = placeForces(scenario, session, subject.territoryId).some((force) => force.unitIds.includes(unitId)) ? sendingProposal(scenario, session) : undefined;
  if (send === undefined) return session;
  // A unit already ordered into the place is unticked by taking its order out of that move; the move's other units stay.
  if (send.action === "invade" && pretickedIds(scenario, session, subject.territoryId).includes(unitId)) {
    const removed = removeEntries(scenario, session, [unitKey(unitId)]);
    // Removing the order closes a proposal that holds the unit too; the other units ticked since stay ticked.
    const rest = send.unitIds.filter((id) => id !== unitId);
    return rest.length === send.unitIds.length ? removed : sending(scenario, removed, { ...send, unitIds: rest });
  }
  return sending(scenario, session, { ...send, unitIds: flip(send.unitIds) });
}

/** Revision 3 (item 11): Tick all (`on`) ticks every unit on the ground there (`tickableUnitIds`); off, none of them. Any open proposal closes. */
export function chooseAllUnits(scenario: Scenario, session: PlanningSession, on: boolean): PlanningSession {
  if (session.draft.cursor.subject?.kind !== "place") return session;
  // Aircraft ticked by hand stay ticked either way: Tick all is about the units on the ground.
  const aircraft = placeUnitIds(session).filter((id) => isAircraft(scenario, session.game.state, id));
  return withCursor(session, { ...omit(session.draft.cursor, "proposal"), chosenUnitIds: [...(on ? tickableUnitIds(scenario, session) : []), ...aircraft] });
}

/** The session with this proposal, unless the moves it now makes could not all be given together (D5: trains, ports, lanes). */
function fitted(scenario: Scenario, session: PlanningSession, proposal: Proposal): PlanningSession {
  const next = withCursor(session, { ...session.draft.cursor, proposal });
  const moves = proposalOrders(scenario, next).filter((order): order is MoveOrder => order.kind === "move");
  const moving = new Set(moves.map((move) => move.unitId));
  const refusal = moves.length === 0 ? undefined : movesRefusal(scenario, session.game.state, moves, movesOf(session.draft.plan).filter((order) => !moving.has(order.unitId)));
  return refusal === undefined ? next : feedback(session, refusal);
}

/**
 * Starts an action from the open card. Refused actions say why. Move, Withdraw and each mission
 * (Patrol, Air Support, Raid, Recon) wait for their target; Invade and Reinforce for their
 * forces; Disband and Sack show their forecast; Recruit and Build open their lists. Dig in and
 * Replenish are one tap (`digIn`, `replenishHere`).
 */
export function propose(scenario: Scenario, session: PlanningSession, action: ActionKind): PlanningSession {
  const { subject } = session.draft.cursor;
  const offer = offersHere(scenario, session).find((each) => each.kind === action);
  if (subject === undefined || offer === undefined) return session;
  if (!offer.availability.ok) return feedback(session, refusedFeedback(offer.availability.refusal));
  if (action === "dig-in") return digIn(scenario, session, offer.unitIds);
  if (action === "replenish") return replenishHere(scenario, session);
  // Revision 3 (item 27): a mission is flown by every ticked aircraft that flies it; the first one's reach lists the targets.
  const unitIds = action === "invade" || action === "reinforce" ? [] : offer.unitIds;
  return withCursor(session, { ...session.draft.cursor, proposal: { action, subject, unitIds } });
}

/**
 * A row of a target list (or its pin on the map). Revision 3 (item 13): the order is given at
 * once, by the chosen route (`routeIndex`) or the best; the card returns to its subject and says
 * what was ordered, with Undo. A refused target, or an order the engine refuses, says why and
 * leaves the list open. A raid's territory with several districts asks for the district next (U-14).
 */
export function chooseTarget(scenario: Scenario, session: PlanningSession, target: TargetRef, routeIndex?: number): PlanningSession {
  const { proposal } = session.draft.cursor;
  if (proposal === undefined) return session;
  const targets = proposalTargets(scenario, session);
  const offer = offerFor(targets, target);
  const set = (chosen: TargetRef): PlanningSession => withCursor(session, { ...session.draft.cursor, proposal: { ...omit(proposal, "routeIndex"), target: chosen, ...(routeIndex === undefined ? {} : { routeIndex }) } });
  if (offer === undefined) {
    // A raid's territory: its districts are the targets.
    if (target.kind !== "territory" || proposal.action !== "raid") return session;
    const districts = targets.filter((each) => targetTerritory(scenario, each.target) === target.territoryId);
    const [only] = districts;
    if (only === undefined) return session;
    return districts.length === 1 ? chooseTarget(scenario, session, only.target) : set(target);
  }
  if (!offer.availability.ok) return feedback(session, refusedFeedback(offer.availability.refusal));
  const given = giveOrder(scenario, set(target));
  if (given.draft.plan !== session.draft.plan) return given;
  return given.draft.feedback === undefined ? session : feedback(session, given.draft.feedback);
}

/** U-21: Change route, to another of the target's routes. */
export function chooseRoute(session: PlanningSession, routeIndex: number): PlanningSession {
  const { proposal } = session.draft.cursor;
  if (proposal?.target === undefined) return session;
  return withCursor(session, { ...session.draft.cursor, proposal: { ...proposal, routeIndex } });
}

/** U-5, U6: Add or Remove a force in Invade or Reinforce (or start an invasion with it). Added, it sends every unit the offer has. */
export function toggleForce(scenario: Scenario, session: PlanningSession, from: TerritoryId): PlanningSession {
  const proposal = sendingProposal(scenario, session);
  if (proposal?.subject.kind !== "place") return session;
  const force = placeForces(scenario, session, proposal.subject.territoryId).find((each) => each.from === from);
  if (force === undefined) return session;
  if (!force.availability.ok) return feedback(session, refusedFeedback(force.availability.refusal));
  const here = proposal.unitIds.filter((id) => session.game.state.units[id]?.territoryId === from);
  // Units of this force already ordered into the place count as ticked: Remove takes their orders out of the move as well.
  const ordered = proposal.action === "invade" ? pretickedIds(scenario, session, proposal.subject.territoryId).filter((id) => force.unitIds.includes(id)) : [];
  const missing = force.unitIds.filter((id) => !here.includes(id) && !ordered.includes(id));
  // Add ticks what is not yet ticked; only when the whole force is ticked does the row take it off.
  if (missing.length > 0) return sending(scenario, session, { ...proposal, unitIds: [...proposal.unitIds, ...missing] });
  const cleared = ordered.length === 0 ? session : removeEntries(scenario, session, ordered.map(unitKey));
  return sending(scenario, cleared, { ...proposal, unitIds: proposal.unitIds.filter((id) => !here.includes(id)) });
}

/**
 * A map tap (U-10). While a target list or the forces of Invade and Reinforce are open, a tap on
 * one of them does what its row does, and any other tap leaves the proposal alone (a stray finger
 * loses no work). An invasion is assembled in its place's own card, which has no back link, so a
 * tap on another place opens that place. Otherwise it opens the place's card.
 */
export function tapTerritory(scenario: Scenario, session: PlanningSession, territoryId: TerritoryId): PlanningSession {
  const { proposal } = session.draft.cursor;
  switch (proposal?.action) {
    case "move":
    case "withdraw":
    case "patrol":
    case "support":
    case "raid":
    case "recon": {
      const hit = proposalTargets(scenario, session).find((offer) => targetTerritory(scenario, offer.target) === territoryId);
      // A raid's district already chosen there stays chosen.
      const chosen = proposal.target?.kind === "district" && targetTerritory(scenario, proposal.target) === territoryId;
      if (hit === undefined || chosen) return session;
      return chooseTarget(scenario, session, proposal.action === "raid" ? { kind: "territory", territoryId } : hit.target);
    }
    case "invade":
    case "reinforce": {
      if (proposalForces(scenario, session).some((force) => force.from === territoryId)) return toggleForce(scenario, session, territoryId);
      return proposal.action === "reinforce" || placeOf(session) === territoryId ? session : openSubject(session, { kind: "place", territoryId });
    }
    default:
      return openSubject(session, { kind: "place", territoryId });
  }
}

/**
 * Back, one step: from the forecast to its list, from a raid's districts to its territories,
 * and from a list to the card it was opened from.
 */
export function backOut(session: PlanningSession): PlanningSession {
  const { cursor } = session.draft;
  const { proposal } = cursor;
  if (proposal === undefined) return session;
  const keep = (next: Proposal): PlanningSession => withCursor(session, { ...cursor, proposal: next });
  if (proposal.target !== undefined && (proposal.action === "move" || proposal.action === "withdraw" || proposalMission(proposal) !== undefined)) return keep(omit(proposal, "target", "routeIndex"));
  return withCursor(session, omit(cursor, "proposal"));
}

/** The feedback a given order is told by. */
function givenNote(scenario: Scenario, proposal: Proposal, orders: readonly Order[]): Extract<Feedback, { readonly code: "order-given" }> {
  const target = proposal.target === undefined ? undefined : targetTerritory(scenario, proposal.target);
  const territoryId = proposal.action === "invade" || proposal.action === "reinforce" ? (proposal.subject.kind === "place" ? proposal.subject.territoryId : undefined) : target;
  const order = proposal.action === "withdraw" || proposal.action === "sack" ? proposal.action : proposalMission(proposal) !== undefined ? "air-mission" : "move";
  return { code: "order-given", order, territoryId, unitIds: orders.flatMap((each) => ("unitId" in each ? [each.unitId] : [])) };
}

/**
 * U-15: Give the order. The proposal's orders (`proposalOrders`) are checked by the engine and
 * replace the units' other orders; one refusal gives nothing and says why. The card returns to
 * its subject, which now shows the order with Remove.
 */
export function giveOrder(scenario: Scenario, session: PlanningSession): PlanningSession {
  const { cursor, plan } = session.draft;
  const { proposal } = cursor;
  const orders = proposalOrders(scenario, session);
  if (proposal === undefined) return session;
  if (orders.length === 0) {
    const why = emptyRefusal(scenario, session, proposal);
    return why === undefined ? session : feedback(session, why);
  }
  const back: Cursor = cursorOn(proposal.subject);
  if (proposal.action === "disband") {
    const done = planDisband(scenario, session, orders.flatMap((order) => (order.kind === "disband" ? [order.unitId] : [])));
    return done.draft.plan === plan ? done : withCursor(done, back, done.draft.feedback);
  }
  const moves = orders.filter((order): order is MoveOrder => order.kind === "move");
  const moving = new Set(moves.map((move) => move.unitId));
  const refusal = moves.length > 0
    ? movesRefusal(scenario, session.game.state, moves, movesOf(plan).filter((order) => !moving.has(order.unitId)))
    : orders.map((order) => validateOrder(scenario, session.game.state, order)).flatMap((verdict) => (verdict.ok ? [] : [refusedFeedback(verdict.refusal)]))[0];
  if (refusal !== undefined) return feedback(session, refusal);
  const note = givenNote(scenario, proposal, orders);
  const max = scenario.air?.supportMax;
  const next = withOrders(plan, orders);
  // Revision 3 (item 13): Undo puts back exactly what these units had before (`dropUndo`).
  const keys = [...new Set(orders.flatMap((order) => ("unitId" in order ? [unitKey(order.unitId)] : [])))];
  const undo = { before: entriesFor(plan, keys), given: entriesFor(next, keys) };
  return withPlan(session, next, back, { ...note, ...(max !== undefined && cappedOut(scenario, session, orders.length) > 0 ? { capped: max } : {}), undo });
}

/**
 * Why a complete proposal gives no order: for a mission whose target no ticked aircraft can fly
 * to, the engine's reason for the first of them, or the Air Support cap when it is reached.
 */
function emptyRefusal(scenario: Scenario, session: PlanningSession, proposal: Proposal): Feedback | undefined {
  const kind = proposalMission(proposal);
  const mission = kind === undefined || proposal.target === undefined ? undefined : missionAt(kind, proposal.target);
  if (mission === undefined) return undefined;
  for (const unitId of proposal.unitIds) {
    const verdict = validateOrder(scenario, session.game.state, { factionId: session.factionId, kind: "air-mission", mission, unitId });
    if (!verdict.ok) return refusedFeedback(verdict.refusal);
  }
  const max = scenario.air?.supportMax;
  return max === undefined ? undefined : refusedFeedback({ code: "support-full", max });
}

/** O1, O5, U-16: Dig in, one tap. The units that can entrench lose their other orders; there is no Hold order. */
export function digIn(scenario: Scenario, session: PlanningSession, unitIds: readonly UnitId[]): PlanningSession {
  const territoryId = placeOf(session);
  if (territoryId === undefined) return session;
  const offer = actionsFor(scenario, session.game.state, session.factionId, { kind: "place", territoryId, unitIds }, planOrders(session.draft.plan)).find((each) => each.kind === "dig-in");
  if (offer === undefined || offer.unitIds.length === 0) return session;
  if (!offer.availability.ok) return feedback(session, refusedFeedback(offer.availability.refusal));
  const staying = new Set(offer.unitIds);
  const keys = session.draft.plan.entries.flatMap(({ key, order }) => ("unitId" in order && staying.has(order.unitId) && order.kind !== "sack" && order.kind !== "air-mission" ? [key] : []));
  return withPlan(session, removeKeys(session.draft.plan, keys), cursorOn(session.draft.cursor.subject), { code: "stay-planned", order: "entrench", units: staying.size });
}

/** R5, U12: Replenish, one tap, for the place's units the engine offers it to (those the money left pays for). */
export function replenishHere(scenario: Scenario, session: PlanningSession): PlanningSession {
  const offer = offersHere(scenario, session).find((each) => each.kind === "replenish");
  if (offer === undefined || offer.unitIds.length === 0) return session;
  if (!offer.availability.ok) return feedback(session, refusedFeedback(offer.availability.refusal));
  const entries = offer.unitIds.map((unitId) => ({ factionId: session.factionId, kind: "replenish" as const, unitId }));
  const plan = withOrders(removeKeys(session.draft.plan, offer.unitIds.map(unitKey)), entries);
  return withPlan(session, plan, cursorOn(session.draft.cursor.subject), { code: "replenish-planned", units: entries.length });
}
