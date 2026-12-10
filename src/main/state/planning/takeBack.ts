import type { Scenario, UnitId } from "../../engine/types";
import { removeEntries } from "./builds";
import { omit } from "./cursor";
import { type PlanningSession, withCursor } from "./draft";
import { unitKey } from "./plan";
import { placeUnitIds } from "./ticks";

/*
 * Change order, on its own so the reducer that runs it stays out of the
 * drag-and-drop code (which loads with the map screens, not with the first page).
 */

/** Takes back these units' orders (those of the open place) and ticks them for the next order, with Undo; any open proposal closes. */
export function takeBackOrders(
  scenario: Scenario,
  session: PlanningSession,
  unitIds: readonly UnitId[]
): PlanningSession {
  const { subject } = session.draft.cursor;
  if (subject?.kind !== "place") return session;
  const here = unitIds.filter((id) => {
    const unit = session.game.state.units[id];
    return unit?.factionId === session.factionId && unit.territoryId === subject.territoryId;
  });
  if (here.length === 0) return session;
  const removed = removeEntries(scenario, session, here.map(unitKey));
  const chosen = [...new Set([...placeUnitIds(removed), ...here])];
  // Undo puts back every entry the take-back removed: the units' orders, and any cancelled with them.
  const gone = session.draft.plan.entries.filter(
    (entry) => !removed.draft.plan.entries.some((each) => each.key === entry.key)
  );
  return withCursor(
    removed,
    { ...omit(removed.draft.cursor, "proposal"), chosenUnitIds: chosen },
    { code: "order-taken-back", ...(gone.length === 0 ? {} : { undo: { before: gone, given: [] } }), unitIds: here }
  );
}
