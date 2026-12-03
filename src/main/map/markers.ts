import { unitKindIn } from "../engine/air/pieces";
import type { FactionId, GameState, Scenario, TerritoryId, UnitState } from "../engine/types";
import { groupFigures } from "../presentation/army";
import { glyphs } from "../presentation/glyphs";
import { roleOf, type StandingRoleKind, type StandingSides, standingSides } from "../presentation/standingRoles";
import type { MarkerSize } from "./shapes";

/** One side's forces in a territory, as its marker row prints them: `×5 12-23`. */
export interface MarkerRow {
  /** Aircraft based here, printed after the army figures. */
  readonly aircraft: number;
  readonly attack: number;
  readonly color: string;
  /** Armies and generals: everything but aircraft. */
  readonly count: number;
  readonly defence: number;
  readonly factionId: FactionId;
  /** Revision 4 (item 7): on a contested place, whether this side attacks or defends there. */
  readonly role?: StandingRoleKind;
}

/** U-11: the one marker of a territory, with a row for each side there. */
export interface TerritoryMarker {
  readonly rows: readonly MarkerRow[];
  readonly territoryId: TerritoryId;
}

/**
 * Every territory with units in it, in the scenario's territory order, each with one row per
 * side in the scenario's faction order. Armies' values are summed as their counters were
 * (`groupFigures`); aircraft are only counted. On a contested place the marker reads attacker to
 * defender (Revision 4, item 7): the attacking sides first, then the defender, then any other.
 */
export function territoryMarkers(scenario: Scenario, game: GameState): readonly TerritoryMarker[] {
  const byPlace = new Map<TerritoryId, Map<FactionId, UnitState[]>>();
  for (const unit of Object.values(game.units)) {
    const sides = byPlace.get(unit.territoryId) ?? new Map<FactionId, UnitState[]>();
    sides.set(unit.factionId, [...(sides.get(unit.factionId) ?? []), unit]);
    byPlace.set(unit.territoryId, sides);
  }
  return scenario.territories.flatMap((territory): TerritoryMarker[] => {
    const sides = byPlace.get(territory.id);
    if (sides === undefined) return [];
    const rows = scenario.factions.flatMap((faction): MarkerRow[] => {
      const units = sides.get(faction.id);
      if (units === undefined) return [];
      const armies = units.filter((unit) => unitKindIn(scenario, game.raised, unit.id) !== "air");
      const figures = armies.length === 0 ? { attack: 0, defence: 0 } : groupFigures(scenario, game, armies);
      return [{
        aircraft: units.length - armies.length,
        attack: figures.attack,
        color: faction.color,
        count: armies.length,
        defence: figures.defence,
        factionId: faction.id
      }];
    });
    return [{ rows: rows.length < 2 ? rows : byRole(rows, standingSides(scenario, game, territory.id)), territoryId: territory.id }];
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

/** A row's text: `×5 12-23`, then `✈2` for aircraft; aircraft alone print only their count. */
export function markerRowText(row: Pick<MarkerRow, "aircraft" | "attack" | "count" | "defence">): string {
  const armies = row.count === 0 ? [] : [`${glyphs.times}${String(row.count)} ${String(row.attack)}-${String(row.defence)}`];
  const aircraft = row.aircraft === 0 ? [] : [`${glyphs.plane}${String(row.aircraft)}`];
  return [...armies, ...aircraft].join(" ");
}

/** Sizes of a marker, from its text size in pixels (`--text-small`). */
export interface MarkerMetrics {
  /** Over-estimates a bold, tabular glyph so the text never spills out of its box. */
  readonly glyph: number;
  readonly padding: number;
  readonly row: number;
  /** The small text size in pixels (`--text-small`): map names print at it, so they grow under Large. */
  readonly text: number;
}

export function markerMetrics(textPx: number): MarkerMetrics {
  return { glyph: textPx * 0.64, padding: Math.round(textPx * 0.6), row: Math.round(textPx * 2), text: textPx };
}

/** The marker's box in screen pixels: as wide as its longest row, a row high for each side. */
export function markerSize(marker: { readonly rows: readonly Pick<MarkerRow, "aircraft" | "attack" | "count" | "defence">[] }, metrics: MarkerMetrics): MarkerSize {
  const longest = Math.max(...marker.rows.map((row) => markerRowText(row).length));
  return { height: marker.rows.length * metrics.row, width: Math.ceil(longest * metrics.glyph + 2 * metrics.padding) };
}

/** U-12: the marker every territory must hold at the deepest zoom: one side, `×5 12-23`. */
export const referenceRow = { aircraft: 0, attack: 12, count: 5, defence: 23 } as const;

export function referenceSize(metrics: MarkerMetrics): MarkerSize {
  return markerSize({ rows: [referenceRow] }, metrics);
}
