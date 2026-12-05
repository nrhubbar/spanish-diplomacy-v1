import { operationOn } from "../engine/actions";
import { requireUnitState } from "../engine/lookup";
import type { FactionId, ForecastBand, ForecastBands, GameState, Order, Scenario, TerritoryId, UnitId } from "../engine/types";
import { formatNumber, type MessageKey, t } from "../i18n";
import "../i18n/en/shell";
import { groupFigures } from "../presentation/army";
import { territoryName } from "../presentation/text";
import type { MapPoint } from "../scenarios/loader";
import type { SemanticLevel } from "./camera";
import type { MarkerMetrics } from "./markers";
import { intersects, type ScreenRect } from "./placement";
import { pointAlong, type RouteGroup, type RoutePoints, routeShape } from "./routes";
import type { MapView } from "./view";

/**
 * Milestone 5 Revision 1 (notes 1 and 6): planned attacks forecast on the map. Each planned line
 * into an enemy or contested place carries a box with the attack of its units and, at the deepest
 * zoom, the whole invasion's chance to take the place; the line is coloured by that chance. The
 * chance is the engine's (`operationOn`, the place card's forecast): every planned move into the
 * place and every planned Ground Support aircraft over it, against what holds it.
 */

/** The bands from worst to best, in the order the legend lists them. */
export const forecastBands: readonly ForecastBand[] = ["impossible", "unlikely", "even", "likely"];

/**
 * The band a chance falls in, read from the percentage the player sees (so a chance that prints
 * "30%" is even, and one that prints "0%" is impossible, whatever the float underneath).
 */
export function forecastBand(chance: number, bands: Pick<ForecastBands, "evenFrom" | "likelyFrom">): ForecastBand {
  const shown = Math.round(chance * 100);
  if (shown <= 0) return "impossible";
  if (shown < Math.round(bands.evenFrom * 100)) return "unlikely";
  return shown < Math.round(bands.likelyFrom * 100) ? "even" : "likely";
}

/** Each band's dash, in screen pixels, so colour is never the only cue. All are broken: solid lines are completed moves. */
export const bandDashes: Readonly<Record<ForecastBand, readonly number[]>> = {
  even: [8, 3, 2, 3],
  impossible: [0.5, 6],
  likely: [12, 3],
  unlikely: [3, 3]
};

/**
 * The whole invasion of one place by one side: its chance to take it and every unit counted. A
 * move into contested ground the side already fights in joins that fight: the engine gives it no
 * chance (the place card shows none either), so it has none here.
 */
export interface PlaceForecast {
  readonly chance?: number;
  readonly factionId: FactionId;
  readonly target: TerritoryId;
  readonly unitIds: readonly UnitId[];
}

/** The key of a place's forecast: the side, then the place. */
export const placeKey = (factionId: FactionId, target: TerritoryId): string => `${factionId}:${target}`;

/** Every planned order the forecast counts: the moves (a Withdraw drawn as its move) and the air missions. */
export function plannedOf(view: Pick<MapView, "plannedAirMissions" | "plannedOrders">): readonly Order[] {
  return [...view.plannedOrders, ...(view.plannedAirMissions ?? [])];
}

/** The last forecast worked out for each board, so panning and zooming never estimate again. */
const placeCache = new WeakMap<GameState, { readonly key: string; readonly forecasts: ReadonlyMap<string, PlaceForecast> }>();

/**
 * The forecast of every place the plan attacks, by `placeKey`: one per side and place with a
 * battle to fight there, or a contested place where it joins the fight. Moves into the side's own
 * place or an empty one have none. Kept per board and plan.
 */
export function placeForecasts(scenario: Scenario, state: GameState, planned: readonly Order[]): ReadonlyMap<string, PlaceForecast> {
  const key = `${scenario.id}|${JSON.stringify(planned)}`;
  const known = placeCache.get(state);
  if (known?.key === key) return known.forecasts;
  const forecasts = new Map<string, PlaceForecast>();
  for (const order of planned) {
    if (order.kind !== "move" && order.kind !== "withdraw") continue;
    const at = placeKey(order.factionId, order.to);
    if (forecasts.has(at)) continue;
    const operation = operationOn(scenario, state, order.factionId, order.to, planned);
    if (operation === undefined) continue;
    const place = { factionId: order.factionId, target: order.to, unitIds: operation.unitIds };
    if (operation.estimate.kind === "battle") forecasts.set(at, { ...place, chance: operation.estimate.takeChance });
    else if (operation.estimate.kind === "reinforcement" && state.control[order.to]?.kind === "contested") forecasts.set(at, place);
  }
  placeCache.set(state, { forecasts, key });
  return forecasts;
}

