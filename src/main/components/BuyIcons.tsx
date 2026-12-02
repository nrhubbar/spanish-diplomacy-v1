import type { JSX } from "react";
import { useT } from "../i18n/useT";
import "../i18n/en/buy";
import type { MessageKey } from "../i18n";
import type { BuildIcon } from "../presentation/production";

/** One small line drawing per building and development, on a 24-unit grid, in the text's colour. */
const shapes: Readonly<Record<BuildIcon, JSX.Element>> = {
  airfield: <path d="M2 21h20M12 3v13M4 10l8-3 8 3M9 16h6" />,
  barracks: <path d="M3 21V11l9-5 9 5v10M2 21h20M9 21v-5h6v5M12 6V2l4 1.5L12 5" />,
  building: <path d="M3 21V10l9-7 9 7v11ZM9 21v-6h6v6" />,
  depot: <path d="M3 12h8v9H3ZM13 12h8v9h-8ZM8 3h8v9H8Z" />,
  development: <path d="M4 21v-5M10 21v-9M16 21V8M2 21h20M15 4l4-1v4" />,
  factory: <path d="M2 21V11l6-4v4l6-4v4l4-3V3h3v18ZM6 16h2M11 16h2" />,
  farms: <path d="M12 22V9M12 9C9 8 8 5 8 2c3 1 4 4 4 7Zm0 0c3-1 4-4 4-7-3 1-4 4-4 7ZM12 15c-3-1-4-4-4-6M12 15c3-1 4-4 4-6" />,
  fortifications: <path d="M2 21V9h3v3h3V9h3v3h2V9h3v3h3V9h3v12ZM10 21v-4h4v4" />,
  fortress: <path d="M12 2l3 5 6 1-4 4 1 7-6-3-6 3 1-7-4-4 6-1ZM10 14h4" />,
  foundry: <path d="M3 15l13-6 2 4-13 6ZM18 11l3-1M8 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" />,
  hospital: <path d="M3 3h18v18H3ZM10 7h4v4h4v2h-4v4h-4v-4H6v-2h4Z" />,
  mines: <path d="M4 21 15 10M7 5c5-2 10 0 13 5M10 3c4 0 8 3 10 7" />,
  "paved-airfield": <path d="M7 22 9 2h6l2 20ZM12 5v2M12 10v2M12 15v2M3 8h4M17 8h4" />,
  port: <path d="M12 7v14M7 10h10M4 15c0 4 3.5 6 8 6s8-2 8-6M12 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z" />,
  rail: <path d="M8 2 6 22M16 2l2 20M5 6h14M5 12h14M4 18h16" />,
  "rail-yard": <path d="M4 2v20M9 2v20M4 6h5M4 12h5M4 18h5M9 13l10-9M14 22l6-14" />,
  remount: <path d="M7 21H4L3 12a9 9 0 0 1 18 0l-1 9h-3l1-9a5 5 0 0 0-10 0Z" />,
  trade: <path d="M4 7a8 3 0 1 0 16 0 8 3 0 1 0-16 0M4 7v5c0 1.7 3.6 3 8 3s8-1.3 8-3V7M4 12v5c0 1.7 3.6 3 8 3s8-1.3 8-3v-5" />
};

/** Each icon's spoken name. */
const names: Readonly<Record<BuildIcon, MessageKey>> = {
  airfield: "buy.icon.airfield",
  barracks: "buy.icon.barracks",
  building: "buy.icon.building",
  depot: "buy.icon.depot",
  development: "buy.icon.development",
  factory: "buy.icon.factory",
  farms: "buy.icon.farms",
  fortifications: "buy.icon.fortifications",
  fortress: "buy.icon.fortress",
  foundry: "buy.icon.foundry",
  hospital: "buy.icon.hospital",
  mines: "buy.icon.mines",
  "paved-airfield": "buy.icon.pavedAirfield",
  port: "buy.icon.port",
  rail: "buy.icon.rail",
  "rail-yard": "buy.icon.railYard",
  remount: "buy.icon.remount",
  trade: "buy.icon.trade"
};

/** A project's icon, with an accessible name. */
export function ProjectIcon({ icon }: { readonly icon: BuildIcon }): JSX.Element {
  const t = useT();
  return (
    <svg aria-label={t(names[icon])} className="project-icon" data-icon={icon} focusable="false" role="img" viewBox="0 0 24 24">
      {shapes[icon]}
    </svg>
  );
}

const glyphShapes = {
  add: <path d="M12 4v16M4 12h16" />,
  chevron: <path d="M8 4l8 8-8 8" />,
  remove: <path d="M5 5l14 14M19 5 5 19" />
} as const;

/** The icon before a button's word: Add, Remove, or a section's open-and-close chevron. Decorative. */
export function ButtonGlyph({ kind }: { readonly kind: keyof typeof glyphShapes }): JSX.Element {
  return (
    <svg aria-hidden="true" className="button-glyph" data-glyph={kind} focusable="false" viewBox="0 0 24 24">
      {glyphShapes[kind]}
    </svg>
  );
}
