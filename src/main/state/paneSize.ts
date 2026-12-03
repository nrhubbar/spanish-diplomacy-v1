/** Revision 3 (item 22): the docked card pane's width, which the player may drag (restored from rev 1's map pane). */

export const paneMinWidth = 300;
export const paneMaxWidth = 640;
/** The width until the player chooses one (the stylesheet's `--pane-width` fallback). */
export const paneDefaultWidth = 400;
/** Map always left visible beside the pane, however narrow the stage (the stylesheet keeps the same). */
export const clearOfPane = 320;
/** The narrowest the pane ever draws, on a stage too small for both (the stylesheet's floor). */
export const paneNarrowest = 160;
const keyStep = 16;

export interface PaneLimits {
  readonly max: number;
  readonly min: number;
}

/**
 * The narrowest and widest pane beside a stage this wide: 300 to 640, always leaving 320 px of
 * map, so on a small stage both shrink (never below 160). Matches the docked `.card-host` width.
 */
export function paneLimits(stageWidth: number = Number.POSITIVE_INFINITY): PaneLimits {
  const max = Math.min(paneMaxWidth, Math.max(paneNarrowest, Math.floor(stageWidth - clearOfPane)));
  return { max, min: Math.min(paneMinWidth, max) };
}

export function clampPaneWidth(width: number, stageWidth?: number): number {
  const { max, min } = paneLimits(stageWidth);
  return Math.round(Math.min(max, Math.max(min, width)));
}

/** What a key on the grip does: a new width, "reset", or nothing. The grip is on the pane's left, so Left widens it. */
export function paneKey(key: string, width: number, stageWidth: number): number | "reset" | undefined {
  const { max, min } = paneLimits(stageWidth);
  switch (key) {
    case "ArrowLeft":
      return clampPaneWidth(width + keyStep, stageWidth);
    case "ArrowRight":
      return clampPaneWidth(width - keyStep, stageWidth);
    case "Home":
      return min;
    case "End":
      return max;
    case "Enter":
      return "reset";
    default:
      return undefined;
  }
}
