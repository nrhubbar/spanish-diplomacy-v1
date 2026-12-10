import type { ActionKind, TargetRef } from "../../engine/actions";
import type { MoveOrder, Scenario, TerritoryId, UnitId } from "../../engine/types";
import { refusedFeedback } from "../../presentation/orders/feedback";
import { isAircraft } from "./air";
import { removeEntries } from "./builds";
import { cursorOn, omit } from "./cursor";
import { feedback, type PlanningSession, withCursor } from "./draft";
import { digIn, giveOrder, replenishHere } from "./give";
import { offerFor, offersHere, placeForces, proposalForces, proposalTargets, targetTerritory } from "./offers";
import { movesRefusal } from "./orders";
import { movesOf, type Proposal, proposalMission, type Subject, unitKey } from "./plan";
import { proposalOrders } from "./proposalOrders";
import { placeOf, placeUnitIds, pretickedIds, tickableUnitIds } from "./ticks";

/**
 * The three patterns as transitions of the cursor. A tap opens a subject's card (a place, or an
 * aircraft or general in it); an action starts a proposal; a target list, or the forces of Invade
 * and Reinforce, fill it; the forecast shows what it would do (`proposalOrders.ts`), and nothing
 * reaches the plan before Give the order (`give.ts`). The engine's action query
 * (`engine/actions`, through `offers.ts`) answers every rule question.
 */

/** A tap opens a place's card, or an aircraft's or general's from it; undefined closes the card. Nothing planned changes. */
export function openSubject(session: PlanningSession, subject: Subject | undefined): PlanningSession {
  // Another side's unit opens too, to read its details; it offers no orders.
  if (subject?.kind === "unit" && session.game.state.units[subject.unitId] === undefined) return session;
  return withCursor(session, cursorOn(subject));
}

/**
 * The proposal that forces are sent by: the open Invade or Reinforce, or, on a place that offers
 * Invade with nothing open, a new invasion with no units yet (an enemy place's card
 * lists its invasion's forces, and the first one ticked starts it).
 */
function sendingProposal(scenario: Scenario, session: PlanningSession): Proposal | undefined {
  const { proposal, subject } = session.draft.cursor;
  if (proposal?.action === "invade" || proposal?.action === "reinforce") return proposal;
  if (proposal !== undefined || subject?.kind !== "place") return undefined;
  return offersHere(scenario, session).some((offer) => offer.kind === "invade")
    ? { action: "invade", subject, unitIds: [] }
    : undefined;
}

/** The session sending these units; an invasion left with none ends, so a tap on the map opens places again. */
function sending(scenario: Scenario, session: PlanningSession, proposal: Proposal): PlanningSession {
  if (proposal.action === "invade" && proposal.unitIds.length === 0)
    return withCursor(session, omit(session.draft.cursor, "proposal"));
  return fitted(scenario, session, proposal);
}

/**
 * A tick on a unit's row, or a tap on its icon on the map. A unit of the open
 * place joins or leaves the units its next order applies to (an open invasion of that place
 * stays; any other proposal closes, as its units have changed). A unit of a force that can reach
 * the place joins or leaves the invasion (or the open Reinforce).
 */
