import type { JSX } from "react";
import type { Scenario } from "../engine/types";
import { territoryName } from "../presentation/text";
import type { MapPoint } from "../scenarios/loader";
import type { ScreenRect } from "./placement";
import type { BattleMarkPoint } from "./RouteLayer";
import { t } from "../i18n";
import "../i18n/en/shell";

interface BattleIconLayerProps {
  readonly marks: readonly BattleMarkPoint[];
  readonly scenario: Scenario;
  readonly toScreen: (point: MapPoint) => MapPoint;
}

/** The icon's size in screen pixels, as in `.battle-icon`. */
const iconSize = 24;

/** The battle icons on screen, for names and markers to keep clear of. */
export function battleIconRects(marks: readonly BattleMarkPoint[], toScreen: (point: MapPoint) => MapPoint): readonly ScreenRect[] {
  return marks.map((mark) => {
    const at = toScreen(mark.at);
    return { height: iconSize, width: iconSize, x: at.x - iconSize / 2, y: at.y - iconSize / 2 };
  });
}

/**
 * B5, D8: a mark over each battle medallion, naming the result. It is part of its territory's hit
 * area (U-10): a tap selects the territory, which opens its battle card in the report. No tooltip:
 * nothing on the map is told only on hover.
 */
export function BattleIconLayer({ marks, scenario, toScreen }: BattleIconLayerProps): JSX.Element | null {
  if (marks.length === 0) return null;
  return (
    <div className="battle-icon-layer">
      {marks.map((mark) => {
        const at = toScreen(mark.at);
        return (
          <div
            aria-label={t("shell.map.battle", { place: territoryName(scenario, mark.territoryId), result: mark.title })}
            className="battle-icon"
            data-territory-id={mark.territoryId}
            key={mark.key}
            role="img"
            style={{ left: at.x, top: at.y }}
          />
        );
      })}
    </div>
  );
}
