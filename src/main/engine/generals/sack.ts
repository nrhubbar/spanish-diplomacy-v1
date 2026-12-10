import { removeArmies } from "../board";
import { type Phase, validOrdersOf } from "../phases/draft";
import type { GameState, SackOrder, Scenario, SystemOutcome, UnitId, ValidationResult } from "../types";
import { findTypeOfUnit, findUnitDefinition } from "../units/lookup";
import { generalOf } from "./identity";
import { callReplacement, fieldedGenerals } from "./roster";

/** A Sack order names a general of the ordering faction, of a type that may be sacked. */
export function validateSack(scenario: Scenario, state: GameState, order: SackOrder): ValidationResult {
  const unit = state.units[order.unitId];
  if (unit === undefined) return { ok: false, refusal: { code: "unknown-unit" } };
  if (unit.factionId !== order.factionId) return { ok: false, refusal: { code: "unit-of-another-faction" } };
  const type = findTypeOfUnit(scenario, state.raised, unit.id);
  if (type === undefined || !type.orders.includes("sack") || generalOf(scenario, state.raised, unit.id) === undefined) {
    return { ok: false, refusal: { code: "sack-needs-general" } };
  }
  return { ok: true };
}

/**
 * Step 1, after the engine's reveal. Sack is a free order: the general leaves at once (he does
 * not fight this turn) and the next general on the roster is called.
 */
export const sackGenerals: Phase = (draft) => {
  const { scenario, start } = draft.input;
  let generals = draft.areaState.generals;
  const events: SystemOutcome[] = [];
  const sacked: UnitId[] = [];
  for (const order of validOrdersOf(draft, "sack")) {
    const unit = draft.armies[order.unitId];
    const generalId = unit === undefined ? undefined : findUnitDefinition(scenario, start.raised, unit.id)?.generalId;
    if (unit === undefined || generalId === undefined) continue;
    sacked.push(unit.id);
    events.push({ generalId, kind: "general-sacked", order });
    const unavailable = fieldedGenerals(scenario, start.raised, Object.values(start.units));
    const called = callReplacement(scenario, generals, unit.factionId, unavailable, start.turnNumber);
    generals = called.generals;
    if (called.outcome !== undefined) events.push(called.outcome);
  }
  if (sacked.length === 0) return draft;
  return {
    ...draft,
    armies: removeArmies(draft.armies, sacked),
    events: [...draft.events, ...events],
    areaState: { ...draft.areaState, generals }
  };
};
