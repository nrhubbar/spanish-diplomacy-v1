import { onGroundBoard } from "../air/pieces";
import { holdsWhole } from "../partition/holders";
import type { FactionId, GameState, Scenario, TerritoryId } from "../types";
import { diplomacyOf, isActive } from "./state";

/**
 * Passage (a binding permission): the grantee's marches may go through ground a treaty names, held
 * whole by the grantor, from the turn after the treaty was signed to its end turn. Only the way
 * through is opened: stopping there and fighting is an attack like any other. Another side's army
 * in the territory closes it.
 */
export function passageOpen(scenario: Scenario, state: PassageBoard, grantee: FactionId, territoryId: TerritoryId): boolean {
  if ((state.diplomacy?.treaties.length ?? 0) === 0) return false;
  const answers = cache.get(state) ?? new Map<string, boolean>();
  cache.set(state, answers);
  const key = `${grantee}|${territoryId}`;
  const known = answers.get(key);
  if (known !== undefined) return known;
  const open = computeOpen(scenario, state, grantee, territoryId);
  answers.set(key, open);
  return open;
}

type PassageBoard = Pick<GameState, "control" | "diplomacy" | "raised" | "subTerritories" | "turnNumber" | "units">;

/** Answers worked out once for each board, as the route search asks the same question many times. */
const cache = new WeakMap<PassageBoard, Map<string, boolean>>();

function computeOpen(scenario: Scenario, state: PassageBoard, grantee: FactionId, territoryId: TerritoryId): boolean {
  const treaties = diplomacyOf(state).treaties;
  const grantors = treaties.filter((treaty) => isActive(treaty, state.turnNumber)).flatMap((treaty) =>
    treaty.clauses.flatMap((clause) => (clause.type === "passage" && clause.to === grantee && clause.territoryIds.includes(territoryId) ? [clause.from] : [])));
  return grantors.some((grantor) => holdsWhole(scenario, state, territoryId, grantor)
    && !Object.values(state.units).some((unit) => unit.territoryId === territoryId && unit.factionId !== grantor && unit.factionId !== grantee && onGroundBoard(scenario, state.raised, unit.id)));
}
