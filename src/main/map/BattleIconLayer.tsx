import type { JSX } from "react";
import { IconTip } from "../components/IconTip";
import type { Scenario } from "../engine/types";
import { territoryName } from "../presentation/words/names";
import type { MapPoint } from "../scenarios/loader";
import type { ScreenRect } from "./placement";
import { type BattleMarkPoint, battleIconSize } from "./RouteLayer";
import { t } from "../i18n";
import "../i18n/en/shell";

interface BattleIconLayerProps {
  readonly marks: readonly BattleMarkPoint[];
  readonly scenario: Scenario;
  readonly toScreen: (point: MapPoint) => MapPoint;
}

/** The battle icons on screen, for names and markers to keep clear of. */
export function battleIconRects(
  marks: readonly BattleMarkPoint[],
  toScreen: (point: MapPoint) => MapPoint
): readonly ScreenRect[] {
  return marks.map((mark) => {
    const at = toScreen(mark.at);
    return {
      height: battleIconSize,
      width: battleIconSize,
      x: at.x - battleIconSize / 2,
      y: at.y - battleIconSize / 2
    };
  });
}

/**
 * The same icons in the pixels the placement works in (map units times `scale`, no camera), grown
 * by `pad` on every side. `chooseDetail` and the stack columns take them as fixed obstacles.
 */
export function battleIconObstacles(marks: readonly BattleMarkPoint[], scale: number, pad = 0): readonly ScreenRect[] {
  const side = battleIconSize + 2 * pad;
  return marks.map((mark) => ({
    height: side,
    width: side,
    x: mark.at.x * scale - side / 2,
    y: mark.at.y * scale - side / 2
  }));
}

/**
 * A mark over each battle medallion, naming the result. It is part of its territory's hit
 * area: a tap selects the territory, which opens its battle card in the report. The mark is
 * the app's one tooltip (`IconTip`): a tap, a resting mouse or keyboard focus shows "Battle for
 * Madrid" and the result by the medallion, so a phone and a screen reader reach it too.
 */
export function BattleIconLayer({ marks, scenario, toScreen }: BattleIconLayerProps): JSX.Element | null {
  if (marks.length === 0) return null;
  return (
    <div className="battle-icon-layer">
      {marks.map((mark) => {
        const at = toScreen(mark.at);
        return (
          <div
            className="battle-icon"
            data-territory-id={mark.territoryId}
            key={mark.key}
            style={{ left: at.x, top: at.y }}
          >
            <IconTip
              label={t("shell.map.battle", { place: territoryName(scenario, mark.territoryId), result: mark.title })}
              name={t("shell.map.battlePlace", { place: territoryName(scenario, mark.territoryId) })}
              note={mark.title}
            >
              <span className="battle-icon-face" />
            </IconTip>
          </div>
        );
      })}
    </div>
  );
}
