import type { ElementName } from "./machine";

/**
 * Where each thing a step can point at is on screen. A list is tried in order and the first that
 * is there wins, so a control that has two states (a fold shut or open) has one entry for each.
 * These read the screen's own markup (`data-section`, `data-kind`, class names); a screen that
 * renames one of them breaks `src/test/tutorial/targets.test.tsx`, which says which.
 */
const selectors: Readonly<Record<Exclude<ElementName, "pick">, readonly string[]>> = {
  battle: [".report-battle-list summary"],
  "end-turn": [".bottom-bar .end-turn-button"],
  give: [".card-host .action-row[data-kind=\"give\"]"],
  // The enemy place's Invade card: Give the order once units are added, else Add, else the force's fold to open.
  invade: [
    ".card-host .action-row[data-kind=\"give\"]:not([aria-disabled])",
    ".card-host details[data-section=\"force\"][open] .action-row[data-kind=\"add\"]",
    ".card-host details[data-section=\"invade\"] details[data-section=\"force\"]:not([open]) > summary"
  ],
  move: [".card-host .action-row[data-kind=\"move\"]"],
  report: [".bottom-bar [data-bar=\"report\"]"],
  recruit: [
    ".card-host details[data-section=\"recruit\"]:not([open]) > summary",
    ".card-host details[data-section=\"recruit\"] .buy-type:not([data-greyed=\"true\"]) .step-button:last-child"
  ],
  send: [".card-host .action-row[data-kind=\"send\"]"],
  tick: [
    ".card-host details[data-section=\"units\"]:not([open]) > summary",
    ".card-host .tick-all"
  ]
};

/** The control a step points at, or null when it is not on screen now. `place` names the row of a target list. */
export function findTarget(element: ElementName, place: string | undefined, root: ParentNode = document): HTMLElement | null {
  if (element === "pick") {
    const rows = [...root.querySelectorAll<HTMLElement>(".card-host .pick-list button")];
    return rows.find((row) => place !== undefined && row.querySelector(".pick-title")?.textContent.trim() === place) ?? null;
  }
  if (element === "invade" && place !== undefined) {
    // The force that comes from the guide's own place first, when the card lists it.
    const give = root.querySelector<HTMLElement>(selectors.invade[0] as string);
    if (give !== null) return give;
    const fold = [...root.querySelectorAll<HTMLDetailsElement>(".card-host details[data-section=\"force\"]")].find((each) => each.querySelector(".fold-title")?.textContent.includes(place) === true);
    if (fold !== undefined) return fold.open ? fold.querySelector<HTMLElement>(".action-row[data-kind=\"add\"]") ?? fold : fold.querySelector<HTMLElement>("summary");
  }
  for (const selector of selectors[element]) {
    const found = root.querySelector<HTMLElement>(selector);
    if (found !== null) return found;
  }
  return null;
}

/**
 * Brings the control into the card's own scroll, if it lies outside it. Only the card's scroll is
 * moved (never `scrollIntoView`, which would lift the whole card on a phone).
 */
export function bringIntoCard(target: HTMLElement): void {
  const body = target.closest(".card-body");
  if (body === null) return;
  const inner = target.getBoundingClientRect();
  const outer = body.getBoundingClientRect();
  if (inner.top < outer.top) body.scrollTop -= outer.top - inner.top + 8;
  else if (inner.bottom > outer.bottom) body.scrollTop += inner.bottom - outer.bottom + 8;
}
