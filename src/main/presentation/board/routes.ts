import { type MoveRoute, moveRoutes } from "../../engine/movement/routes";
import { requireSubTerritory } from "../../engine/lookup";
import type {
  FactionId,
  GameState,
  MoveOrder,
  Scenario,
  SubTerritoryId,
  TerritoryId,
  UnitId
} from "../../engine/types";

/**
 * The routes the units a card's order applies to can take under the `allowance` module, for
 * the map's rail layer. The cards word routes themselves (`forecast.ts`, `routeHow`).
 */

/**
 * The route the game offers for each destination of the units, or undefined under
 * `single-step`. A demoralized unit is offered no destination where another faction stands.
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

/** A district's name. */
export function subTerritoryName(scenario: Scenario, id: SubTerritoryId): string {
  return requireSubTerritory(scenario, id).name;
}
