/**
 * The names of the small line icons the screens draw (`components/economy/EconomyIcon.tsx`,
 * `components/SiteIcons.tsx`), so a view model can say which icon a line carries without
 * importing a component.
 */
export type EconomyIconName =
  | "coin"
  | "people"
  | "wheat"
  | "pick"
  | "chimney"
  | "rail"
  | "anchor"
  | "flag"
  | "crate"
  | "cross"
  | "fort"
  | "plane"
  | "runway"
  | "junction"
  | "skull"
  | "star";

export type SiteIconKind =
  "mountain" | "swamp" | "open" | "port" | "rail" | "contested" | "withdraw" | "attack" | "paused";
