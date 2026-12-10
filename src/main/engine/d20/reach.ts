import { isGeneralUnit } from "../units/lookup";
import { forcesFor } from "../actions/forces";
import type { FactionId, GameState, Scenario, TerritoryId, UnitId } from "../types";
import { fightingValue } from "./rules";

/** What a defender could bring into a place this turn. */
export interface ReachableDefence {
  /** The places its units could come from, in scenario order. */
  readonly from: readonly TerritoryId[];
  /** Their summed defence, as they would fight (strength and morale counted; generals count 0). */
  readonly defence: number;
  readonly unitIds: readonly UnitId[];
}

/**
 * The defender's ground units elsewhere that could legally move into the
 * place this turn, by the same reach the move orders use (`forcesFor`: rails, roads, ports and the
 * movement allowance, with no other orders planned), and their summed defence. Pure: it reads the
 * state as given, so a view hidden by fog counts only what the viewer sees.
 */
export function reachableDefence(
  scenario: Scenario,
  state: GameState,
  territoryId: TerritoryId,
  defenderFactionId: FactionId
): ReachableDefence {
  const forces = forcesFor(scenario, state, defenderFactionId, territoryId, []).filter(
    (force) => force.availability.ok
  );
  const unitIds = forces.flatMap((force) => force.unitIds);
  const defence = unitIds.reduce((sum, unitId) => {
    const unit = state.units[unitId];
    return unit === undefined || isGeneralUnit(scenario, state.raised, unitId)
      ? sum
      : sum + fightingValue(scenario, state.raised, unit, "defence");
  }, 0);
  return { defence, from: forces.map((force) => force.from), unitIds };
}
