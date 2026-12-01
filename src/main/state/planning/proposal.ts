import {
  type ActionKind,
  type ActionOffer,
  actionsFor,
  type ForceOffer,
  forcesFor,
  moveOrdersAlong,
  type RouteChoice,
  type TargetOffer,
  type TargetRef,
  targetsFor
} from "../../engine/actions";
import type { AirMission, AirMissionKind, GameState, MoveOrder, Order, Scenario, TerritoryId, UnitId, UnitState, WithdrawOrder } from "../../engine/types";
import { validateOrder } from "../../engine/validation";
import { type Feedback, refusedFeedback } from "../../presentation/feedback";
import { isAircraft } from "./air";
import { omit } from "./cursor";
import { planDisband } from "./disband";
import { feedback, type PlanningSession, withCursor, withPlan } from "./draft";
import { movesRefusal } from "./orders";
import { type Cursor, movesOf, type Plan, planOrders, type Proposal, removeKeys, type Subject, unitKey, unitsOrdered, withOrders } from "./plan";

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

/** The faction's units in a territory that stand on the ground (aircraft fly from their own card). */
function groundUnitsIn(session: PlanningSession, territoryId: TerritoryId, scenario?: Scenario): readonly UnitState[] {
  return Object.values(session.game.state.units).filter((unit) => unit.factionId === session.factionId && unit.territoryId === territoryId
    && (scenario === undefined || !isAircraft(scenario, session.game.state, unit.id)));
}

/**
 * U-20: the units a place's actions apply to. Those chosen, once Choose units is opened; else every
 * unit there without an order (Move, Withdraw, Replenish or Disband), or all of them when each has one.
 */
export function placeUnitIds(session: PlanningSession, scenario?: Scenario): readonly UnitId[] {
  const { chosenUnitIds, subject } = session.draft.cursor;
  if (subject?.kind !== "place") return [];
  const own = groundUnitsIn(session, subject.territoryId, scenario).map((unit) => unit.id);
  if (chosenUnitIds !== undefined) return own.filter((id) => chosenUnitIds.includes(id));
  const ordered = unitsOrdered(session.draft.plan, "move", "withdraw", "replenish", "disband");
  const free = own.filter((id) => !ordered.has(id));
  return free.length > 0 ? free : own;
}

/** The units an order would apply to now: the open proposal's, or the place's (`placeUnitIds`). */
export function selectedUnitIdsOf(session: PlanningSession, scenario?: Scenario): readonly UnitId[] {
  const { proposal } = session.draft.cursor;
  if (proposal !== undefined) return proposal.unitIds;
  return placeUnitIds(session, scenario);
}

/** What the open subject offers (`actionsFor`): a place's actions for `placeUnitIds`, or a unit's own. */
export function offersHere(scenario: Scenario, session: PlanningSession): readonly ActionOffer[] {
  const { subject } = session.draft.cursor;
  if (subject === undefined) return [];
  const planned = planOrders(session.draft.plan);
  const { factionId, game: { state } } = session;
  if (subject.kind === "unit") return actionsFor(scenario, state, factionId, subject, planned);
  return actionsFor(scenario, state, factionId, { kind: "place", territoryId: subject.territoryId, unitIds: placeUnitIds(session, scenario) }, planned);
}

/** The open proposal's target list: where a Move, Withdraw or Fly can go (`targetsFor`); empty otherwise. */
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
  if (proposal.action !== "fly" || proposal.mission === undefined || unitId === undefined) return [];
  const { mission } = proposal;
  return remembered(session, `fly|${scenario.id}|${unitId}|${mission}`, () => targetsFor(scenario, state, factionId, { kind: "fly", mission, unitId }, planned));
}

/**
 * The engine's reach is costly and a card asks the same question several times a render (the
 * rows, the pins, the forecast): the last answers for a plan and a state are kept. Plans and states
 * are never changed in place, so a new one asks afresh.
 */
const answers = new WeakMap<Plan, { readonly found: Map<string, unknown>; readonly state: GameState }>();

