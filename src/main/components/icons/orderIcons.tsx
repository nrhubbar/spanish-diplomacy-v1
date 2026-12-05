import type { JSX } from "react";
import { LineIcon } from "../LineIcon";

/**
 * Revision 2: the icon before each button's word in the card, the forecast and the pick lists,
 * drawn on LineIcon's 24-unit grid. Orders are looked up by the engine's action kind, so a kind
 * added later (an air mission, a rebase) slots in, and one without a drawing of its own gets the
 * plain order chevron. Decorative: the word beside it names the button.
 */
/** The plain order chevron, for a kind without a drawing of its own. */
const plain = "M9 5l7 7-7 7";

const shapes: Readonly<Record<string, string>> = {
  // The orders of a place and a unit.
  move: "M4 12h15M13 6l6 6-6 6",
  withdraw: "M20 12H5M11 6l-6 6 6 6",
  invade: "M3 12h10M9 8l4 4-4 4M17 4v16M21 4v16",
  reinforce: "M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6zM12 8v7M9 12l3 3 3-3",
  "dig-in": "M10 3h4M12 3v9M8 12h8v3a4 4 0 0 1-8 0zM3 21h18",
  replenish: "M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 8v8M8 12h8",
  disband: "M6 6l12 12M18 6 6 18",
  recruit: "M10 4a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM4 20v-2a6 6 0 0 1 12 0v2M19 8v6M16 11h6",
  build: "M14 4l6 6-3 3-6-6zM12.5 8.5 4 17l3 3 8.5-8.5",
  fly: "M12 2c1 0 1.5 1 1.5 2.5V9l7.5 4.5v2l-7.5-2.5v5l2.5 2V21L12 20l-4 1v-1l2.5-2v-5L3 15.5v-2L10.5 9V4.5C10.5 3 11 2 12 2z",
  sack: "M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9zM4 4l16 16",
  // The air missions, for when they are offered as orders of their own.
  patrol: "M20 12a8 8 0 1 1-2.3-5.7M20 4v4h-4",
  // Air Support: a plane with a bomb falling from it.
  support: "M12 2v8M4 8l8-2 8 2M9.5 11l2.5-1 2.5 1M12 14.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM10.5 22l1.5-2.5 1.5 2.5",
  raid: "M10 8a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM14.5 9.5 17 7M18 3v2M21 6h-2M20 4l-1 1",
  recon: "M2 12s4-6.5 10-6.5S22 12 22 12s-4 6.5-10 6.5S2 12 2 12zM12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6z",
  rebase: "M3 20h18M7 20l3-14h4l3 14M12 9v2M12 14v2",
  // Where a target row goes, by what going there is.
  attack: "M4 4l12 12M13 19l6-6M17 17l3 3M20 4 8 16M5 13l6 6M7 17l-3 3",
  // The card's sections and its own buttons.
  units: "M3 6h18v12H3zM3 6l18 12M21 6 3 18",
  orders: "M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01",
  enemy: "M5 21V4M5 4h11l-2 4 2 4H5",
  give: "M4 12.5l5 5L20 6.5",
  back: "M15 5l-7 7 7 7",
  route: "M6 21v-5a4 4 0 0 1 4-4h4a4 4 0 0 0 4-4V3M15 6l3-3 3 3M6 3v5",
  remove: "M6 6l12 12M18 6 6 18",
  add: "M12 5v14M5 12h14",
  details: "M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 11v6M12 7.5v.5",
  send: "M3 11 21 3l-8 18-2-8z",
  swap: "M7 7h11l-3-3M17 17H6l3 3",
  order: plain
};

export function OrderIcon({ kind }: { readonly kind: string }): JSX.Element {
  const known = Object.hasOwn(shapes, kind);
  return (
    <LineIcon name={known ? kind : "order"}>
      <path d={known ? shapes[kind] : plain} />
    </LineIcon>
  );
}
