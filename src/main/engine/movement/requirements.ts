import { requireBuilding, subTerritoriesOf } from "../lookup";
import { findTypeOfUnit } from "../units/lookup";
import { holdsWhole } from "../partition/holders";
import type { BuildingId, FactionId, GameState, MovementRefusal, Scenario, TerritoryId, UnitId } from "../types";

/**
 * A unit type may need buildings in a destination to move there (`moveRequires`, data):
 * aircraft rebase only to a territory with an airfield of their side. A building counts when it,
 * or an upgrade of it (a paved airfield), stands in a sub-territory of the destination that the
 * moving faction holds.
 */

/** Whether the building is `base` or an upgrade of it, however many steps up. */
function isOrUpgrades(scenario: Scenario, buildingId: BuildingId, base: BuildingId): boolean {
  const seen = new Set<BuildingId>();
  for (
    let current: BuildingId | undefined = buildingId;
    current !== undefined && !seen.has(current);
    current = requireBuilding(scenario, current).upgradeOf
  ) {
    if (current === base) return true;
    seen.add(current);
  }
  return false;
}

/** Whether the faction holds a sub-territory of the territory where the building, or an upgrade of it, stands. */
export function holdsBuildingIn(
  scenario: Scenario,
  state: Pick<GameState, "subTerritories">,
  factionId: FactionId,
  territoryId: TerritoryId,
  buildingId: BuildingId
): boolean {
  return subTerritoriesOf(scenario, territoryId).some((sub) => {
    const site = state.subTerritories[sub.id];
    return site?.holder === factionId && site.buildings.some((id) => isOrUpgrades(scenario, id, buildingId));
  });
}

/**
 * Whether the faction holds ground in the territory, where its aircraft may
 * rebase: a sub-territory of it, or the whole of one without any. The rebase offer and its check
 * both ask here.
 */
export function holdsGroundIn(
  scenario: Scenario,
  state: Pick<GameState, "control" | "subTerritories">,
  factionId: FactionId,
  territoryId: TerritoryId
): boolean {
  const subs = subTerritoriesOf(scenario, territoryId);
  return subs.length === 0
    ? holdsWhole(scenario, state, territoryId, factionId)
    : subs.some((sub) => state.subTerritories[sub.id]?.holder === factionId);
}

/** Why these units can't move into `to` for want of a building their type needs there, or undefined. */
export function moveRequirementProblem(
  scenario: Scenario,
  state: Pick<GameState, "raised" | "subTerritories">,
  factionId: FactionId,
  unitIds: readonly UnitId[],
  to: TerritoryId
): MovementRefusal | undefined {
  for (const unitId of unitIds) {
    for (const buildingId of findTypeOfUnit(scenario, state.raised, unitId)?.moveRequires?.buildingIds ?? []) {
      if (!holdsBuildingIn(scenario, state, factionId, to, buildingId))
        return { buildingId, code: "move-needs-building" };
    }
  }
  return undefined;
}
