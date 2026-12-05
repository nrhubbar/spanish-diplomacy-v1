import type { JSX } from "react";
import type { BlockKind } from "../../presentation/unitBlock";
import { LineIcon } from "../LineIcon";

/**
 * Milestone 5 (rail-reasons): the icon of a greyed unit row, one for each reason a unit can't join
 * a move. Each is the thing that stops it with a slash through it, in the same line style as the
 * facts grid's; the stylesheet draws them red. The train with a slash is the out-of-capacity one.
 */
const slash = "M3 3l18 18";

const shapes: Readonly<Record<BlockKind, string>> = {
  rail: `M7 3h10a2 2 0 0 1 2 2v9a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V5a2 2 0 0 1 2-2zM5 10h14M9 13.5h.01M15 13.5h.01M8 17l-2 4M16 17l2 4${slash}`,
  norail: `M6 4 4 20M18 4l2 16M4.6 9h14.8M4 15h16${slash}`,
  reach: `M3 12h11M10 8l4 4-4 4M19 5v14${slash}`,
  morale: `M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z${slash}`,
  road: `M8 3 5 21M16 3l3 18M12 5v3M12 11v3M12 17v3${slash}`,
  fight: `M4 4l12 12M13 19l6-6M17 17l3 3M20 4 8 16M5 13l6 6M7 17l-3 3${slash}`,
  sea: `M3 18c2 0 2-1.5 4.5-1.5S10 18 12 18s2-1.5 4.5-1.5S19 18 21 18M7 13l5-8 5 8z${slash}`,
  weather: `M7 17.5h10a3.5 3.5 0 0 0 .4-7A5 5 0 0 0 8 9.6a4 4 0 0 0-1 7.9z${slash}`,
  immobile: "M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM5.6 5.6l12.8 12.8",
  cap: `M5 20V9M12 20V4M19 20v-7M3 20h18${slash}`,
  other: "M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM5.6 5.6l12.8 12.8"
};

/** The drawing of a block kind: decorative, since its row and tooltip say the reason in words. */
export function BlockIcon({ kind }: { readonly kind: BlockKind }): JSX.Element {
  return (
    <LineIcon name={`block-${kind}`}>
      <path d={shapes[kind]} />
    </LineIcon>
  );
}