/** A planned attack line: its own units' attack and the invasion's chance (none when it joins a fight), in its band where the scenario has bands. */
export interface LineForecast {
  readonly attack: number;
  readonly band?: ForecastBand;
  readonly chance?: number;
  readonly count: number;
  readonly factionId: FactionId;
  readonly to: TerritoryId;
}

/**
 * The forecast of each planned route that is part of an attack, by route key. Its attack is its
 * own units' (counted as the map's unit box counts them); its chance is the whole invasion's, the
 * same on every line into the place.
 */
export function lineForecasts(scenario: Scenario, state: GameState, routes: readonly RouteGroup[], places: ReadonlyMap<string, PlaceForecast>, bands: ForecastBands | undefined): ReadonlyMap<string, LineForecast> {
  const lines = new Map<string, LineForecast>();
  for (const route of routes) {
    const place = route.kind === "planned" ? places.get(placeKey(route.factionId, route.to)) : undefined;
    if (place === undefined) continue;
    const counted = route.unitIds.filter((unitId) => place.unitIds.includes(unitId));
    if (counted.length === 0) continue;
    const { attack } = groupFigures(scenario, state, counted.map((unitId) => requireUnitState(state, unitId)));
    lines.set(route.key, {
      attack,
      ...(bands === undefined || place.chance === undefined ? {} : { band: forecastBand(place.chance, bands) }),
      ...(place.chance === undefined ? {} : { chance: place.chance }),
      count: counted.length,
      factionId: route.factionId,
      to: route.to
    });
  }
  return lines;
}

/** What an attack box shows: nothing, the attack, or the attack and the chance. */
export type AttackBoxRows = "none" | "attack" | "chance";

/**
 * Note 1.4: boxes show where district names show (from the operational zoom, as the district
 * names' layer does); the chance row only at the map's deepest zoom.
 */
export function attackBoxRows(level: SemanticLevel, zoom: number, maxZoom: number): AttackBoxRows {
  if (level === "overview") return "none";
  return zoom >= maxZoom - 0.001 ? "chance" : "attack";
}

/** Where along its line a box sits: halfway, and for later lanes between the same places, a little either side. */
export function laneShare(lane: number): number {
  const turn = lane % 3;
  return turn === 0 ? 0.5 : turn === 1 ? 0.35 : 0.65;
}

/** An attack box to place: its line's forecast, the line as drawn (map units) and where along it the box would sit. */
export interface AttackBoxSpot {
  readonly forecast: LineForecast;
  readonly key: string;
  readonly line: readonly MapPoint[];
  readonly share: number;
}

/** Each attack line as drawn (`routeShape`, `unit` map units to a pixel), with its box's first choice of place along it. */
export function attackBoxSpots(routes: readonly RouteGroup[], lines: ReadonlyMap<string, LineForecast>, points: RoutePoints, unit: number): readonly AttackBoxSpot[] {
  return routes.flatMap((route): AttackBoxSpot[] => {
    const forecast = lines.get(route.key);
    return forecast === undefined ? [] : [{ forecast, key: route.key, line: routeShape(route, points, unit).points, share: laneShare(route.lane) }];
  });
}

/** Whether a box shows its chance row: at the deepest zoom, when the line has a chance. */
export function showsChance(forecast: LineForecast, rows: AttackBoxRows): boolean {
  return rows === "chance" && forecast.chance !== undefined;
}

/** A box's size on screen, from the marker's sizes: the flag and the longest figure, and a second row for the chance. */
export function attackBoxSize(forecast: LineForecast, rows: AttackBoxRows, metrics: MarkerMetrics): { readonly height: number; readonly width: number } {
  const chance = showsChance(forecast, rows);
  const longest = Math.max(String(forecast.attack).length, chance ? 4 : 0);
  const { compact } = metrics;
  return { height: chance ? 2 * compact.row + 2 : compact.row, width: Math.ceil(longest * metrics.glyph + compact.flag * 1.5 + 20) };
}

