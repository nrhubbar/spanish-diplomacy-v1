import type { MapPoint, MapRect } from "../scenarios/loader";

/** A closed outline in map units; the last point joins the first. */
export type Ring = readonly MapPoint[];

/** A territory's area on the map: one or more rings, filled even-odd, and their bounds. */
export interface Shape {
  readonly bounds: MapRect;
  readonly rings: readonly Ring[];
}

const numberPattern = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/y;

/** How many numbers each path command takes; the last two (one for H and V) are the end point. */
const commandArity: Readonly<Record<string, number>> = { a: 7, c: 6, h: 1, l: 2, m: 2, q: 4, s: 4, t: 2, v: 1, z: 0 };

/** A command's numbers. An arc's two flags are single digits, which minified paths run together ("0110"). */
function readNumbers(command: string, text: string): readonly number[] {
  const values: number[] = [];
  const arc = command === "a" || command === "A";
  let at = 0;
  while (at < text.length) {
    const char = text.charAt(at);
    if (char === "," || char.trim() === "") {
      at += 1;
      continue;
    }
    const position = values.length % 7;
    if (arc && (position === 3 || position === 4) && (char === "0" || char === "1")) {
      values.push(Number(char));
      at += 1;
      continue;
    }
    numberPattern.lastIndex = at;
    const match = numberPattern.exec(text);
    if (match === null) break;
    values.push(Number(match[0]));
    at = numberPattern.lastIndex;
  }
  return values;
}

/**
 * The rings of an SVG path's data, in its own units. Lines are followed exactly; a curve or arc
 * contributes only its end point, which is close enough for fitting markers and finding the sea.
 * A path that stops part-way keeps the rings it finished.
 */
export function pathRings(data: string): readonly Ring[] {
  const rings: MapPoint[][] = [];
  let ring: MapPoint[] = [];
  let at: MapPoint = { x: 0, y: 0 };
  let start = at;
  const close = (): void => {
    if (ring.length >= 3) rings.push(ring);
    ring = [];
  };
  for (const [, command = "", text = ""] of data.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
    const lower = command.toLowerCase();
    const arity = commandArity[lower];
    if (arity === undefined) break;
    if (arity === 0) {
      close();
      at = start;
      continue;
    }
    const values = readNumbers(command, text);
    if (values.length === 0 || values.length % arity !== 0) break;
    const relative = command === lower;
    for (let group = 0; group < values.length; group += arity) {
      const last = (offset: number): number => values[group + arity - offset] ?? 0;
      const next: MapPoint =
        lower === "h"
          ? { x: (relative ? at.x : 0) + last(1), y: at.y }
          : lower === "v"
            ? { x: at.x, y: (relative ? at.y : 0) + last(1) }
            : { x: (relative ? at.x : 0) + last(2), y: (relative ? at.y : 0) + last(1) };
      // Pairs after a moveto's first are linetos (SVG 1.1, 9.3.3).
      if (lower === "m" && group === 0) {
        close();
        start = next;
      } else if (ring.length === 0) {
        // A subpath closed and carried on without a moveto starts again from its first point.
        ring.push(at);
      }
      ring.push(next);
      at = next;
    }
  }
  close();
  return rings;
}

/** The bounds of some rings. */
export function shapeOf(rings: readonly Ring[]): Shape {
  const points = rings.flat();
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { bounds: { height: Math.max(...ys) - y, width: Math.max(...xs) - x, x, y }, rings };
}

/** A circle as a polygon of `sides` sides, for territories drawn as a dot. */
export function circleShape(centre: MapPoint, radius: number, sides = 24): Shape {
  const ring = Array.from({ length: sides }, (_, index) => {
    const angle = (index / sides) * 2 * Math.PI;
    return { x: centre.x + radius * Math.cos(angle), y: centre.y + radius * Math.sin(angle) };
  });
  return shapeOf([ring]);
}

function* segments(shape: Shape): Generator<readonly [MapPoint, MapPoint]> {
  for (const ring of shape.rings) {
    for (let index = 0; index < ring.length; index += 1) {
      const from = ring[index];
      const to = ring[(index + 1) % ring.length];
      if (from !== undefined && to !== undefined) yield [from, to];
    }
  }
}

/** Whether a point lies in the shape, even-odd. */
export function insideShape(shape: Shape, point: MapPoint): boolean {
  const { bounds } = shape;
  if (
    point.x < bounds.x ||
    point.y < bounds.y ||
    point.x > bounds.x + bounds.width ||
    point.y > bounds.y + bounds.height
  )
    return false;
  let inside = false;
  for (const [a, b] of segments(shape)) {
    if (a.y > point.y !== b.y > point.y && point.x < a.x + ((point.y - a.y) * (b.x - a.x)) / (b.y - a.y))
      inside = !inside;
  }
  return inside;
}

/**
 * How far a point is from the shape's outline, measured so that a box of half-size
 * (aspect * r, r) centred there touches the outline: the room for a marker `aspect` times as wide
 * as it is tall. Zero outside the shape.
 */
export function roomAt(shape: Shape, point: MapPoint, aspect: number): number {
  if (!insideShape(shape, point)) return 0;
  let room = Number.POSITIVE_INFINITY;
  for (const [a, b] of segments(shape)) room = Math.min(room, boxDistance(point, a, b, aspect));
  return room;
}

