import type { JSX } from "react";

/** Line icons of the top bar, its menu and the pane's back link, on a 24-unit grid in `currentColor`. */
export type ShellIconName =
  | "back"
  | "book"
  | "check"
  | "close"
  | "diplomacy"
  | "door"
  | "flag"
  | "chimney"
  | "gear"
  | "history"
  | "hourglass"
  | "list"
  | "manifest"
  | "map"
  | "menu"
  | "more"
  | "report"
  | "save"
  | "sides"
  | "standing";

const paths: Readonly<Record<ShellIconName, string>> = {
  back: "M15 5l-7 7 7 7",
  book: "M12 6C10 4.5 7 4 4 4v14c3 0 6 .5 8 2 2-1.5 5-2 8-2V4c-3 0-6 .5-8 2zM12 6v14",
  check: "M5 12.5l4.5 4.5L19 7.5",
  close: "M6 6l12 12M18 6L6 18",
  chimney: "M3 21V11l5 3v-3l5 3V5h4v16z",
  diplomacy: "M4 5h11v8H9l-3 3v-3H4zM18 9h2v8h-2v3l-3-3h-5v-2",
  door: "M14 3H5v18h9M10 12h11M17 8l4 4-4 4",
  flag: "M5 21V4h11l-2 4 2 4H5",
  // Lucide's `settings` cog (ISC licence), its centre circle drawn as arcs.
  gear: "M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  history: "M3 12a9 9 0 1 0 3-6.7M3 4v4h4M12 8v4l3 2",
  list: "M9 6h11M9 12h11M9 18h11M4 6h1M4 12h1M4 18h1",
  manifest: "M8 4h8v3H8zM6 5H5v16h14V5h-1M9 12h6M9 16h6",
  map: "M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  report: "M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7",
  hourglass: "M6 3h12M6 21h12M7 3c0 5 10 6 10 9s-10 4-10 9M17 3c0 5-10 6-10 9s10 4 10 9",
  menu: "M4 7h16M4 12h16M4 17h16",
  save: "M5 3h11l3 3v15H5zM8 3v6h7V3M8 21v-7h8v7",
  standing: "M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3M12 14v4M8 21h8M10 18h4",
  sides: "M4 21v-8h4v8M10 21V5h4v16M16 21v-5h4v5M3 21h18"
};

/** Decorative: the text beside it, or the button's label, carries the meaning. */
export function ShellIcon({ name }: { readonly name: ShellIconName }): JSX.Element {
  return (
    <svg aria-hidden="true" className="shell-icon" focusable="false" viewBox="0 0 24 24">
      <path d={paths[name]} />
    </svg>
  );
}
