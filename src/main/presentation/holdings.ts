import { isPartitioned } from "../engine/partition/holders";
import type { Scenario } from "../engine/types";

/** W6: whether the board is drawn, and fought over, in districts (the map shades them). */
export function hasSubTerritories(scenario: Scenario): boolean {
  return isPartitioned(scenario);
}