export function toggleUnit(scenario: Scenario, session: PlanningSession, unitId: UnitId): PlanningSession {
  const { cursor } = session.draft;
  const { proposal, subject } = cursor;
  const flip = (ids: readonly UnitId[]): readonly UnitId[] =>
    ids.includes(unitId) ? ids.filter((id) => id !== unitId) : [...ids, unitId];
  if (subject?.kind !== "place") return session;
  const unit = session.game.state.units[unitId];
  if (unit?.territoryId === subject.territoryId && unit.factionId === session.factionId) {
    const kept = proposal?.action === "invade" ? cursor : omit(cursor, "proposal");
    return withCursor(session, { ...kept, chosenUnitIds: flip(placeUnitIds(session)) });
  }
  const send = placeForces(scenario, session, subject.territoryId).some((force) => force.unitIds.includes(unitId))
    ? sendingProposal(scenario, session)
    : undefined;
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

/** Tick all (`on`) ticks every unit on the ground there (`tickableUnitIds`); off, none of them. Any open proposal closes. */
export function chooseAllUnits(scenario: Scenario, session: PlanningSession, on: boolean): PlanningSession {
  if (session.draft.cursor.subject?.kind !== "place") return session;
  // Aircraft ticked by hand stay ticked either way: Tick all is about the units on the ground.
  const aircraft = placeUnitIds(session).filter((id) => isAircraft(scenario, session.game.state, id));
  return withCursor(session, {
    ...omit(session.draft.cursor, "proposal"),
    chosenUnitIds: [...(on ? tickableUnitIds(scenario, session) : []), ...aircraft]
  });
}

/** The session with this proposal, unless the moves it now makes could not all be given together (trains, ports, lanes). */
function fitted(scenario: Scenario, session: PlanningSession, proposal: Proposal): PlanningSession {
  const next = withCursor(session, { ...session.draft.cursor, proposal });
  const moves = proposalOrders(scenario, next).filter((order): order is MoveOrder => order.kind === "move");
  const moving = new Set(moves.map((move) => move.unitId));
  const refusal =
    moves.length === 0
      ? undefined
      : movesRefusal(
          scenario,
          session.game.state,
          moves,
          movesOf(session.draft.plan).filter((order) => !moving.has(order.unitId))
        );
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
  // A mission is flown by every ticked aircraft that flies it; the first one's reach lists the targets.
  const unitIds = action === "invade" || action === "reinforce" ? [] : offer.unitIds;
  return withCursor(session, { ...session.draft.cursor, proposal: { action, subject, unitIds } });
}

/**
 * A row of a target list (or its pin on the map). The order is given at
 * once, by the chosen route (`routeIndex`) or the best; the card returns to its subject and says
 * what was ordered, with Undo. A refused target, or an order the engine refuses, says why and
 * leaves the list open. A raid's territory with several districts asks for the district next.
 */
export function chooseTarget(
  scenario: Scenario,
  session: PlanningSession,
  target: TargetRef,
  routeIndex?: number
): PlanningSession {
  const { proposal } = session.draft.cursor;
  if (proposal === undefined) return session;
  const targets = proposalTargets(scenario, session);
  const offer = offerFor(targets, target);
  const set = (chosen: TargetRef): PlanningSession =>
    withCursor(session, {
      ...session.draft.cursor,
      proposal: { ...omit(proposal, "routeIndex"), target: chosen, ...(routeIndex === undefined ? {} : { routeIndex }) }
    });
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

/** Change route, to another of the target's routes. */
export function chooseRoute(session: PlanningSession, routeIndex: number): PlanningSession {
  const { proposal } = session.draft.cursor;
  if (proposal?.target === undefined) return session;
  return withCursor(session, { ...session.draft.cursor, proposal: { ...proposal, routeIndex } });
}

/** Add or Remove a force in Invade or Reinforce (or start an invasion with it). Added, it sends every unit the offer has. */
export function toggleForce(scenario: Scenario, session: PlanningSession, from: TerritoryId): PlanningSession {
  const proposal = sendingProposal(scenario, session);
  if (proposal?.subject.kind !== "place") return session;
  const force = placeForces(scenario, session, proposal.subject.territoryId).find((each) => each.from === from);
  if (force === undefined) return session;
  if (!force.availability.ok) return feedback(session, refusedFeedback(force.availability.refusal));
  const here = proposal.unitIds.filter((id) => session.game.state.units[id]?.territoryId === from);
  // Units of this force already ordered into the place count as ticked: Remove takes their orders out of the move as well.
  const ordered =
    proposal.action === "invade"
      ? pretickedIds(scenario, session, proposal.subject.territoryId).filter((id) => force.unitIds.includes(id))
      : [];
  const missing = force.unitIds.filter((id) => !here.includes(id) && !ordered.includes(id));
  // Add ticks what is not yet ticked; only when the whole force is ticked does the row take it off.
  if (missing.length > 0)
    return sending(scenario, session, { ...proposal, unitIds: [...proposal.unitIds, ...missing] });
  const cleared = ordered.length === 0 ? session : removeEntries(scenario, session, ordered.map(unitKey));
  return sending(scenario, cleared, { ...proposal, unitIds: proposal.unitIds.filter((id) => !here.includes(id)) });
}

/**
 * A map tap. While a target list or the forces of Invade and Reinforce are open, a tap on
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
      const hit = proposalTargets(scenario, session).find(
        (offer) => targetTerritory(scenario, offer.target) === territoryId
      );
      // A raid's district already chosen there stays chosen.
      const chosen = proposal.target?.kind === "district" && targetTerritory(scenario, proposal.target) === territoryId;
      if (hit === undefined || chosen) return session;
      return chooseTarget(
        scenario,
        session,
        proposal.action === "raid" ? { kind: "territory", territoryId } : hit.target
      );
    }
    case "invade":
    case "reinforce": {
      if (proposalForces(scenario, session).some((force) => force.from === territoryId))
        return toggleForce(scenario, session, territoryId);
      return proposal.action === "reinforce" || placeOf(session) === territoryId
        ? session
        : openSubject(session, { kind: "place", territoryId });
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
  if (
    proposal.target !== undefined &&
    (proposal.action === "move" || proposal.action === "withdraw" || proposalMission(proposal) !== undefined)
  )
    return keep(omit(proposal, "target", "routeIndex"));
  return withCursor(session, omit(cursor, "proposal"));
}
