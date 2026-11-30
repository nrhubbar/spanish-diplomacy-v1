import type { Scenario, SubTerritoryId } from "../../engine/types";
import type { PlanningSession } from "./selection";

/**
 * X3: zooming in and clicking a sub-territory focuses the pane on it, inside its territory;
 * "back" returns to the territory. Selecting anything else drops the focus. The map
 * layer's click dispatches `focusSubTerritory`.
 */
export function focusOn(scenario: Scenario, session: PlanningSession, subTerritoryId: SubTerritoryId): PlanningSession {
  const sub = scenario.index.subTerritories.get(subTerritoryId);
  if (sub === undefined) return session;
  if (session.draft.selectedTerritoryId === sub.territoryId) return { ...session, draft: { ...session.draft, focusedSubTerritoryId: subTerritoryId } };
  // Another territory: the selection and any half-given order go, every planned order stays.
  const draft = { ...session.draft, focusedSubTerritoryId: subTerritoryId, selectedTerritoryId: sub.territoryId, selectedUnitIds: [] };
  delete draft.selectedAircraftId;
  delete draft.stage;
  delete draft.feedback;
  return { ...session, draft };
}

/** Back to the territory: only the focus and an open aircraft go; every planned order stays. */
export function unfocus(session: PlanningSession): PlanningSession {
  const draft = { ...session.draft };
  delete draft.focusedSubTerritoryId;
  delete draft.selectedAircraftId;
  return { ...session, draft };
}
