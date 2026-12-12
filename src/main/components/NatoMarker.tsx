import type { CSSProperties, JSX } from "react";
import type { UnitSymbol } from "../engine/types";

/**
 * A unit type's NATO marker (APP-6A, friendly frame), drawn inline from its `symbol` so a list can
 * show it at once: the frame in the side's colour, the function's sign inside, as the counter art
 * in `assets/icons/nato` draws it. Decorative: the row beside it names the type.
 */
const signs: Readonly<Record<UnitSymbol, JSX.Element>> = {
  "air-defence": <path d="M130 395A170 150 0 0 1 470 395" />,
  armour: <rect height="196" rx="98" width="376" x="112" y="102" />,
  artillery: <circle className="nato-solid" cx="300" cy="200" r="70" />,
  cavalry: <path d="M595 5 5 395" />,
  "fixed-wing": <path className="nato-solid" d="M150 130 300 200 150 270ZM450 130 300 200 450 270Z" />,
  headquarters: (
    <path className="nato-solid" d="M300 95 327 170H405L342 217 365 292 300 247 235 292 258 217 195 170H273Z" />
  ),
  infantry: <path d="M5 5 595 395M595 5 5 395" />,
  militia: <path d="M5 5 595 395M595 5 5 395" strokeDasharray="6 4" />,
  // A surface ship: a hull under a mast (sea-engine).
  naval: <path d="M140 230H460L400 300H200ZM300 100V230M300 120 380 200H300" />,
  security: <path d="M5 5 595 395M595 5 5 395M300 115 428 200 300 285 172 200Z" />,
  transport: <path d="M220 200A80 80 0 1 0 380 200 80 80 0 1 0 220 200ZM300 120V280M220 200H380" />
};

export function NatoMarker({ color, symbol }: { readonly color?: string; readonly symbol?: UnitSymbol }): JSX.Element {
  const style = color === undefined ? undefined : ({ "--marker-fill": color } as CSSProperties);
  return (
    <svg
      aria-hidden="true"
      className="nato-marker"
      data-symbol={symbol}
      focusable="false"
      style={style}
      viewBox="0 0 600 400"
    >
      <rect className="nato-frame" height="390" width="590" x="5" y="5" />
      {symbol === undefined ? null : <g className="nato-sign">{signs[symbol]}</g>}
    </svg>
  );
}
