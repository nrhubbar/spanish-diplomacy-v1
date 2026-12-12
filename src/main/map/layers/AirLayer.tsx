import type { JSX } from "react";
import type { AirMission, GameState, Scenario, UnitState } from "../../engine/types";
import { flightRange, missionOver } from "../../presentation/board/airRange";
import type { MapPackage, MapPoint } from "../../scenarios/loader";
import { mapTerritory } from "../anchors";
import type { MapLayerProps } from "./slots";

/**
 * Map layer: the selected aircraft's range ring (through the farthest territory it reaches)
 * and every planned mission as a dashed line from its base to its target. The aircraft
 * themselves are counted on their territory's marker and chosen in the place card.
 */
export function AirLayer({ game, scenarioPackage, toScreen, view }: MapLayerProps): JSX.Element | null {
  const { map, scenario } = scenarioPackage;
  const baseOf = (unit: UnitState): MapPoint => toScreen(basePoint(scenario, map, game, unit));
  const selected = view.selectedAircraftId === undefined ? undefined : game.units[view.selectedAircraftId];
  const ring =
    selected === undefined
      ? undefined
      : rangeRing(scenario, map, game, selected, basePoint(scenario, map, game, selected), toScreen);
  const lines = (view.plannedAirMissions ?? []).flatMap((order) => {
    const unit = game.units[order.unitId];
    const target = missionOver(scenario, order.mission);
    if (unit === undefined || target === undefined) return [];
    // The far end on the side of the world nearest the base: a mission flies the short way.
    const to = toScreen(
      missionPoint(map, order.mission) ?? mapTerritory(map, target).label,
      basePoint(scenario, map, game, unit)
    );
    return [{ from: baseOf(unit), id: order.unitId, kind: order.mission.kind, to }];
  });
  if (ring === undefined && lines.length === 0) return null;

  return (
    <div className="air-layer">
      <svg aria-hidden="true" className="air-layer-lines">
        {ring === undefined ? null : <circle className="air-range-ring" cx={ring.x} cy={ring.y} r={ring.r} />}
        {lines.map((line) => (
          <line
            className="air-mission-line"
            data-mission={line.kind}
            key={line.id}
            x1={line.from.x}
            x2={line.to.x}
            y1={line.from.y}
            y2={line.to.y}
          />
        ))}
      </svg>
    </div>
  );
}

/** Where an airbase is: the city of the faction's airfield sub-territory there, else the territory's label. */
export function basePoint(scenario: Scenario, map: MapPackage, game: GameState, unit: UnitState): MapPoint {
  for (const sub of scenario.index.subTerritoriesByTerritory.get(unit.territoryId) ?? []) {
    if (game.subTerritories[sub.id]?.holder !== unit.factionId) continue;
    const airbase = (game.subTerritories[sub.id]?.buildings ?? []).some(
      (id) =>
        scenario.index.buildings
          .get(id)
          ?.effects.some((effect) => effect.kind === "airbase" || effect.kind === "all-weather-airbase") ?? false
    );
    const city = sub.cityIds.map((id) => map.cities.get(id)).find((point) => point !== undefined);
    if (airbase && city !== undefined) return city;
  }
  return mapTerritory(map, unit.territoryId).label;
}

/** A raid's line ends on its target sub-territory's town; other missions end on the territory. */
function missionPoint(map: MapPackage, mission: AirMission): MapPoint | undefined {
  return mission.kind === "raid" ? map.subTerritories?.entries.get(mission.subTerritoryId)?.capital : undefined;
}

/** A circle around the base through the farthest territory in range, in screen space. */
function rangeRing(
  scenario: Scenario,
  map: MapPackage,
  game: GameState,
  unit: UnitState,
  /** The base, in map units. */
  baseAt: MapPoint,
  toScreen: MapLayerProps["toScreen"]
): { readonly r: number; readonly x: number; readonly y: number } | undefined {
  const range = flightRange(scenario, game, unit);
  if (range === undefined) return undefined;
  const base = toScreen(baseAt);
  let r = 0;
  for (const territoryId of range) {
    const point = toScreen(mapTerritory(map, territoryId).label, baseAt);
    r = Math.max(r, Math.hypot(point.x - base.x, point.y - base.y));
  }
  return { r, x: base.x, y: base.y };
}
