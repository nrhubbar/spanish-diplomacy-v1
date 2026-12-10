import { actionsFor } from "../../engine/actions";
import type { MoveOrder, Order, Scenario, UnitId } from "../../engine/types";
import { validateOrder } from "../../engine/validation";
import { type Feedback, refusedFeedback } from "../../presentation/orders/feedback";
import { cursorOn } from "./cursor";
import { planDisband } from "./disband";
import { feedback, type PlanningSession, withCursor, withPlan } from "./draft";
import { entriesFor } from "./dropUndo";
import { movesRefusal } from "./orders";
import { offersHere, targetTerritory } from "./offers";
import {
  type Cursor,
  movesOf,
  planOrders,
  type Proposal,
  proposalMission,
  removeKeys,
  unitKey,
  withOrders
} from "./plan";
import { cappedOut, missionAt, proposalOrders } from "./proposalOrders";
import { placeOf } from "./ticks";

/**
 * The transitions that put orders in the plan: Give the order for the open proposal, and the
 * one-tap orders (Dig in, Replenish). Each says what was given, or why nothing was.
 */

/** The feedback a given order is told by. */
function givenNote(
  scenario: Scenario,
  proposal: Proposal,
  orders: readonly Order[]
): Extract<Feedback, { readonly code: "order-given" }> {
  const target = proposal.target === undefined ? undefined : targetTerritory(scenario, proposal.target);
  const territoryId =
    proposal.action === "invade" || proposal.action === "reinforce"
      ? proposal.subject.kind === "place"
        ? proposal.subject.territoryId
        : undefined
      : target;
  const order =
    proposal.action === "withdraw" || proposal.action === "sack"
      ? proposal.action
      : proposalMission(proposal) !== undefined
        ? "air-mission"
        : "move";
  return {
    code: "order-given",
    order,
    territoryId,
    unitIds: orders.flatMap((each) => ("unitId" in each ? [each.unitId] : []))
  };
}

/**
 * Give the order. The proposal's orders (`proposalOrders`) are checked by the engine and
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
    const done = planDisband(
      scenario,
      session,
      orders.flatMap((order) => (order.kind === "disband" ? [order.unitId] : []))
    );
    return done.draft.plan === plan ? done : withCursor(done, back, done.draft.feedback);
  }
  const moves = orders.filter((order): order is MoveOrder => order.kind === "move");
  const moving = new Set(moves.map((move) => move.unitId));
  const refusal =
    moves.length > 0
      ? movesRefusal(
          scenario,
          session.game.state,
          moves,
          movesOf(plan).filter((order) => !moving.has(order.unitId))
        )
      : orders
          .map((order) => validateOrder(scenario, session.game.state, order))
          .flatMap((verdict) => (verdict.ok ? [] : [refusedFeedback(verdict.refusal)]))[0];
  if (refusal !== undefined) return feedback(session, refusal);
  const note = givenNote(scenario, proposal, orders);
  const max = scenario.air?.supportMax;
  const next = withOrders(plan, orders);
  // Undo puts back exactly what these units had before (`dropUndo`).
  const keys = [...new Set(orders.flatMap((order) => ("unitId" in order ? [unitKey(order.unitId)] : [])))];
  const undo = { before: entriesFor(plan, keys), given: entriesFor(next, keys) };
  return withPlan(session, next, back, {
    ...note,
    ...(max !== undefined && cappedOut(scenario, session, orders.length) > 0 ? { capped: max } : {}),
    undo
  });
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
    const verdict = validateOrder(scenario, session.game.state, {
      factionId: session.factionId,
      kind: "air-mission",
      mission,
      unitId
    });
    if (!verdict.ok) return refusedFeedback(verdict.refusal);
  }
  const max = scenario.air?.supportMax;
  return max === undefined ? undefined : refusedFeedback({ code: "support-full", max });
}

/** Dig in, one tap. The units that can entrench lose their other orders; there is no Hold order. */
export function digIn(scenario: Scenario, session: PlanningSession, unitIds: readonly UnitId[]): PlanningSession {
  const territoryId = placeOf(session);
  if (territoryId === undefined) return session;
  const offer = actionsFor(
    scenario,
    session.game.state,
    session.factionId,
    { kind: "place", territoryId, unitIds },
    planOrders(session.draft.plan)
  ).find((each) => each.kind === "dig-in");
  if (offer === undefined || offer.unitIds.length === 0) return session;
  if (!offer.availability.ok) return feedback(session, refusedFeedback(offer.availability.refusal));
  const staying = new Set(offer.unitIds);
  const keys = session.draft.plan.entries.flatMap(({ key, order }) =>
    "unitId" in order && staying.has(order.unitId) && order.kind !== "sack" && order.kind !== "air-mission" ? [key] : []
  );
  return withPlan(session, removeKeys(session.draft.plan, keys), cursorOn(session.draft.cursor.subject), {
    code: "stay-planned",
    order: "entrench",
    units: staying.size
  });
}

/** Replenish, one tap, for the place's units the engine offers it to (those the money left pays for). */
export function replenishHere(scenario: Scenario, session: PlanningSession): PlanningSession {
  const offer = offersHere(scenario, session).find((each) => each.kind === "replenish");
  if (offer === undefined || offer.unitIds.length === 0) return session;
  if (!offer.availability.ok) return feedback(session, refusedFeedback(offer.availability.refusal));
  const entries = offer.unitIds.map((unitId) => ({ factionId: session.factionId, kind: "replenish" as const, unitId }));
  const plan = withOrders(removeKeys(session.draft.plan, offer.unitIds.map(unitKey)), entries);
  return withPlan(session, plan, cursorOn(session.draft.cursor.subject), {
    code: "replenish-planned",
    units: entries.length
  });
}
