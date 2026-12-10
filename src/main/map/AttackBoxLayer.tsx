import type { JSX } from "react";
import type { FactionDefinition, FactionId } from "../engine/types";
import { formatNumber } from "../i18n";
import { Flag } from "../components/Flag";
import { cssVariables } from "../components/style";
import type { AttackBoxRows, LineForecast, PlacedAttackBox } from "./attackForecast";
import type { MarkerMetrics } from "./markers";

interface AttackBoxLayerProps {
  readonly faction: (id: FactionId) => Pick<FactionDefinition, "color" | "flag" | "id">;
  /** Each band's colour, where the scenario has bands: the chance row's edge. */
  readonly bandColour?: (forecast: LineForecast) => string | undefined;
  readonly metrics: MarkerMetrics;
  /** The boxes as placed on screen (`placeAttackBoxes`). */
  readonly boxes: readonly PlacedAttackBox[];
  readonly rows: AttackBoxRows;
  readonly viewport: { readonly height: number; readonly width: number };
}

/**
 * Notes 1 and 6: a box partway along each planned attack line, drawn like the map's unit box at
 * its compact level (the side's flag and edge, then the figure): the attack of that line's units.
 * At the deepest zoom a second row gives the whole invasion's chance to take the place, edged in
 * its band's colour. Never a target: a tap goes through to the map. Hidden from assistive
 * technology: the line under it carries the same words.
 */
export function AttackBoxLayer({
  bandColour,
  boxes,
  faction,
  metrics,
  rows,
  viewport
}: AttackBoxLayerProps): JSX.Element | null {
  if (rows === "none" || boxes.length === 0) return null;
  const margin = 60;
  const shown = boxes.filter(
    ({ at }) =>
      at.x >= -margin && at.y >= -margin && at.x <= viewport.width + margin && at.y <= viewport.height + margin
  );
  const sizes = cssVariables({
    "--flag-height": `${String(metrics.compact.flag)}px`,
    "--marker-row": `${String(metrics.compact.row)}px`
  });
  return (
    // The box repeats its line, which carries the words, so assistive technology reads each attack once.
    <div aria-hidden="true" className="attack-box-layer">
      {shown.map(({ at, forecast, key }) => {
        const side = faction(forecast.factionId);
        const edge = bandColour?.(forecast);
        // A line that joins a fight has no chance, so no second row.
        const chance = rows === "chance" ? forecast.chance : undefined;
        return (
          <div
            className="attack-box"
            data-forecast-band={forecast.band}
            data-route-key={key}
            key={key}
            style={{ ...sizes, left: at.x, top: at.y }}
          >
            <span className="attack-box-row" style={cssVariables({ "--faction-color": side.color })}>
              <Flag faction={side} />
              <span className="attack-box-text">{forecast.attack}</span>
            </span>
            {chance === undefined ? null : (
              <span
                className="attack-box-row attack-box-chance"
                style={edge === undefined ? undefined : cssVariables({ "--faction-color": edge })}
              >
                <span className="attack-box-text">{formatNumber(chance, { style: "percent" })}</span>
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
