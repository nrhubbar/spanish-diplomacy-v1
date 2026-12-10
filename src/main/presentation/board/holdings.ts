import { isPartitioned } from "../../engine/partition/holders";
import type { Scenario } from "../../engine/types";

/** Whether the board is drawn, and fought over, in districts (the map shades them). */
export function hasSubTerritories(scenario: Scenario): boolean {
  return isPartitioned(scenario);
}
