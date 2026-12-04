import type { JSX } from "react";
import type { FactionDefinition, FactionId } from "../engine/types";
import { formatNumber } from "../i18n";
import type { MapPoint } from "../scenarios/loader";
import { Flag } from "../components/Flag";
import { cssVariables } from "../components/style";
import type { AttackBoxRows, AttackBoxSpot, LineForecast } from "./attackForecast";
import type { MarkerMetrics } from "./markers";

interface AttackBoxLayerProps {
  /** Each box's spoken name: its attack and the invasion's chance, at every zoom. */
  readonly describe: (forecast: LineForecast) => string;
  readonly faction: (id: FactionId) => Pick<FactionDefinition, "color" | "flag" | "id">;
  /** Each band's colour, where the scenario has bands: the chance row's edge. */
  readonly bandColour?: (forecast: LineForecast) => string | undefined;
  readonly metrics: MarkerMetrics;
  readonly rows: AttackBoxRows;
  readonly spots: readonly AttackBoxSpot[];
  readonly toScreen: (point: MapPoint) => MapPoint;
  readonly viewport: { readonly height: number; readonly width: number };
}

/**
 * Notes 1 and 6: a box partway along each planned attack line, drawn like the map's unit box at
 * its compact level (the side's flag and edge, then the figure): the attack of that line's units.
 * At the deepest zoom a second row gives the whole invasion's chance to take the place, edged in
 * its band's colour. Never a target: a tap goes through to the map.
 */
export function AttackBoxLayer({ bandColour, describe, faction, metrics, rows, spots, toScreen, viewport }: AttackBoxLayerProps): JSX.Element | null {
  if (rows === "none" || spots.length === 0) return null;
  const margin = 60;
  const shown = spots.flatMap((spot) => {
    const at = toScreen(spot.at);
    return at.x < -margin || at.y < -margin || at.x > viewport.width + margin || at.y > viewport.height + margin ? [] : [{ at, spot }];
  });
  const sizes = cssVariables({ "--flag-height": `${String(metrics.compact.flag)}px`, "--marker-row": `${String(metrics.compact.row)}px` });
  return (
    <div className="attack-box-layer">
      {shown.map(({ at, spot }) => {
        const { forecast } = spot;
        const side = faction(forecast.factionId);
        const edge = bandColour?.(forecast);
        return (
          <div
            aria-label={describe(forecast)}
            className="attack-box"
            data-forecast-band={forecast.band}
            data-route-key={spot.key}
            key={spot.key}
            role="img"
            style={{ ...sizes, left: at.x, top: at.y }}
          >
            <span className="attack-box-row" style={cssVariables({ "--faction-color": side.color })}>
              <Flag faction={side} />
              <span className="attack-box-text">{forecast.attack}</span>
            </span>
            {rows === "chance" ? (
              <span className="attack-box-row attack-box-chance" style={edge === undefined ? undefined : cssVariables({ "--faction-color": edge })}>
                <span className="attack-box-text">{formatNumber(forecast.chance, { style: "percent" })}</span>
              </span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
