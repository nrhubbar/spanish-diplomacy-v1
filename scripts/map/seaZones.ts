// Sea zones for the europe-1805 map: coarse hand-authored polygons (longitude and latitude) are
// projected, given to water cells in priority order, clipped against land by leaving the land
// cells out, and traced back into outlines. Neighbouring zones share their borders exactly (each
// water cell has one owner) and no zone covers land. Offline and deterministic.
import { containsPoint, item, type Point, poleOfInaccessibility, ringArea, simplifyRing } from "./geometry.ts";

export type LonLat = readonly [number, number];

export interface SeaZoneSource {
  readonly anchor?: LonLat;
  readonly id: string;
  readonly name: string;
  readonly polygon: readonly LonLat[];
}

export interface Bounds {
  readonly height: number;
  readonly width: number;
  readonly x: number;
  readonly y: number;
}

export interface TracedZone {
  readonly anchor: Point;
  readonly id: string;
  readonly rings: readonly Point[][];
}

export interface TracedZones {
  /** Each shared border or open-sea edge once, as open polylines: what is stroked. The coast is not. */
  readonly edges: readonly (readonly Point[])[];
  readonly zones: readonly TracedZone[];
}

export interface TraceOptions {
  readonly bounds: Bounds;
  /** Kilometres per grid cell. */
  readonly cell: number;
  readonly isLand: (point: Point) => boolean;
  readonly project: (position: LonLat) => Point;
  /** The smallest ring kept, in square kilometres. */
  readonly minimumArea: number;
  readonly tolerance: number;
  readonly zones: readonly SeaZoneSource[];
}

/** The id of the zone owning each cell of a grid over `bounds`, or -1; land cells are never owned. */
export function ownGrid(options: TraceOptions): {
  readonly columns: number;
  readonly owner: Int16Array;
  readonly rows: number;
} {
  const { bounds, cell, isLand, project, zones } = options;
  const columns = Math.ceil(bounds.width / cell);
  const rows = Math.ceil(bounds.height / cell);
  const owner = new Int16Array(columns * rows).fill(-1);
  // 0 unknown, 1 land, 2 water.
  const known = new Uint8Array(columns * rows);
  zones.forEach((zone, index) => {
    const ring = zone.polygon.map(project);
    const xs = ring.map((point) => point.x);
    const ys = ring.map((point) => point.y);
    const first = Math.max(0, Math.floor((Math.min(...xs) - bounds.x) / cell));
    const last = Math.min(columns - 1, Math.floor((Math.max(...xs) - bounds.x) / cell));
    const top = Math.max(0, Math.floor((Math.min(...ys) - bounds.y) / cell));
    const bottom = Math.min(rows - 1, Math.floor((Math.max(...ys) - bounds.y) / cell));
    for (let row = top; row <= bottom; row += 1) {
      for (let column = first; column <= last; column += 1) {
        const at = row * columns + column;
        if (owner[at] !== -1) continue;
        const centre = { x: bounds.x + (column + 0.5) * cell, y: bounds.y + (row + 0.5) * cell };
        if (!containsPoint([ring], centre)) continue;
        if (known[at] === 0) known[at] = isLand(centre) ? 1 : 2;
        if (known[at] === 2) owner[at] = index;
      }
    }
  });
  return { columns, owner, rows };
}

const LAND = -2;
const OPEN = -1;

interface Segment {
  readonly from: number;
  readonly left: number;
  readonly right: number;
  readonly to: number;
}

/** A run of segments between two junctions, all with the same zone (or land or open sea) on each side. */
interface Chain {
  readonly left: number;
  readonly right: number;
  readonly vertices: readonly number[];
}

/** Douglas-Peucker over an open polyline; the end points stay. */
function simplifyOpen(points: readonly Point[], tolerance: number): Point[] {
  const first = points[0];
  const last = points[points.length - 1];
  if (first === undefined || last === undefined || points.length < 3) return [...points];
  const length = Math.hypot(last.x - first.x, last.y - first.y);
  let far = 0;
  let at = 0;
  points.forEach((point, index) => {
    const off =
      length === 0
        ? Math.hypot(point.x - first.x, point.y - first.y)
        : Math.abs((point.x - first.x) * (last.y - first.y) - (point.y - first.y) * (last.x - first.x)) / length;
    if (off > far) {
      far = off;
      at = index;
    }
  });
  if (far <= tolerance) return [first, last];
  return [
    ...simplifyOpen(points.slice(0, at + 1), tolerance).slice(0, -1),
    ...simplifyOpen(points.slice(at), tolerance)
  ];
}

/**
 * Every zone's outlines, simplified, with small specks dropped, and its unit anchor. Each border
 * is simplified once and both zones use it, so neighbours share their edges exactly.
 */
