/**
 * Every non-ASCII glyph the UI renders, written as escapes so source stays ASCII.
 */
export const glyphs = {
  /** A ship, as text rather than an emoji. */
  anchor: "\u2693\ufe0e",
  approx: "\u2248",
  arrow: "\u2192",
  arrowDown: "\u2193",
  back: "\u2190",
  caretDown: "\u25be",
  caretRight: "\u25b8",
  check: "\u2713",
  close: "\u00d7",
  dot: "\u00b7",
  ellipsis: "\u2026",
  minus: "\u2212",
  /** An aircraft, as text rather than an emoji. */
  plane: "\u2708\ufe0e",
  star: "\u2605",
  times: "\u00d7",
  /** The information mark on a note that opens. */
  info: "i"
} as const;
