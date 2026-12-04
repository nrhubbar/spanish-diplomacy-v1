import { wouldBreach } from "../../engine/diplomacy/breach";
import type { Breach, Scenario } from "../../engine/types";
import { type PlanningSession } from "./draft";
import { planOrders } from "./plan";

/**
 * The breach warning (Milestone 5): every change to the plan passes through `inPlanning`, which
 * asks here. An order that would break a promise the plan did not already break is not added: the
 * session keeps the plan as it was and holds the new one in `draft.breach`, for the screen to
 * offer ("Give the order anyway?"). The engine's own reading (`wouldBreach`) decides, so the
 * warning and the report cannot disagree. It is asked only when the plan itself changed, and is
 * kept per board by the engine, so a tap costs one reading of the new orders.
 */

const keyOf = (breach: Breach): string => `${breach.kind}|${breach.ref}|${[...breach.against].sort().join(",")}`;

/** The session after a change: the change itself, or the old plan with the change held, when the change breaks a promise newly. */
export function guardBreaches(scenario: Scenario, before: PlanningSession, after: PlanningSession): PlanningSession {
  if (scenario.diplomacy === undefined || after.draft.plan === before.draft.plan) return after;
  const { factionId, game } = after;
  const now = wouldBreach(game.state, scenario, factionId, planOrders(after.draft.plan));
  if (now.length === 0) return after;
  const already = new Set(wouldBreach(game.state, scenario, factionId, planOrders(before.draft.plan)).map(keyOf));
  const fresh = now.filter((breach) => !already.has(keyOf(breach)));
  if (fresh.length === 0) return after;
  return { ...before, draft: { ...before.draft, breach: { breaches: fresh, held: after.draft } } };
}

/** The held order given anyway: the plan as it would have been. */
export function giveHeldOrder(session: PlanningSession): PlanningSession {
  const held = session.draft.breach?.held;
  return held === undefined ? session : { ...session, draft: held };
}

/** The held order dropped: the plan stays as it was. */
export function dropHeldOrder(session: PlanningSession): PlanningSession {
  if (session.draft.breach === undefined) return session;
  const { cursor, feedback, plan } = session.draft;
  return { ...session, draft: { cursor, ...(feedback === undefined ? {} : { feedback }), plan } };
}