export function traceZones(options: TraceOptions): TracedZones {
  const { bounds, cell, isLand, minimumArea, project, tolerance, zones } = options;
  const { columns, owner, rows } = ownGrid(options);
  const stride = columns + 1;
  const place = (vertex: number): Point => ({
    x: bounds.x + (vertex % stride) * cell,
    y: bounds.y + Math.floor(vertex / stride) * cell
  });
  const at = (column: number, row: number): number => row * stride + column;
  const ownerAt = (column: number, row: number): number => {
    if (column < 0 || row < 0 || column >= columns || row >= rows) return OPEN;
    const found = owner[row * columns + column] ?? OPEN;
    if (found >= 0) return found;
    return isLand({ x: bounds.x + (column + 0.5) * cell, y: bounds.y + (row + 0.5) * cell }) ? LAND : OPEN;
  };

  // Every side between a zone's cell and a different neighbour, once, the zone on its right (clockwise).
  const segments: Segment[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const own = owner[row * columns + column] ?? OPEN;
      if (own < 0) continue;
      const sides = [
        [column, row - 1, at(column, row), at(column + 1, row)],
        [column + 1, row, at(column + 1, row), at(column + 1, row + 1)],
        [column, row + 1, at(column + 1, row + 1), at(column, row + 1)],
        [column - 1, row, at(column, row + 1), at(column, row)]
      ] as const;
      for (const [nextColumn, nextRow, from, to] of sides) {
        const other = ownerAt(nextColumn, nextRow);
        if (other === own || (other >= 0 && other < own)) continue;
        segments.push({ from, left: other, right: own, to });
      }
    }
  }

  // Chains: unbroken runs of segments with the same two sides, ending where anything else meets.
  const labels = (segment: Segment): string => `${String(segment.right)}|${String(segment.left)}`;
  const starting = new Map<string, number[]>();
  const ending = new Map<string, number[]>();
  segments.forEach((segment, index) => {
    const out = `${String(segment.from)}|${labels(segment)}`;
    const into = `${String(segment.to)}|${labels(segment)}`;
    starting.set(out, [...(starting.get(out) ?? []), index]);
    ending.set(into, [...(ending.get(into) ?? []), index]);
  });
  const successor = (index: number): number | undefined => {
    const segment = item(segments, index);
    const key = `${String(segment.to)}|${labels(segment)}`;
    const onward = starting.get(key) ?? [];
    return onward.length === 1 && (ending.get(key) ?? []).length === 1 ? onward[0] : undefined;
  };
  const hasPredecessor = new Set<number>();
  segments.forEach((_, index) => {
    const next = successor(index);
    if (next !== undefined) hasPredecessor.add(next);
  });
  const chains: Chain[] = [];
  const taken = new Set<number>();
  const follow = (first: number): void => {
    const vertices = [item(segments, first).from];
    let current: number | undefined = first;
    while (current !== undefined && !taken.has(current)) {
      taken.add(current);
      const segment = item(segments, current);
      vertices.push(segment.to);
      current = successor(current);
    }
    const head = item(segments, first);
    chains.push({ left: head.left, right: head.right, vertices });
  };
  segments.forEach((_, index) => {
    if (!hasPredecessor.has(index)) follow(index);
  });
  segments.forEach((_, index) => {
    if (!taken.has(index)) follow(index);
  });

  // Each chain is simplified once.
  const simplified = chains.map((chain) => {
    const points = chain.vertices.map(place);
    const closed = item(chain.vertices, 0) === item(chain.vertices, chain.vertices.length - 1);
    return {
      ...chain,
      closed,
      points: closed ? simplifyRing(points.slice(0, -1), tolerance) : simplifyOpen(points, tolerance)
    };
  });

  const key = (point: Point): string => `${point.x}|${point.y}`;
  const traced = zones.map((zone, index): TracedZone => {
    // Chains oriented with the zone on their right; the other side's are walked backwards.
    const mine = simplified.flatMap((chain) =>
      chain.right === index
        ? [{ closed: chain.closed, points: chain.points }]
        : chain.left === index
          ? [{ closed: chain.closed, points: [...chain.points].reverse() }]
          : []
    );
    const rings: Point[][] = mine.filter((entry) => entry.closed).map((entry) => entry.points);
    const open = mine.filter((entry) => !entry.closed);
    const used = new Set<number>();
    open.forEach((first, start) => {
      if (used.has(start)) return;
      used.add(start);
      const ring = [...first.points];
      for (;;) {
        const end = item(ring, ring.length - 1);
        if (key(end) === key(item(ring, 0)) && ring.length > 1) break;
        const nextIndex = open.findIndex(
          (entry, candidate) => !used.has(candidate) && key(item(entry.points, 0)) === key(end)
        );
        if (nextIndex < 0) break;
        used.add(nextIndex);
        ring.push(...item(open, nextIndex).points.slice(1));
      }
      rings.push(ring.slice(0, -1));
    });
    const kept = rings
      .filter((ring) => ring.length >= 3 && Math.abs(ringArea(ring)) >= minimumArea)
      .sort((left, right) => Math.abs(ringArea(right)) - Math.abs(ringArea(left)));
    if (kept.length === 0) throw new Error(`Sea zone ${zone.id} has no water: check its polygon.`);
    const anchor = zone.anchor === undefined ? poleOfInaccessibility(kept, 1) : project(zone.anchor);
    if (!containsPoint(kept, anchor)) throw new Error(`Sea zone ${zone.id}: its anchor is not in the water.`);
    return { anchor, id: zone.id, rings: kept };
  });

  const edges = simplified.filter((chain) => chain.left !== LAND && !chain.closed).map((chain) => chain.points);
  return { edges, zones: traced };
}
