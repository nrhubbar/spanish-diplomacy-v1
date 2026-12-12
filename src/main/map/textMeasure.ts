/** Measures how wide a name prints in the browser, once per font, so the map's label room is real, not guessed. */

/** What the browser measures of a text: its width, and how far its line reaches above and below the baseline. */
export interface TextSize {
  readonly ascent: number;
  readonly descent: number;
  readonly width: number;
}

/** Reports a text's size in pixels at a CSS font, or `undefined` when this device cannot measure. */
export type TextMeasurer = (text: string, font: string) => TextSize | undefined;

interface Context2D {
  font: string;
  measureText: (text: string) => {
    readonly fontBoundingBoxAscent?: number;
    readonly fontBoundingBoxDescent?: number;
    readonly width: number;
  };
}

/** A canvas context to measure with: an offscreen one in a browser, none where there is no canvas (tests). */
function makeContext(): Context2D | undefined {
  if (typeof OffscreenCanvas !== "undefined") {
    const offscreen = new OffscreenCanvas(1, 1).getContext("2d");
    if (offscreen !== null) return offscreen;
  }
  // jsdom has a canvas element that cannot draw; asking it only logs an error.
  if (typeof document === "undefined" || navigator.userAgent.includes("jsdom")) return undefined;
  return document.createElement("canvas").getContext("2d") ?? undefined;
}

/** The real measurer. The font string carries its own variant (`small-caps`), as the stylesheet sets it. */
export function canvasMeasurer(context: () => Context2D | undefined = makeContext): TextMeasurer {
  let made: Context2D | undefined | null = null;
  return (text, font) => {
    made = made === null ? context() : made;
    if (made === undefined) return undefined;
    made.font = font;
    const size = made.measureText(text);
    // The font's own line box is what the page draws a text element in; where it is not reported, the usual proportions.
    const px = Number.parseFloat(/(\d+(?:\.\d+)?)px/u.exec(font)?.[1] ?? "16");
    const ascent = size.fontBoundingBoxAscent ?? px * 0.93;
    const descent = size.fontBoundingBoxDescent ?? px * 0.37;
    return { ascent, descent, width: size.width };
  };
}

let measurer: TextMeasurer = canvasMeasurer();
const sizes = new Map<string, TextSize>();

/** Swaps the measurer (tests inject one; no argument restores the browser's) and forgets what was measured. */
export function setTextMeasurer(next?: TextMeasurer): void {
  measurer = next ?? canvasMeasurer();
  sizes.clear();
}

/** A text's size at a font and size, measured once for each; `undefined` when nothing can measure. */
export function measuredSize(text: string, font: string): TextSize | undefined {
  const key = `${font}|${text}`;
  const known = sizes.get(key);
  if (known !== undefined) return known;
  const size = measurer(text, font);
  if (size !== undefined) sizes.set(key, size);
  return size;
}
