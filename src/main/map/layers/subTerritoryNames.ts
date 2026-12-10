import type { SubTerritoryDefinition, SubTerritoryId } from "../../engine/types";
import { territoryName } from "../../presentation/words/names";
import type { MapPackage, MapPoint, ScenarioPackage } from "../../scenarios/loader";

/**
 * A district's name shows only once the map is zoomed in far enough for it to clear,
 * by a letter's height, every other district name shown with it and every territory name, so
 * Europe's hundreds of districts never crowd the map. A name is centred on its point, about as
 * wide as its letters at the label size. A name that would clear only past the deepest zoom (or
 * never: two names on one point) shows at the deepest zoom all the same (`nameShows`).
 */

/** A name on the map: its point in map units, and its width in screen pixels. */
export interface LabelBox {
  readonly point: MapPoint;
  readonly width: number;
}

/** A district's name to place. */
export interface NameBox extends LabelBox {
  readonly id: SubTerritoryId;
}

/** An italic serif letter is about this share of the text size wide; a bold small capital, wider. */
const letterWidth = { district: 0.55, territory: 0.62 } as const;
/** A name's box is this many times the text size high. */
const lineHeight = 1.2;

/** A name's box width in screen pixels at this text size. */
export function nameWidth(name: string, textPx: number, kind: keyof typeof letterWidth = "district"): number {
  return name.length * textPx * letterWidth[kind];
}

/**
 * For each district name, the least scale (screen pixels per map unit) at which its box clears
 * every other's and every fixed name's (`obstacles`, the territory names) by the text size:
 * two names clear once they are far enough apart across or down. Two names on the same point
 * never clear.
 */
export function clearScales(
  names: readonly NameBox[],
  textPx: number,
  obstacles: readonly LabelBox[] = []
): ReadonlyMap<SubTerritoryId, number> {
  const height = textPx * lineHeight;
  return new Map(
    names.map((a, index) => [
      a.id,
      [...names.filter((_, other) => other !== index), ...obstacles].reduce(
        (most, b) => Math.max(most, pairScale(a, b, height, textPx)),
        0
      )
    ])
  );
}

/** The least scale at which two names' boxes are `gap` pixels apart, across or down. */
function pairScale(a: LabelBox, b: LabelBox, height: number, gap: number): number {
  const dx = Math.abs(a.point.x - b.point.x);
  const dy = Math.abs(a.point.y - b.point.y);
  const across = dx === 0 ? Number.POSITIVE_INFINITY : ((a.width + b.width) / 2 + gap) / dx;
  const down = dy === 0 ? Number.POSITIVE_INFINITY : (height + gap) / dy;
  return Math.min(across, down);
}

/** Each set of names shown, at each text size, is measured once per map: pans and zooms reuse it. */
const clearCache = new WeakMap<MapPackage, Map<string, ReadonlyMap<SubTerritoryId, number>>>();

/**
 * `clearScales` for these districts on this map, against its territory names, measured once per
 * set of names and text size. A district the map has no point for is left out.
 */
export function cachedClear(
  { map, scenario }: Pick<ScenarioPackage, "map" | "scenario">,
  names: readonly SubTerritoryDefinition[],
  labelPx: number
): ReadonlyMap<SubTerritoryId, number> {
  const byKey = clearCache.get(map) ?? new Map<string, ReadonlyMap<SubTerritoryId, number>>();
  clearCache.set(map, byKey);
  const key = `${String(labelPx)}:${names.map((sub) => sub.id).join(" ")}`;
  const known = byKey.get(key);
  if (known !== undefined) return known;
  const entries = map.subTerritories?.entries;
  const districts = names.flatMap((sub) => {
    const entry = entries?.get(sub.id);
    return entry === undefined ? [] : [{ id: sub.id, point: entry.label, width: nameWidth(sub.name, labelPx) }];
  });
  // The territory names stay put: a district name keeps clear of them too.
  const territories = [...map.territories].map(([territoryId, entry]) => ({
    point: entry.label,
    width: nameWidth(territoryName(scenario, territoryId), labelPx, "territory")
  }));
  const clear = clearScales(districts, labelPx, territories);
  byKey.set(key, clear);
  return clear;
}

/** The camera's scale at its deepest zoom may differ from `maxScale` in the last digits. */
const scaleSlack = 1e-6;

/**
 * Whether a name with this clearing scale shows at this scale: once it clears, and at the
 * deepest zoom (`maxScale`) whatever it clears. A name with no clearing scale is not shown.
 */
export function nameShows(least: number | undefined, scale: number, maxScale: number): boolean {
  return least !== undefined && scale * (1 + scaleSlack) >= Math.min(least, maxScale);
}
