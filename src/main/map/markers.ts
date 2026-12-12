import { isSeaZone, placeIds } from "../engine/lookup";
import { unitKind } from "../engine/units/lookup";
import type { FactionDefinition, FactionId, GameState, Scenario, TerritoryId, UnitState } from "../engine/types";
import { groupFigures } from "../presentation/card/army";
import { glyphs } from "../presentation/words/glyphs";
import { roleOf, type StandingRoleKind, type StandingSides, standingSides } from "../presentation/battle/standing";
import type { MarkerSize } from "./shapes";

/** One side's forces in a territory, as its marker row prints them: `12-23` (the unit count is spoken, never printed). */
export interface MarkerRow {
  /** Aircraft based here, printed after the army figures. */
  readonly aircraft: number;
  readonly attack: number;
  readonly color: string;
  /** Armies and generals: everything but aircraft and ships. */
  readonly count: number;
  readonly defence: number;
  readonly factionId: FactionId;
  /** The side's flag, drawn on its marker's box and pip; a side without one shows a field in its colour. */
  readonly flag?: FactionDefinition["flag"];
  /** On a contested place, whether this side attacks or defends there. */
  readonly role?: StandingRoleKind;
  /** Ships here: their figures are in `attack` and `defence` with the armies', and the count prints after them. */
  readonly ships?: number;
}

/** The one marker of a territory, with a row for each side there. */
export interface TerritoryMarker {
  readonly rows: readonly MarkerRow[];
  readonly territoryId: TerritoryId;
}

/**
 * Every place with units in it (territories in the scenario's order, then the sea zones), each
 * with one row per side in the scenario's faction order. Armies' and ships' values are summed as
 * their counters were (`groupFigures`); aircraft are only counted. On a contested place the marker reads attacker to
 * defender: the attacking sides first, then the defender, then any other.
 */
export function territoryMarkers(scenario: Scenario, game: GameState): readonly TerritoryMarker[] {
  const byPlace = new Map<TerritoryId, Map<FactionId, UnitState[]>>();
  for (const unit of Object.values(game.units)) {
    const sides = byPlace.get(unit.territoryId) ?? new Map<FactionId, UnitState[]>();
    sides.set(unit.factionId, [...(sides.get(unit.factionId) ?? []), unit]);
    byPlace.set(unit.territoryId, sides);
  }
  return placeIds(scenario).flatMap((placeId): TerritoryMarker[] => {
    const sides = byPlace.get(placeId);
    if (sides === undefined) return [];
    const rows = scenario.factions.flatMap((faction): MarkerRow[] => {
      const units = sides.get(faction.id);
      if (units === undefined) return [];
      const fighting = units.filter((unit) => unitKind(scenario, game.raised, unit.id) !== "air");
      const ships = fighting.filter((unit) => unitKind(scenario, game.raised, unit.id) === "naval").length;
      // Ships fight only at sea: in a port the figures are the soldiers', and the ships are only counted.
      const afloat = isSeaZone(scenario, placeId)
        ? fighting
        : fighting.filter((unit) => unitKind(scenario, game.raised, unit.id) !== "naval");
      const figures = afloat.length === 0 ? { attack: 0, defence: 0 } : groupFigures(scenario, game, afloat);
      return [
        {
          aircraft: units.length - fighting.length,
          attack: figures.attack,
          color: faction.color,
          count: fighting.length - ships,
          defence: figures.defence,
          factionId: faction.id,
          ...(faction.flag === undefined ? {} : { flag: faction.flag }),
          ...(ships === 0 ? {} : { ships })
        }
      ];
    });
    return [
      {
        rows: rows.length < 2 ? rows : byRole(rows, standingSides(scenario, game, placeId)),
        territoryId: placeId
      }
    ];
  });
}

/** The rows in role order, each attacker and the defender marked; the others keep their order after them. */
function byRole(rows: readonly MarkerRow[], sides: StandingSides | undefined): readonly MarkerRow[] {
  if (sides === undefined) return rows;
  const { attackers, defender } = sides;
  const rank = (row: MarkerRow): number => {
    const attacking = attackers.indexOf(row.factionId);
    if (attacking >= 0) return attacking;
    return row.factionId === defender ? attackers.length : attackers.length + 1;
  };
  const marked = rows.map((row): MarkerRow => {
    const role = roleOf(sides, row.factionId);
    return role === undefined ? row : { ...row, role };
  });
  // A stable sort: sides of equal rank keep the scenario's faction order.
  return [...marked].sort((a, b) => rank(a) - rank(b));
}

/**
 * A row's text: `12-23`, then `⚓2` for ships and `✈︎2` for aircraft; aircraft alone print only their count. The count
 * of armies is not printed ("×6 20-24" read as six times 20-24); the spoken name of
 * the marker still says it. At the compact level (`aircraft: false`) only the figures print; a
 * side with aircraft alone still prints its count, so its box is not empty.
 */
export function markerRowText(
  row: Pick<MarkerRow, "aircraft" | "attack" | "count" | "defence" | "ships">,
  options: { readonly aircraft?: boolean } = {}
): string {
  const ships = row.ships ?? 0;
  const armies =
    row.count === 0 && row.attack + row.defence === 0 ? [] : [`${String(row.attack)}-${String(row.defence)}`];
  const afloat =
    ships === 0 || (options.aircraft === false && row.count > 0) ? [] : [`${glyphs.anchor}${String(ships)}`];
  const aircraft =
    row.aircraft === 0 || (options.aircraft === false && row.count > 0)
      ? []
      : [`${glyphs.plane}${String(row.aircraft)}`];
  return [...armies, ...afloat, ...aircraft].join(" ");
}

