import type { CSSProperties, JSX } from "react";
import { Fragment, useId } from "react";
import type { TerritoryId, UnitId } from "../engine/types";
import type { MapPoint } from "../scenarios/loader";
import { Flag } from "../components/Flag";
import { cssVariables } from "../components/style";
import { glyphs } from "../presentation/words/glyphs";
import { type DetailPlacement, flagPips } from "./detail";
import { type MarkerMetrics, type MarkerRow, markerRowText, pipDiameter, type TerritoryMarker } from "./markers";
import { intersects, type ScreenRect } from "./placement";
import { pressUnits } from "./unitDrag";

interface MarkerLayerProps {
  /** The spoken text of a marker; the screen words it (the map holds no English). It says everything, at every level. */
  readonly describe: (marker: TerritoryMarker) => string;
  /** A marker drags the viewer's units of its place, if any, and how that is used. */
  readonly drag?: { readonly hint: string; readonly unitIds: (territoryId: TerritoryId) => readonly UnitId[] };
  readonly markers: ReadonlyMap<TerritoryId, TerritoryMarker>;
  readonly metrics: MarkerMetrics;
  /** In map units, from `chooseDetail`: the level of each territory and the box it is drawn in. */
  readonly placements: readonly DetailPlacement[];
  readonly selectedTerritoryId: TerritoryId | undefined;
  /** The strongest force on the map (attack plus defence): the largest pip. */
  readonly strongest: number;
  readonly toScreen: (point: MapPoint) => MapPoint;
  readonly viewport: { readonly height: number; readonly width: number };
}

/** A placement's box on screen. */
export function screenBox(box: ScreenRect, toScreen: (point: MapPoint, near?: MapPoint) => MapPoint): ScreenRect {
  const topLeft = toScreen(box);
  // The far corner on the same copy of a whole-world map as the near one.
  const bottomRight = toScreen({ x: box.x + box.width, y: box.y + box.height }, box);
  return { height: bottomRight.y - topLeft.y, width: bottomRight.x - topLeft.x, x: topLeft.x, y: topLeft.y };
}

/**
 * One marker per territory with forces, drawn at the level its size on screen
 * allows (`chooseDetail`). Level 1: a row per side with flag, figures and aircraft. Level 2: a
 * small box per side, flag and figures. Level 3: a pip per side, sized by its strength. Level 4:
 * nothing seen (the territory's fill says who holds it), but the marker stays in the page with
 * its spoken name. A marker is part of its territory's hit area (`data-territory-id`), never a
 * target of its own; only markers on screen are drawn.
 */
export function MarkerLayer({
  describe,
  drag,
  markers,
  metrics,
  placements,
  selectedTerritoryId,
  strongest,
  toScreen,
  viewport
}: MarkerLayerProps): JSX.Element {
  const hintId = useId();
  const screen = { height: viewport.height, width: viewport.width, x: 0, y: 0 };
  const shown = placements.flatMap((placement) => {
    const marker = markers.get(placement.territoryId);
    const box = screenBox(placement.box, toScreen);
    return marker === undefined || !intersects(box, screen) ? [] : [{ box, marker, placement }];
  });
  return (
    <div className="marker-layer">
      {drag === undefined ? null : (
        <span className="visually-hidden" id={hintId}>
          {drag.hint}
        </span>
      )}
      {shown.map(({ box, marker, placement }) => {
        const units = drag?.unitIds(marker.territoryId) ?? [];
        const { level } = placement;
        return (
          <div
            aria-describedby={units.length === 0 ? undefined : hintId}
            aria-label={describe(marker)}
            className="map-marker"
            data-draggable={units.length > 0}
            data-level={level}
            data-selected={marker.territoryId === selectedTerritoryId}
            data-territory-id={marker.territoryId}
            key={marker.territoryId}
            onPointerDown={
              units.length === 0
                ? undefined
                : (event) => {
                    pressUnits(event, () => units, { hold: true });
                  }
            }
            role="img"
            style={
              level === 4
                ? { left: box.x, top: box.y }
                : { height: box.height, left: box.x, top: box.y, width: box.width, ...rowSizes(level, metrics) }
            }
          >
            {level === 4 ? null : (
              <Contents
                level={level}
                marker={marker}
                metrics={metrics}
                shrunk={placement.shrunk === true}
                strongest={strongest}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

/** The sizes of a level's rows and flags, for the stylesheet. */
function rowSizes(level: 1 | 2 | 3, metrics: MarkerMetrics): CSSProperties {
  if (level === 1)
    return cssVariables({ "--flag-height": `${String(metrics.flag)}px`, "--marker-row": `${String(metrics.row)}px` });
  if (level === 2)
    return cssVariables({
      "--flag-height": `${String(metrics.compact.flag)}px`,
      "--marker-gap": `${String(metrics.compact.gap)}px`,
      "--marker-row": `${String(metrics.compact.row)}px`
    });
  return cssVariables({ "--pip-gap": `${String(metrics.pip.gap)}px` });
}

function Contents({
  level,
  marker,
  metrics,
  shrunk,
  strongest
}: {
  readonly level: 1 | 2 | 3;
  readonly marker: TerritoryMarker;
  readonly metrics: MarkerMetrics;
  readonly shrunk: boolean;
  readonly strongest: number;
}): JSX.Element {
  if (level === 3) {
    return (
      <>
        {marker.rows.map((row, index) => (
          <Fragment key={row.factionId}>
            {/* An arrow from the attacker onto the defender, as between the boxes of the larger levels. */}
            {row.role === "defender" && index > 0 ? (
              <span aria-hidden="true" className="map-pip-arrow" style={{ width: metrics.pip.arrow }}>
                {glyphs.arrow}
              </span>
            ) : null}
            <Pip diameter={shrunk ? metrics.pip.floor : pipDiameter(row, strongest, metrics)} row={row} />
          </Fragment>
        ))}
      </>
    );
  }
  return (
    <>
      {marker.rows.map((row, index) => (
        <span
          className="map-marker-row"
          data-role={row.role}
          key={row.factionId}
          style={cssVariables({ "--faction-color": row.color })}
        >
          {/* Attacker, then an arrow onto the defender below it. */}
          {row.role === "defender" && index > 0 ? (
            <span aria-hidden="true" className="map-marker-arrow">
              {glyphs.arrowDown}
            </span>
          ) : null}
          <Flag
            faction={{ color: row.color, id: row.factionId, ...(row.flag === undefined ? {} : { flag: row.flag }) }}
          />
          <span className="map-marker-text">{markerRowText(row, { aircraft: level === 1 })}</span>
        </span>
      ))}
    </>
  );
}

/** Level 3: a side's flag as a disc (or, with `flagPips` off, its plain colour), as wide as its strength says. */
function Pip({ diameter, row }: { readonly diameter: number; readonly row: MarkerRow }): JSX.Element {
  return (
    <span
      className="map-pip"
      data-faction={row.factionId}
      data-pip={flagPips ? "flag" : "colour"}
      style={{ ...cssVariables({ "--faction-color": row.color }), height: diameter, width: diameter }}
    >
      {flagPips ? (
        <Flag
          faction={{ color: row.color, id: row.factionId, ...(row.flag === undefined ? {} : { flag: row.flag }) }}
        />
      ) : null}
    </span>
  );
}
