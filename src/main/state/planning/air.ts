import { findTypeOfUnit } from "../../engine/units/lookup";
import { raidChances, raidDefence } from "../../engine/air/missions";
import { isAirbaseFor, territoriesWithin } from "../../engine/air/pieces";
import type { GameState, RaidOutcome, Scenario, SubTerritoryId, UnitId } from "../../engine/types";

/** Aircraft, as the cards ask about them. A mission is planned like any order (`proposal.ts`). */

export function isAircraft(scenario: Scenario, state: Pick<GameState, "raised">, unitId: UnitId): boolean {
  return findTypeOfUnit(scenario, state.raised, unitId)?.kind === "air";
}

/** What the pane says about a raid before it flies: anti-air there, enemy fighters in reach, the outcome chances. */
export interface RaidPreview {
  readonly antiAir: number;
  readonly chances: Readonly<Record<RaidOutcome, number>>;
  readonly fightersInReach: number;
}

/** The raid roll's chances with the target's anti-air; intercepting fighters, unknown in advance, would worsen it. */
export function raidPreview(
  scenario: Scenario,
  state: GameState,
  unitId: UnitId,
  subTerritoryId: SubTerritoryId
): RaidPreview | undefined {
  const unit = state.units[unitId];
  const territoryId = scenario.index.subTerritories.get(subTerritoryId)?.territoryId;
  if (unit === undefined || territoryId === undefined || scenario.air === undefined) return undefined;
  let fightersInReach = 0;
  for (const other of Object.values(state.units)) {
    if (other.factionId === unit.factionId) continue;
    const type = findTypeOfUnit(scenario, state.raised, other.id);
    if (
      type?.air?.missions.includes("patrol") === true &&
      isAirbaseFor(scenario, state, other.territoryId, other.factionId) &&
      territoriesWithin(scenario, other.territoryId, type.air.range).has(territoryId)
    )
      fightersInReach += 1;
  }
  const antiAir = raidDefence(scenario, state.raised, Object.values(state.units), territoryId, unit.factionId);
  return { antiAir, chances: raidChances(scenario, antiAir), fightersInReach };
}