function remembered<T>(session: PlanningSession, key: string, ask: () => T): T {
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

/** Invade and Reinforce: every force of the faction that can reach the proposal's place (`forcesFor`). */
export function proposalForces(scenario: Scenario, session: PlanningSession): readonly ForceOffer[] {
  const { proposal } = session.draft.cursor;
  if (proposal?.subject.kind !== "place" || (proposal.action !== "invade" && proposal.action !== "reinforce")) return [];
  const target = proposal.subject.territoryId;
  return remembered(session, `forces|${scenario.id}|${target}`, () => forcesFor(scenario, session.game.state, session.factionId, target, planOrders(session.draft.plan)));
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

function missionOf(kind: AirMissionKind, target: TargetRef): AirMission | undefined {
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
      return [...byOrigin(session, unitIds)].flatMap(([origin, ids]) => {
        const route = forceRoute(scenario, session, forces.find((force) => force.from === origin), origin, ids, from);
        return route === undefined ? plainMoves(session, origin, from, ids) : moveOrdersAlong(factionId, ids, route.route);
      });
    }
    case "disband":
      return unitIds.map((unitId) => ({ factionId, kind: "disband", unitId }) as const);
    case "sack":
      return unitIds.map((unitId) => ({ factionId, kind: "sack", unitId }) as const);
    case "fly": {
      const [unitId] = unitIds;
      const mission = proposal.mission === undefined || target === undefined ? undefined : missionOf(proposal.mission, target);
      return mission === undefined || unitId === undefined ? [] : [{ factionId, kind: "air-mission", mission, unitId }];
    }
    default:
      return [];
  }
}

/** A cursor on a subject, or on nothing. */
function cursorOn(subject: Subject | undefined): Cursor {
  return subject === undefined ? {} : { subject };
}

/** U-10: a tap opens a place's card, or an aircraft's or general's from it; undefined closes the card. Nothing planned changes (U-31). */
export function openSubject(session: PlanningSession, subject: Subject | undefined): PlanningSession {
  if (subject?.kind === "unit" && session.game.state.units[subject.unitId]?.factionId !== session.factionId) return session;
  return withCursor(session, cursorOn(subject));
}

/** U-20: Choose units. Toggles a unit of the place's own, or of a force while Invade or Reinforce is open. */
export function toggleUnit(scenario: Scenario, session: PlanningSession, unitId: UnitId): PlanningSession {
  const { cursor } = session.draft;
  const { proposal } = cursor;
  const flip = (ids: readonly UnitId[]): readonly UnitId[] => (ids.includes(unitId) ? ids.filter((id) => id !== unitId) : [...ids, unitId]);
  if (proposal?.action === "invade" || proposal?.action === "reinforce") {
    const force = proposalForces(scenario, session).find((each) => each.unitIds.includes(unitId));
    if (force === undefined) return session;
    return fitted(scenario, session, { ...proposal, unitIds: flip(proposal.unitIds) });
  }
  if (cursor.subject?.kind !== "place" || session.game.state.units[unitId]?.territoryId !== cursor.subject.territoryId) return session;
  return withCursor(session, { ...omit(cursor, "proposal"), chosenUnitIds: flip(placeUnitIds(session, scenario)) });
}

