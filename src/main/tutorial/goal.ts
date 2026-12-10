import { goalOf } from "../engine/victory";
import type { CityId, FactionId, ManifestCondition, Scenario, TerritoryId } from "../engine/types";

/** What a side's victory goal asks it to hold, read from the scenario: cities, and the places they stand in. */
export interface GoalPlaces {
  readonly cities: readonly CityId[];
  /** The goal's territories and the territories of its cities, in the order the goal names them. */
  readonly territories: readonly TerritoryId[];
}

/** Every leaf of a condition, looking into any-of. */
function leaves(condition: ManifestCondition): readonly Exclude<ManifestCondition, { kind: "any-of" }>[] {
  return condition.kind === "any-of" ? condition.of : [condition];
}

/** The cities and places a side must hold to win, named by no scenario id: empty for a side with no goal of its own. */
export function goalPlaces(scenario: Scenario, factionId: FactionId): GoalPlaces {
  const cities: CityId[] = [];
  const territories: TerritoryId[] = [];
  for (const leaf of (goalOf(scenario, factionId)?.requires ?? []).flatMap(leaves)) {
    if (leaf.kind === "holds-city") {
      const city = scenario.index.cities.get(leaf.cityId);
      cities.push(leaf.cityId);
      if (city !== undefined) territories.push(city.territoryId);
    } else if (leaf.kind === "holds-territory") territories.push(leaf.territoryId);
  }
  return { cities: [...new Set(cities)], territories: [...new Set(territories)] };
}
