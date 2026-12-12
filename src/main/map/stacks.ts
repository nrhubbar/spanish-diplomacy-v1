import { placeIds } from "../engine/lookup";
import { findTypeOfUnit } from "../engine/units/lookup";
import type { FactionId, GameState, Scenario, TerritoryId, UnitId, UnitSymbol } from "../engine/types";
import type { MapPoint, MapRect } from "../scenarios/loader";
import { calloutBox, defaultCalloutRings, nearestPoint } from "./callouts";
import type { LandGrid } from "./shapes";
import { highlightedTerritoryId, type MapView } from "./view";

/** One unit of an opened stack: its NATO marker, whether it glows, whether a tap ticks it. */
export interface StackUnit {
  /** Selected for the next order: it glows. */
  readonly selected: boolean;
  readonly symbol: UnitSymbol | undefined;
  /** The viewer's own, on a screen that lets the map tick units. */
  readonly toggleable: boolean;
  readonly unitId: UnitId;
}

/** One side's units in an opened stack. */
export interface StackSide {
  readonly color: string;
  readonly factionId: FactionId;
  readonly units: readonly StackUnit[];
}

/** A stack opened on the map into its units, a row per side, the viewer's first. */
export interface OpenStack {
  readonly sides: readonly StackSide[];
  readonly territoryId: TerritoryId;
}

/**
 * The stacks the map opens into their units. The place the card is open on (or the
 * report is focused on), and every place holding a unit selected for the next order (an Invade's
 * forces), in the scenario's territory order. Places with no units open nothing.
 */
export function openStacks(
  scenario: Scenario,
  game: GameState,
  view: MapView,
  viewer: FactionId | undefined
): readonly OpenStack[] {
  const places = new Set<TerritoryId>();
  const highlighted = highlightedTerritoryId(view);
  if (highlighted !== undefined) places.add(highlighted);
  for (const unitId of view.selectedUnitIds) {
    const unit = game.units[unitId];
    if (unit !== undefined) places.add(unit.territoryId);
  }
  if (places.size === 0) return [];
  const toggles = view.onToggleUnit !== undefined;
  const factions = [
    ...scenario.factions.filter((faction) => faction.id === viewer),
    ...scenario.factions.filter((faction) => faction.id !== viewer)
  ];
  const units = Object.values(game.units);
  return placeIds(scenario).flatMap((placeId): OpenStack[] => {
    if (!places.has(placeId)) return [];
    const here = units.filter((unit) => unit.territoryId === placeId);
    const sides = factions.flatMap((faction): StackSide[] => {
      const own = here.filter((unit) => unit.factionId === faction.id);
      return own.length === 0
        ? []
        : [
            {
              color: faction.color,
              factionId: faction.id,
              units: own.map((unit) => ({
                selected: view.selectedUnitIds.has(unit.id),
                symbol: findTypeOfUnit(scenario, game.raised, unit.id)?.symbol,
                toggleable: toggles && unit.factionId === viewer,
                unitId: unit.id
              }))
            }
          ];
    });
    return sides.length === 0 ? [] : [{ sides, territoryId: placeId }];
  });
}

/** A small unit card's size and the room around it in an opened stack's column, in screen pixels (`_counters.scss`). */
export const unitCardMetrics = { gap: 4, height: 42, padding: 4, width: 96 } as const;

/** The screen room an opened stack's column of this many cards takes. */
export function columnSize(
  count: number,
  metrics: typeof unitCardMetrics = unitCardMetrics
): { readonly height: number; readonly width: number } {
  return {
    height: count * metrics.height + Math.max(0, count - 1) * metrics.gap + 2 * metrics.padding,
    width: metrics.width + 2 * metrics.padding
  };
}

/** Where an opened stack's column sits, in map units, and its leader line from the place. */
export interface StackColumn {
  readonly box: MapRect;
  readonly leader: { readonly from: MapPoint; readonly to: MapPoint };
}

/**
 * Each opened stack is one column of unit cards beside its
 * place, joined to it by a leader line, set out as a marker with no room is (`calloutBox`): clear
 * of every marker and of the columns placed before it, over the sea or open ground first. In map
 * units, so panning never moves a column; `scale` is screen pixels per map unit.
 */
export function stackColumns(
  stacks: readonly OpenStack[],
  spotOf: (territoryId: TerritoryId) => MapPoint,
  scale: number,
  options: {
    readonly avoid: readonly MapRect[];
    readonly focus?: MapRect;
    readonly gap: number;
    readonly land: LandGrid;
  }
): ReadonlyMap<TerritoryId, StackColumn> {
  const columns = new Map<TerritoryId, StackColumn>();
  const avoid = [...options.avoid];
  for (const stack of stacks) {
    const count = stack.sides.reduce((sum, side) => sum + side.units.length, 0);
    const size = columnSize(count);
    const from = spotOf(stack.territoryId);
    const box = calloutBox(from, { height: size.height / scale, width: size.width / scale }, avoid, {
      crowded: true,
      gap: options.gap / scale,
      land: options.land,
      rings: defaultCalloutRings,
      ...(options.focus === undefined ? {} : { focus: options.focus })
    });
    avoid.push(box);
    columns.set(stack.territoryId, { box, leader: { from, to: nearestPoint(box, from) } });
  }
  return columns;
}

/** The unit a tap on this element means, if it is one of a stack's tickable units. */
export function unitAt(target: Element, game: Pick<GameState, "units">): UnitId | undefined {
  const unitId = target.closest("[data-unit-id]")?.getAttribute("data-unit-id") as UnitId | null | undefined;
  return unitId === null || unitId === undefined || game.units[unitId] === undefined ? undefined : unitId;
}