/** Choose units' "All": back to the place's default units. */
export function chooseAllUnits(session: PlanningSession): PlanningSession {
  return withCursor(session, omit(session.draft.cursor, "chosenUnitIds", "proposal"));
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
 * Starts an action from the open card. Refused actions say why. Move, Withdraw and Fly wait for
 * their target; Invade and Reinforce for their forces; Disband and Sack show their forecast;
 * Recruit and Build open their lists. Dig in and Replenish are one tap (`digIn`, `replenishHere`).
 */
export function propose(scenario: Scenario, session: PlanningSession, action: ActionKind): PlanningSession {
  const { subject } = session.draft.cursor;
  const offer = offersHere(scenario, session).find((each) => each.kind === action);
  if (subject === undefined || offer === undefined) return session;
  if (!offer.availability.ok) return feedback(session, refusedFeedback(offer.availability.refusal));
  if (action === "dig-in") return digIn(scenario, session, offer.unitIds);
  if (action === "replenish") return replenishHere(scenario, session);
  const unitIds = action === "invade" || action === "reinforce" ? [] : offer.unitIds;
  return withCursor(session, { ...session.draft.cursor, proposal: { action, subject, unitIds } });
}

/** U2: the mission a Fly proposal flies; its target is chosen next. */
export function chooseMission(session: PlanningSession, mission: AirMissionKind): PlanningSession {
  const { proposal } = session.draft.cursor;
  if (proposal?.action !== "fly") return session;
  return withCursor(session, { ...session.draft.cursor, proposal: { ...omit(proposal, "target", "routeIndex"), mission } });
}

/**
 * A row of a target list (or its pin on the map): the forecast opens for it. A refused target
 * says why. A raid's territory with several districts asks for the district next (U-14).
 */
export function chooseTarget(scenario: Scenario, session: PlanningSession, target: TargetRef): PlanningSession {
  const { proposal } = session.draft.cursor;
  if (proposal === undefined) return session;
  const targets = proposalTargets(scenario, session);
  const offer = offerFor(targets, target);
  const set = (chosen: TargetRef): PlanningSession => withCursor(session, { ...session.draft.cursor, proposal: { ...omit(proposal, "routeIndex"), target: chosen } });
  if (offer === undefined) {
    // A raid's territory: its districts are the targets.
    if (target.kind !== "territory" || proposal.mission !== "raid") return session;
    const districts = targets.filter((each) => targetTerritory(scenario, each.target) === target.territoryId);
    const [only] = districts;
    if (only === undefined) return session;
    return districts.length === 1 ? chooseTarget(scenario, session, only.target) : set(target);
  }
  if (!offer.availability.ok) return feedback(session, refusedFeedback(offer.availability.refusal));
  return set(target);
}

/** U-21: Change route, to another of the target's routes. */
export function chooseRoute(session: PlanningSession, routeIndex: number): PlanningSession {
  const { proposal } = session.draft.cursor;
  if (proposal?.target === undefined) return session;
  return withCursor(session, { ...session.draft.cursor, proposal: { ...proposal, routeIndex } });
}

/** U-5, U6: Add or Remove a force in Invade or Reinforce. Added, it sends every unit the offer has. */
export function toggleForce(scenario: Scenario, session: PlanningSession, from: TerritoryId): PlanningSession {
  const { proposal } = session.draft.cursor;
  if (proposal === undefined) return session;
  const force = proposalForces(scenario, session).find((each) => each.from === from);
  if (force === undefined) return session;
  if (!force.availability.ok) return feedback(session, refusedFeedback(force.availability.refusal));
  const here = proposal.unitIds.filter((id) => session.game.state.units[id]?.territoryId === from);
  const unitIds = here.length > 0 ? proposal.unitIds.filter((id) => !here.includes(id)) : [...proposal.unitIds, ...force.unitIds];
  return fitted(scenario, session, { ...proposal, unitIds });
}

/**
 * A map tap (U-10). While a target list or the forces of Invade and Reinforce are open, a tap on
 * one of them does what its row does, and any other tap leaves the proposal alone (a stray finger
 * loses no work). Otherwise it opens the place's card.
 */
export function tapTerritory(scenario: Scenario, session: PlanningSession, territoryId: TerritoryId): PlanningSession {
  const { proposal } = session.draft.cursor;
  switch (proposal?.action) {
    case "move":
    case "withdraw":
    case "fly": {
      const hit = proposalTargets(scenario, session).find((offer) => targetTerritory(scenario, offer.target) === territoryId);
      // A raid's district already chosen there stays chosen.
      const chosen = proposal.target?.kind === "district" && targetTerritory(scenario, proposal.target) === territoryId;
      if (hit === undefined || chosen) return session;
      return chooseTarget(scenario, session, proposal.mission === "raid" ? { kind: "territory", territoryId } : hit.target);
    }
    case "invade":
    case "reinforce":
      return proposalForces(scenario, session).some((force) => force.from === territoryId) ? toggleForce(scenario, session, territoryId) : session;
    default:
      return openSubject(session, { kind: "place", territoryId });
  }
}

/**
 * Back, one step: from the forecast to its list, from a raid's districts to its territories,
 * from the target list to the missions, and from a list to the card it was opened from.
 */
export function backOut(session: PlanningSession): PlanningSession {
  const { cursor } = session.draft;
  const { proposal } = cursor;
  if (proposal === undefined) return session;
  const keep = (next: Proposal): PlanningSession => withCursor(session, { ...cursor, proposal: next });
  if (proposal.target !== undefined && (proposal.action === "move" || proposal.action === "withdraw" || proposal.action === "fly")) return keep(omit(proposal, "target", "routeIndex"));
  if (proposal.action === "fly" && proposal.mission !== undefined) return keep(omit(proposal, "mission"));
  return withCursor(session, omit(cursor, "proposal"));
}

/** The feedback a given order is told by. */
function givenNote(scenario: Scenario, proposal: Proposal, orders: readonly Order[]): Feedback {
  const target = proposal.target === undefined ? undefined : targetTerritory(scenario, proposal.target);
  const territoryId = proposal.action === "invade" || proposal.action === "reinforce" ? (proposal.subject.kind === "place" ? proposal.subject.territoryId : undefined) : target;
  const order = proposal.action === "withdraw" || proposal.action === "sack" ? proposal.action : proposal.action === "fly" ? "air-mission" : "move";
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
  if (proposal === undefined || orders.length === 0) return session;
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
  return withPlan(session, withOrders(plan, orders), back, givenNote(scenario, proposal, orders));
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