/** The smallest r for which the box of half-size (aspect * r, r) at `point` meets the segment. */
function boxDistance(point: MapPoint, a: MapPoint, b: MapPoint, aspect: number): number {
  // In a space whose x is divided by the aspect the box is a square, and r is the Chebyshev distance.
  const ax = (a.x - point.x) / aspect;
  const ay = a.y - point.y;
  const bx = (b.x - a.x) / aspect;
  const by = b.y - a.y;
  const at = (t: number): number => Math.max(Math.abs(ax + t * bx), Math.abs(ay + t * by));
  // The distance is convex and piecewise linear in t, so its least value is at a breakpoint or an end.
  const breaks = [0, 1, -ax / bx, -ay / by, (ay - ax) / (bx - by), (-ay - ax) / (bx + by)];
  return Math.min(...breaks.filter((t) => Number.isFinite(t) && t >= 0 && t <= 1).map(at));
}

/** Where a marker sits inside its territory, and how much room it has there (`roomAt`). */
export interface MarkerSpot {
  readonly point: MapPoint;
  readonly room: number;
}

/**
 * The point of the shape with the most room for a marker of this aspect: the first of the
 * preferred points (a city, the anchor) unless a search of the shape finds clearly more room.
 * A coarse grid, then two finer grids around the best point so far. Deterministic.
 */
export function markerSpot(shape: Shape, aspect: number, preferred: readonly MapPoint[] = []): MarkerSpot {
  const { bounds } = shape;
  let best: MarkerSpot = { point: { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }, room: 0 };
  const consider = (point: MapPoint): void => {
    const room = roomAt(shape, point, aspect);
    if (room > best.room) best = { point, room };
  };
  const grid = (centre: MapPoint, width: number, height: number, steps: number): void => {
    for (let row = 0; row < steps; row += 1) {
      for (let column = 0; column < steps; column += 1) {
        consider({
          x: centre.x - width / 2 + ((column + 0.5) * width) / steps,
          y: centre.y - height / 2 + ((row + 0.5) * height) / steps
        });
      }
    }
  };
  grid(best.point, bounds.width, bounds.height, 12);
  for (const refine of [6, 18]) grid(best.point, bounds.width / refine, bounds.height / refine, 6);
  // A preferred point keeps the marker by its city when it has nearly as much room.
  const favourite = preferred
    .map((point) => ({ point, room: roomAt(shape, point, aspect) }))
    .find(({ room }) => room >= best.room * 0.8 && room > 0);
  return favourite ?? best;
}

/** A marker's size in screen pixels. */
export interface MarkerSize {
  readonly height: number;
  readonly width: number;
}

/**
 * The fewest screen pixels per map unit at which a marker of this size fits inside its spot,
 * whose room was measured for markers of `aspect`. Infinite when the spot has no room.
 */
export function fitScale(spot: MarkerSpot, aspect: number, size: MarkerSize): number {
  if (spot.room <= 0) return Number.POSITIVE_INFINITY;
  return Math.max(size.width / (2 * aspect * spot.room), size.height / (2 * spot.room));
}

/** Whether a box (in map units) lies wholly inside the shape: its centre inside, and no edge crossing it. */
export function boxInsideShape(shape: Shape, box: MapRect): boolean {
  if (!insideShape(shape, { x: box.x + box.width / 2, y: box.y + box.height / 2 })) return false;
  for (const [a, b] of segments(shape)) if (segmentMeetsBox(a, b, box)) return false;
  return true;
}

/** Liang-Barsky: whether the segment from a to b touches the box. */
function segmentMeetsBox(a: MapPoint, b: MapPoint, box: MapRect): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let low = 0;
  let high = 1;
  const edges: readonly (readonly [number, number])[] = [
    [-dx, a.x - box.x],
    [dx, box.x + box.width - a.x],
    [-dy, a.y - box.y],
    [dy, box.y + box.height - a.y]
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const t = q / p;
    if (p < 0) low = Math.max(low, t);
    else high = Math.min(high, t);
    if (low > high) return false;
  }
  return true;
}

/** Which cells of a coarse grid over the map are land, for placing callouts over the sea. */
export interface LandGrid {
  readonly bounds: MapRect;
  readonly cell: number;
  readonly cells: Uint8Array;
  readonly columns: number;
  readonly rows: number;
}

/** Fills a grid of about `across` cells wide with every shape, a scanline at each row's middle. */
export function landGrid(shapes: Iterable<Shape>, bounds: MapRect, across = 192): LandGrid {
  const cell = bounds.width / across;
  const columns = across;
  const rows = Math.ceil(bounds.height / cell);
  const cells = new Uint8Array(columns * rows);
  for (const shape of shapes) {
    const first = Math.max(0, Math.floor((shape.bounds.y - bounds.y) / cell));
    const last = Math.min(rows - 1, Math.floor((shape.bounds.y + shape.bounds.height - bounds.y) / cell));
    for (let row = first; row <= last; row += 1) {
      const y = bounds.y + (row + 0.5) * cell;
      const crossings: number[] = [];
      for (const [a, b] of segments(shape)) {
        if (a.y > y !== b.y > y) crossings.push(a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y));
      }
      crossings.sort((left, right) => left - right);
      for (let pair = 0; pair + 1 < crossings.length; pair += 2) {
        const from = Math.max(0, Math.ceil(((crossings[pair] ?? 0) - bounds.x) / cell - 0.5));
        const to = Math.min(columns - 1, Math.floor(((crossings[pair + 1] ?? 0) - bounds.x) / cell - 0.5));
        for (let column = from; column <= to; column += 1) cells[row * columns + column] = 1;
      }
    }
  }
  return { bounds, cell, cells, columns, rows };
}

/** Whether the grid cell under a map point is land; off the grid is open sea. */
export function isLand(grid: LandGrid, point: MapPoint): boolean {
  const column = Math.floor((point.x - grid.bounds.x) / grid.cell);
  const row = Math.floor((point.y - grid.bounds.y) / grid.cell);
  if (column < 0 || row < 0 || column >= grid.columns || row >= grid.rows) return false;
  return grid.cells[row * grid.columns + column] === 1;
}
