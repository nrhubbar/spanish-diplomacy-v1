import { type MoveRoute, moveRoutes } from "../engine/movement/routes";
import type { FactionId, GameState, MoveOrder, Scenario, SubTerritoryId, TerritoryId, UnitId } from "../engine/types";

/**
 * X5: the routes the units a card's order applies to can take under the `allowance` module, for
 * the map's rail layer. The cards word routes themselves (`forecast.ts`, `routeHow`).
 */

/**
 * The route the game offers for each destination of the units (M1-M5), or undefined under
 * `single-step`. A demoralized unit is offered no destination where another faction stands (M23).
 */
export function selectionRoutes(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  from: TerritoryId | undefined,
  unitIds: readonly UnitId[],
  planned: readonly MoveOrder[]
): ReadonlyMap<TerritoryId, MoveRoute> | undefined {
  if (scenario.rules.movement !== "allowance") return undefined;
  if (from === undefined || unitIds.length === 0) return new Map();
  return moveRoutes(scenario, state, factionId, from, unitIds, planned);
}

/** A district's name, or its id when the scenario has none. */
export function subTerritoryName(scenario: Scenario, id: SubTerritoryId): string {
  return scenario.index.subTerritories.get(id)?.name ?? id;
}