/** An attack box placed on screen: its centre, in screen pixels. */
export interface PlacedAttackBox {
  readonly at: MapPoint;
  readonly forecast: LineForecast;
  readonly key: string;
}

/** The area two screen rectangles share. */
function overlap(a: ScreenRect, b: ScreenRect): number {
  const across = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const down = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return Math.max(0, across) * Math.max(0, down);
}

/** Where else along a line a box may go, nearest the middle first. */
const fallbackShares = [0.5, 0.35, 0.65, 0.25, 0.75, 0.15, 0.85] as const;

/**
 * Each box at its first choice along its line, or, where that would cover a marker (`obstacles`,
 * on screen) or a box placed before it, the next place along the line that is clear. On a line
 * with no clear place (a short one, under its own markers), the place it covers least.
 */
export function placeAttackBoxes(
  spots: readonly AttackBoxSpot[],
  toScreen: (point: MapPoint) => MapPoint,
  size: (forecast: LineForecast) => { readonly height: number; readonly width: number },
  obstacles: readonly ScreenRect[]
): readonly PlacedAttackBox[] {
  const taken: ScreenRect[] = [...obstacles];
  return spots.map((spot) => {
    const { height, width } = size(spot.forecast);
    const rectAt = (share: number): ScreenRect => {
      const at = toScreen(pointAlong(spot.line, share));
      return { height, width, x: at.x - width / 2, y: at.y - height / 2 };
    };
    const shares = [spot.share, ...fallbackShares.filter((share) => share !== spot.share)];
    const candidates = shares.map(rectAt);
    const covered = (candidate: ScreenRect): number => taken.reduce((sum, other) => sum + overlap(candidate, other), 0);
    const rect = candidates.find((candidate) => taken.every((other) => !intersects(candidate, other)))
      ?? candidates.reduce((best, candidate) => (covered(candidate) < covered(best) ? candidate : best));
    taken.push(rect);
    return { at: { x: rect.x + width / 2, y: rect.y + height / 2 }, forecast: spot.forecast, key: spot.key };
  });
}

const bandNames: Readonly<Record<ForecastBand, MessageKey>> = {
  even: "shell.forecast.even",
  impossible: "shell.forecast.impossible",
  likely: "shell.forecast.likely",
  unlikely: "shell.forecast.unlikely"
};

/** A box's spoken name: "Attack 42. 35% chance to take Madrid", or "Attack 12. Joining the fight for Aragón". */
export function describeAttackBox(scenario: Scenario, forecast: LineForecast): string {
  const place = territoryName(scenario, forecast.to);
  return forecast.chance === undefined
    ? t("shell.map.joinBox", { attack: forecast.attack, place })
    : t("shell.map.attackBox", { attack: forecast.attack, chance: formatNumber(forecast.chance, { style: "percent" }), place });
}

/** A line's spoken name: its units, their attack, the band (where the scenario has bands) and the chance. */
export function describeAttackLine(scenario: Scenario, forecast: LineForecast): string {
  const words = { attack: forecast.attack, place: territoryName(scenario, forecast.to), units: forecast.count };
  if (forecast.chance === undefined) return t("shell.map.joinLine", words);
  const chance = formatNumber(forecast.chance, { style: "percent" });
  return forecast.band === undefined ? t("shell.map.attackLinePlain", { ...words, chance }) : t("shell.map.attackLine", { ...words, band: t(bandNames[forecast.band]), chance });
}

/** The legend's words for a band, with the scenario's thresholds. */
export function bandLegend(band: ForecastBand, bands: Pick<ForecastBands, "evenFrom" | "likelyFrom">): string {
  const even = formatNumber(bands.evenFrom, { style: "percent" });
  const likely = formatNumber(bands.likelyFrom, { style: "percent" });
  switch (band) {
    case "impossible": return t("shell.legend.forecastImpossible");
    case "unlikely": return t("shell.legend.forecastUnlikely", { even });
    case "even": return t("shell.legend.forecastEven", { even, likely });
    case "likely": return t("shell.legend.forecastLikely", { likely });
  }
}
