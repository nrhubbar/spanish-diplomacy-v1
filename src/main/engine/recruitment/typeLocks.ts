import { hookedRecruitRequirements } from "../hooks";
import { capitalOf, subTerritoriesOf } from "../lookup";
import type {
  FactionId,
  GameState,
  RecruitOrder,
  RecruitRequirement,
  Refusal,
  Scenario,
  TerritoryId,
  UnitTypeDefinition,
  ValidationResult
} from "../types";
import { capitalBuildings, recruitSiteProblem } from "./sites";

/** What a unit type needs before a faction may recruit it in a territory, and the Recruit order's checks. */

/**
 * Whether the territory meets one requirement of a type for this recruiter: a building in its
 * capital, or level 1 or more of a track in any of its sub-territories the recruiter holds.
 */
export function meetsRequirement(
  scenario: Scenario,
  state: Pick<GameState, "subTerritories">,
  factionId: FactionId,
  territoryId: TerritoryId,
  requirement: RecruitRequirement
): boolean {
  if (requirement.kind === "building")
    return capitalBuildings(scenario, state, territoryId).includes(requirement.buildingId);
  return subTerritoriesOf(scenario, territoryId).some((sub) => {
    const site = state.subTerritories[sub.id];
    return site?.holder === factionId && (site.development[requirement.developmentId] ?? 0) > 0;
  });
}

/** What locks one unit type: one refusal per condition it fails. */
export interface TypeLock {
  /** The requirements the territory lacks, in the type's order. */
  readonly missing: readonly RecruitRequirement[];
  readonly refusals: readonly Refusal[];
}

/**
 * Why the faction cannot recruit this type here, besides the site itself. Faction limits
 * and what the territory has are read from the state (both are captured intact); other
 * areas add their refusals through the `recruitRequirements` hook.
 */
export function typeLock(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  territoryId: TerritoryId,
  type: UnitTypeDefinition
): TypeLock {
  const recruit = type.recruit;
  if (recruit === undefined) return { missing: [], refusals: [{ code: "type-not-recruited", unitTypeId: type.id }] };
  const refusals: Refusal[] = [];
  if (recruit.factionIds !== undefined && !recruit.factionIds.includes(factionId)) {
    refusals.push({ code: "type-not-raised-by", factionId });
  }
  const missing = recruit.requires.filter(
    (requirement) => !meetsRequirement(scenario, state, factionId, territoryId, requirement)
  );
  const capital = capitalOf(scenario, territoryId);
  if (missing.length > 0) refusals.push({ code: "requirements-missing", missing, territoryId });
  if (capital !== undefined) {
    refusals.push(
      ...hookedRecruitRequirements({
        factionId,
        scenario,
        state,
        subTerritoryId: capital,
        territoryId,
        unitTypeId: type.id
      })
    );
  }
  return { missing, refusals };
}

/** The unit types every faction sees in the Recruit list, in scenario order (every type is listed). */
export function recruitableTypes(scenario: Scenario): readonly UnitTypeDefinition[] {
  return scenario.unitTypes.filter((type) => type.recruit !== undefined);
}

/** Static checks of one Recruit order against the start-of-turn state. Funds and the territory's limit are checked at reveal. */
export function validateRecruitOrder(scenario: Scenario, state: GameState, order: RecruitOrder): ValidationResult {
  const type = scenario.index.unitTypes.get(order.unitTypeId);
  if (type === undefined) return { ok: false, refusal: { code: "unknown-unit-type" } };
  if (!scenario.index.territories.has(order.territoryId)) return { ok: false, refusal: { code: "unknown-territory" } };
  const site = recruitSiteProblem(scenario, state, order.factionId, order.territoryId);
  if (site !== undefined) return { ok: false, refusal: site };
  const lock = typeLock(scenario, state, order.factionId, order.territoryId, type);
  return lock.refusals.length === 0
    ? { ok: true }
    : { ok: false, refusal: { code: "recruit-locked", refusals: lock.refusals } };
}
