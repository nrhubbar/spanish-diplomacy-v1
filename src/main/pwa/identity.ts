/**
 * The app's name, in ONE place: the owner changes it here and the manifest, the home-screen label,
 * the iOS title and the page title's install name follow. Colours are the game's paper and ink
 * (`styles/_base.scss`: --paper, --ink), written out because a manifest cannot read CSS variables.
 */
export const APP_IDENTITY = {
  name: "Spirit of Hegemony",
  shortName: "Hegemony",
  description: "A turn-based strategy game of simultaneous orders. Play it at one device, with no connection.",
  /** The paper (`--paper`): hue, saturation %, lightness %. */
  paper: { h: 42, l: 95, s: 68 },
  /** The ink (`--ink`). */
  ink: { h: 25, l: 12, s: 20 }
} as const;

interface Hsl {
  readonly h: number;
  readonly l: number;
  readonly s: number;
}

/**
 * The same colour as #rrggbb. Only the manifest needs this: operating systems and install
 * tooling read `theme_color` and `background_color`, and not all of them parse hsla().
 */
export function hexText({ h, l, s }: Hsl): string {
  const sat = s / 100;
  const light = l / 100;
  const chroma = sat * Math.min(light, 1 - light);
  const channel = (n: number): string => {
    const k = (n + h / 30) % 12;
    const value = light - chroma * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}
