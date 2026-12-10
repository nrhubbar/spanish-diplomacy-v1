// Turns projected geography into the coordinate fields of a map package (`map.json`).
import { containsPoint, type Point, poleOfInaccessibility, type Ring, ringArea } from "./geometry.ts";

export interface Placement {
  readonly label: Point;
  readonly unitAnchor: Point;
}

const round = (value: number): number => Math.round(value * 10) / 10;
export const roundPoint = (point: Point): Point => ({ x: round(point.x), y: round(point.y) });

/**
 * Unit anchor at the region's pole of inaccessibility (searched within its largest ring, with
 * every ring counted for inside-ness so holes such as enclaves are respected), and the label
 * lifted above it. Overrides win; the result is rounded to 0.1 map units.
 */
export function placeTerritory(rings: readonly Ring[], lift: number, override: Partial<Placement> = {}): Placement {
  const ordered = [...rings].sort((left, right) => Math.abs(ringArea(right)) - Math.abs(ringArea(left)));
  const anchor = override.unitAnchor ?? poleOfInaccessibility(ordered, 0.5);
  const label = override.label ?? { x: anchor.x, y: anchor.y - lift };
  return { label: roundPoint(label), unitAnchor: roundPoint(anchor) };
}

/** Whether a point lies inside the territory's rings; used to report labels that need an override. */
export function insideTerritory(rings: readonly Ring[], point: Point): boolean {
  return containsPoint(rings, point);
}

/** An RGB colour (0-255 a channel) as `hsla(h, s%, l%, 1)`, whole numbers, as every colour in the packages is written. */
export function hslaColor(color: readonly [number, number, number]): string {
  const [red, green, blue] = color.map((channel) => Math.round(channel) / 255) as [number, number, number];
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const lightness = (max + min) / 2;
  const chroma = max - min;
  const saturation = chroma === 0 ? 0 : chroma / (1 - Math.abs(2 * lightness - 1));
  const sector =
    chroma === 0
      ? 0
      : max === red
        ? ((green - blue) / chroma) % 6
        : max === green
          ? (blue - red) / chroma + 2
          : (red - green) / chroma + 4;
  const hue = (Math.round(sector * 60) + 360) % 360;
  return `hsla(${String(hue)}, ${String(Math.round(saturation * 100))}%, ${String(Math.round(lightness * 100))}%, 1)`;
}

/**
 * Pretty-printed JSON with every character outside ASCII written as a `\u` escape, so generated
 * package files keep the ASCII-only source rule while carrying accented names.
 */
export function asciiJson(value: unknown): string {
  const text = JSON.stringify(value, null, 2).replace(
    /[^\x20-\x7e\n]/g,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`
  );
  return `${text}\n`;
}
