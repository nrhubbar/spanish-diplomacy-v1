import type { TerritoryId } from "../engine/types";
import type { MapPackage } from "../scenarios/loader";
import {
  circleShape,
  fitScale,
  type LandGrid,
  landGrid,
  type MarkerSize,
  type MarkerSpot,
  markerSpot,
  type Shape
} from "./shapes";

/** What the map knows of a territory's room for markers. */
export interface TerritoryRoom {
  readonly shape: Shape;
  readonly spot: MarkerSpot;
}

/**
 * The room every territory has for its marker, the land under the map, and the
 * deepest zoom: the scale, in screen pixels per map unit, at which the reference marker fits
 * inside every territory, the smallest included. Computed from the geometry of any map.
 */
export interface MapFit {
  /** Width over height of the markers the rooms were measured for. */
  readonly aspect: number;
  readonly deepestScale: number;
  readonly land: LandGrid;
  /** The territory that sets the deepest zoom: the one with least room. */
  readonly smallest: TerritoryId | undefined;
  readonly territories: ReadonlyMap<TerritoryId, TerritoryRoom>;
}

/**
 * The fit of a map whose regions' outlines are `outlines`. A territory drawn as a dot (`shape`)
 * is measured as that circle; a territory with neither gets a small circle at its anchor so it
 * still sets a sensible limit.
 */
export function mapFit(map: MapPackage, outlines: ReadonlyMap<TerritoryId, Shape>, reference: MarkerSize): MapFit {
  const aspect = reference.width / reference.height;
  const territories = new Map<TerritoryId, TerritoryRoom>();
  let deepestScale = 0;
  let smallest: TerritoryId | undefined;
  const seaZoneIds = new Set(map.seaZones?.regions.values());
  for (const [territoryId, entry] of map.territories) {
    const shape =
      outlines.get(territoryId) ?? circleShape(entry.shape ?? entry.unitAnchor, entry.shape?.r ?? fallbackRadius(map));
    const spot = markerSpot(shape, aspect, [entry.unitAnchor]);
    territories.set(territoryId, { shape, spot });
    const scale = fitScale(spot, aspect, reference);
    if (Number.isFinite(scale) && scale > deepestScale) {
      deepestScale = scale;
      smallest = territoryId;
    }
  }
  return {
    aspect,
    deepestScale,
    // Callouts go over the sea, so a sea zone is not land.
    land: landGrid(
      [...territories].filter(([id]) => !seaZoneIds.has(id)).map(([, room]) => room.shape),
      map.viewBox
    ),
    smallest,
    territories
  };
}

/** A territory with no outline at all stands in as a dot a hundredth of the map across. */
function fallbackRadius(map: MapPackage): number {
  return Math.max(map.viewBox.width, map.viewBox.height) / 100;
}
