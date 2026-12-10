import type { Feedback } from "../../presentation/orders/feedback";
import type { Session } from "../session";
import type { Cursor, Plan } from "./plan";

export type PlanningSession = Extract<Session, { readonly phase: "planning" }>;

/**
 * The planning session's draft, changed only through these. Every rule question is
 * answered by the engine (`engine/actions`); the transitions only move the cursor, change the
 * plan, and say what happened.
 */

/** The session with this cursor, and what to say about it (nothing, unless `note` is given). */
export function withCursor(session: PlanningSession, cursor: Cursor, note?: Feedback): PlanningSession {
  return { ...session, draft: { cursor, plan: session.draft.plan, ...(note === undefined ? {} : { feedback: note }) } };
}

/** The session with this plan and cursor, and what to say about it (nothing, unless `note` is given). */
export function withPlan(
  session: PlanningSession,
  plan: Plan,
  cursor: Cursor = session.draft.cursor,
  note?: Feedback
): PlanningSession {
  return { ...session, draft: { cursor, plan, ...(note === undefined ? {} : { feedback: note }) } };
}

/** The session with something said; the plan and cursor stay. */
export function feedback(session: PlanningSession, note: Feedback): PlanningSession {
  return { ...session, draft: { ...session.draft, feedback: note } };
}
