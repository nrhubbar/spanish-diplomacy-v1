import type { JSX } from "react";
import type { TerritoryId } from "../engine/types";
import type { MapPoint } from "../scenarios/loader";
import { cssVariables } from "../components/style";
import type { MarkerPlacement } from "./callouts";
import { type MarkerMetrics, markerRowText, type TerritoryMarker } from "./markers";
import { intersects, type ScreenRect } from "./placement";

interface MarkerLayerProps {
  /** The spoken text of a marker; the screen words it (the map holds no English). */
  readonly describe: (marker: TerritoryMarker) => string;
  /** The words of a fold chip: "3 more places with forces nearby". */
  readonly describeFold: (count: number) => string;
  /** Markers counted on another, by the territory of the marker they are counted on (`placeMarkers`). */
  readonly folds: ReadonlyMap<TerritoryId, readonly TerritoryId[]>;
  readonly markers: ReadonlyMap<TerritoryId, TerritoryMarker>;
  readonly metrics: MarkerMetrics;
  /** In map units, from `placeMarkers`. */
  readonly placements: readonly MarkerPlacement[];
  readonly selectedTerritoryId: TerritoryId | undefined;
  readonly toScreen: (point: MapPoint) => MapPoint;
  readonly viewport: { readonly height: number; readonly width: number };
}

/** A placement's box on screen. */
export function screenBox(box: ScreenRect, toScreen: (point: MapPoint) => MapPoint): ScreenRect {
  const topLeft = toScreen(box);
  const bottomRight = toScreen({ x: box.x + box.width, y: box.y + box.height });
  return { height: bottomRight.y - topLeft.y, width: bottomRight.x - topLeft.x, x: topLeft.x, y: topLeft.y };
}

/**
 * U-11, U-12: one marker per territory with forces, a row per side, inside the territory or as a
 * callout beside it with a leader line. A marker is part of its territory's hit area
 * (`data-territory-id`), never a target of its own; only markers on screen are drawn.
 */
export function MarkerLayer({ describe, describeFold, folds, markers, metrics, placements, selectedTerritoryId, toScreen, viewport }: MarkerLayerProps): JSX.Element {
  const screen = { height: viewport.height, width: viewport.width, x: 0, y: 0 };
  const shown = placements.flatMap((placement) => {
    const marker = markers.get(placement.territoryId);
    const box = screenBox(placement.box, toScreen);
    return marker === undefined || !intersects(box, screen) ? [] : [{ box, marker, placement }];
  });
  const leaders = shown.flatMap(({ placement }) => (placement.leader === undefined ? [] : [{ from: toScreen(placement.leader.from), id: placement.territoryId, to: toScreen(placement.leader.to) }]));
  return (
    <div className="marker-layer" style={cssVariables({ "--marker-row": `${String(metrics.row)}px` })}>
      {leaders.length === 0 ? null : (
        <svg aria-hidden="true" className="marker-leaders">
          {leaders.map((line) => (
            <g data-territory-id={line.id} key={line.id}>
              <circle cx={line.from.x} cy={line.from.y} r={3} />
              <line x1={line.from.x} x2={line.to.x} y1={line.from.y} y2={line.to.y} />
            </g>
          ))}
        </svg>
      )}
      {shown.flatMap(({ box, placement }) => {
        const folded = folds.get(placement.territoryId) ?? [];
        // A tap on the chip zooms in about it, where the markers it counts have room (CampaignMap).
        return folded.length === 0 ? [] : [(
          <div
            aria-label={describeFold(folded.length)}
            className="marker-fold"
            data-fold={folded.join(" ")}
            key={`fold:${placement.territoryId}`}
            role="img"
            style={{ left: box.x + box.width, top: box.y }}
          >
            {`+${String(folded.length)}`}
          </div>
        )];
      })}
      {shown.map(({ box, marker, placement }) => (
        <div
          aria-label={describe(marker)}
          className="map-marker"
          data-callout={!placement.inside}
          data-selected={marker.territoryId === selectedTerritoryId}
          data-territory-id={marker.territoryId}
          key={marker.territoryId}
          role="img"
          style={{ height: box.height, left: box.x, top: box.y, width: box.width }}
        >
          {marker.rows.map((row) => (
            <span className="map-marker-row" key={row.factionId} style={cssVariables({ "--faction-color": row.color })}>{markerRowText(row)}</span>
          ))}
        </div>
      ))}
    </div>
  );
}
