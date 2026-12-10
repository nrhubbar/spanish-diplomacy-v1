import type { SemanticLevel } from "./camera";
import type { OrnamentRequest } from "./detail";
import type { ScenarioPackage } from "../scenarios/loader";

/** The capital star is a text glyph at the small text size; a city dot is a disc of about this radius, with its outline. */
const dotSize = 9;
/** How far above its point a capital star with a city sits (the city's dot is below it). */
export const starLift = 7;

/**
 * Every capital star and city dot the map could draw, for the layout to place after the markers
 * and names (`chooseDetail`'s `ornaments`). Stars appear from the operational zoom; dots always.
 */
export function ornamentRequests(
  { map, scenario }: ScenarioPackage,
  level: SemanticLevel,
  textPx: number
): readonly OrnamentRequest[] {
  const entries = map.subTerritories?.entries;
  const stars =
    level === "overview" || entries === undefined
      ? []
      : scenario.subTerritories.flatMap((sub): OrnamentRequest[] => {
          const entry = entries.get(sub.id);
          const capital = scenario.index.territories.get(sub.territoryId)?.capitalSubTerritoryId === sub.id;
          return entry === undefined || !capital
            ? []
            : [
                {
                  dy: sub.cityIds.length > 0 ? -starLift : 0,
                  height: textPx,
                  id: starId(sub.id),
                  point: entry.capital,
                  territoryId: sub.territoryId,
                  width: textPx
                }
              ];
        });
  const dots = scenario.cities.flatMap((city): OrnamentRequest[] => {
    const point = map.cities.get(city.id);
    return point === undefined
      ? []
      : [{ height: dotSize, id: cityId(city.id), point, territoryId: city.territoryId, width: dotSize }];
  });
  return [...stars, ...dots];
}

export const starId = (subTerritoryId: string): string => `star:${subTerritoryId}`;
export const cityId = (id: string): string => `city:${id}`;