/** Sizes of a marker, from its text size in pixels (`--text-small`). */
export interface MarkerMetrics {
  /** Level 2 (compact): a side's box height, flag height and the space between boxes. */
  readonly compact: { readonly flag: number; readonly gap: number; readonly row: number };
  /** The flag's height in a level 1 row. */
  readonly flag: number;
  /** Over-estimates a bold, tabular glyph so the text never spills out of its box. */
  readonly glyph: number;
  readonly padding: number;
  /** Level 3: the smallest and largest pip, in pixels across; `floor` is the least a pip is ever drawn at, where nothing larger fits. */
  readonly pip: {
    readonly arrow: number;
    readonly floor: number;
    readonly gap: number;
    readonly max: number;
    readonly min: number;
  };
  readonly row: number;
  /** The small text size in pixels (`--text-small`): map names print at it, so they grow under Large. */
  readonly text: number;
}

/** The smallest text any marker prints, whatever the screen or the zoom (`--text-small` at its smallest). */
export const smallestText = 14;

export function markerMetrics(declaredPx: number): MarkerMetrics {
  // Marker text is set in pixels by the stylesheet and never scales with the map; this floors the size the layout assumes too.
  const textPx = Math.max(smallestText, declaredPx);
  return {
    // Flags are drawn a little large: at 16 px across, the Republic's bands and the North's cross must still read.
    compact: { flag: Math.round(textPx * 1.0), gap: 4, row: Math.round(textPx * 1.6) },
    flag: Math.round(textPx * 1.35),
    glyph: textPx * 0.64,
    padding: Math.round(textPx * 0.6),
    pip: {
      arrow: Math.round(textPx * 0.7),
      floor: textPx,
      gap: 2,
      max: Math.round(textPx * 2.2),
      min: Math.max(16, Math.round(textPx * 1.15))
    },
    row: Math.round(textPx * 2),
    text: textPx
  };
}

type Sizable = { readonly rows: readonly Pick<MarkerRow, "aircraft" | "attack" | "count" | "defence" | "ships">[] };

/** A flag's width over its height, as `Flag` draws it by default. */
const flagRatio = 1.5;

/** Level 1: the marker's box in screen pixels: as wide as its longest row, a row high for each side. */
export function markerSize(marker: Sizable, metrics: MarkerMetrics): MarkerSize {
  const longest = Math.max(...marker.rows.map((row) => markerRowText(row).length));
  const flag = Math.round(metrics.flag * flagRatio);
  return {
    height: marker.rows.length * metrics.row,
    width: Math.ceil(longest * metrics.glyph + 2 * metrics.padding + flag + 4)
  };
}

/** Level 2: a box for each side, one under another, with the flag and the figures only. */
export function compactSize(marker: Sizable, metrics: MarkerMetrics): MarkerSize {
  const longest = Math.max(...marker.rows.map((row) => markerRowText(row, { aircraft: false }).length));
  const { compact } = metrics;
  const flag = Math.round(compact.flag * flagRatio);
  const rows = marker.rows.length;
  return {
    height: rows * compact.row + (rows - 1) * compact.gap,
    width: Math.ceil(longest * metrics.glyph + 2 * Math.round(metrics.padding * 0.7) + flag + 4)
  };
}

/**
 * Level 3: a pip's diameter for a side, continuous between the smallest and largest pip by its
 * attack plus defence, against the strongest force on the map (`strongest`). Area follows
 * strength, so the diameter follows its square root.
 */
export function pipDiameter(
  row: Pick<MarkerRow, "attack" | "defence">,
  strongest: number,
  metrics: MarkerMetrics
): number {
  const share = strongest <= 0 ? 0 : Math.min(1, Math.max(0, (row.attack + row.defence) / strongest));
  return metrics.pip.min + (metrics.pip.max - metrics.pip.min) * Math.sqrt(share);
}

/** The strongest force of any side in any territory: attack plus defence. */
export function strongestForce(markers: readonly TerritoryMarker[]): number {
  return Math.max(0, ...markers.flatMap((marker) => marker.rows.map((row) => row.attack + row.defence)));
}

/** Level 3: the pips of a marker, side by side, attacker first, a small arrow between an attacker and the defender. */
export function pipsSize(
  marker: Sizable & { readonly rows: readonly Pick<MarkerRow, "attack" | "defence" | "role">[] },
  strongest: number,
  metrics: MarkerMetrics
): MarkerSize {
  const diameters = marker.rows.map((row) => pipDiameter(row, strongest, metrics));
  return pipRowSize(diameters, marker.rows, metrics);
}

/** Level 3 where nothing larger fits: every pip at its smallest. */
export function minimumPipsSize(
  marker: Sizable & { readonly rows: readonly Pick<MarkerRow, "role">[] },
  metrics: MarkerMetrics
): MarkerSize {
  return pipRowSize(
    marker.rows.map(() => metrics.pip.floor),
    marker.rows,
    metrics
  );
}

function pipRowSize(
  diameters: readonly number[],
  rows: readonly Pick<MarkerRow, "role">[],
  metrics: MarkerMetrics
): MarkerSize {
  const arrows = rows.filter((row, index) => index > 0 && row.role === "defender").length;
  const gaps = (diameters.length - 1) * metrics.pip.gap;
  return {
    height: Math.max(...diameters),
    width: diameters.reduce((sum, value) => sum + value, 0) + gaps + arrows * metrics.pip.arrow
  };
}

/** The marker every territory must hold at the deepest zoom: one side, `12-23`, with the flag: no aircraft, so the deepest zoom moves only by the flag. */
export const referenceRow = { aircraft: 0, attack: 12, count: 5, defence: 23 } as const;

export function referenceSize(metrics: MarkerMetrics): MarkerSize {
  return markerSize({ rows: [referenceRow] }, metrics);
}
