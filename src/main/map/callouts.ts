import type { TerritoryId } from "../engine/types";
import type { MapPoint, MapRect } from "../scenarios/loader";
import { intersects } from "./placement";
import { fitScale, isLand, type LandGrid, type MarkerSize, type MarkerSpot } from "./shapes";

/** A marker to place: its territory's spot and the marker's size in screen pixels. */
export interface MarkerRequest {
  readonly size: MarkerSize;
  readonly spot: MarkerSpot;
  readonly territoryId: TerritoryId;
}

/** Where a marker is drawn, in map units. A callout has a leader line from its territory's spot. */
export interface MarkerPlacement {
  readonly box: MapRect;
  readonly inside: boolean;
  /** For a callout: from the territory's spot to the nearest point of the box. */
  readonly leader?: { readonly from: MapPoint; readonly to: MapPoint };
  readonly territoryId: TerritoryId;
}

export interface MarkerLayout {
  /**
   * Markers with no free room within reach at this zoom, folded into the nearest marker drawn:
   * by that marker's territory, the territories it counts for (a "+3" chip; zooming in shows them).
   */
  readonly folds: ReadonlyMap<TerritoryId, readonly TerritoryId[]>;
  /** Markers with no free room within reach of their territory at this zoom; zooming in shows them. */
  readonly hidden: readonly TerritoryId[];
  readonly placements: readonly MarkerPlacement[];
}

export interface CalloutOptions {
  /** Width over height of the markers the spots' rooms were measured for. */
  readonly aspect: number;
  /** The part of the map the camera frames at first: a callout that leaves it costs a ring more. */
  readonly focus?: MapRect;
  /** Screen pixels between a callout and anything else. */
  readonly gap: number;
  readonly land: LandGrid;
  /** How many rings of candidate spots to try around a territory before giving up. */
  readonly rings: number;
}

/** Three rings: further out, a leader line no longer reads as pointing at its territory. */
export const defaultCalloutRings = 3;

/** Sixteen directions, starting due east and going round. */
const directions = Array.from({ length: 16 }, (_, index) => ({
  x: Math.cos((index * Math.PI) / 8),
  y: Math.sin((index * Math.PI) / 8)
}));

/**
 * Every marker at this scale (screen pixels per map unit). A marker that fits its
 * territory sits inside, at its spot; those never overlap, as territories don't. The others, in
 * the order given, become callouts beside their territory: the free candidate that covers least
 * land (the sea and open space first), then the nearest. A callout never overlaps another
 * marker; one with no free candidate within `rings` is hidden until the player zooms in.
 * Everything is in map units and depends only on the scale, so panning never moves a marker.
 */
export function placeMarkers(requests: readonly MarkerRequest[], scale: number, options: CalloutOptions): MarkerLayout {
  const placements: MarkerPlacement[] = [];
  const hidden: TerritoryId[] = [];
  const sizeOf = (request: MarkerRequest) => ({
    height: request.size.height / scale,
    width: request.size.width / scale
  });
  const centred = (point: MapPoint, size: { readonly height: number; readonly width: number }): MapRect => ({
    ...size,
    x: point.x - size.width / 2,
    y: point.y - size.height / 2
  });
  const fits = (request: MarkerRequest) => scale >= fitScale(request.spot, options.aspect, request.size);
  for (const request of requests) {
    if (fits(request))
      placements.push({
        box: centred(request.spot.point, sizeOf(request)),
        inside: true,
        territoryId: request.territoryId
      });
  }
  const gap = options.gap / scale;
  for (const request of requests) {
    if (fits(request)) continue;
    const from = request.spot.point;
    const box = calloutBox(
      from,
      sizeOf(request),
      placements.map((placed) => placed.box),
      { ...options, gap }
    );
    if (box === undefined) {
      hidden.push(request.territoryId);
      continue;
    }
    placements.push({
      box,
      inside: false,
      leader: { from, to: nearestPoint(box, from) },
      territoryId: request.territoryId
    });
  }
  return { folds: foldHidden(requests, hidden, placements), hidden, placements };
}

type CalloutBoxOptions = Pick<CalloutOptions, "focus" | "gap" | "land" | "rings"> & { readonly crowded?: boolean };
type BoxSize = { readonly height: number; readonly width: number };

/**
 * Where a box set out beside a point goes, in map units: of the candidates in `rings`
 * rings of sixteen directions, the free one (clear of `avoid` by `gap`) that covers least land
 * (the sea and open space first), then the nearest. Undefined when none is free, unless
 * `crowded` is set: then the one that covers least of `avoid` (an opened stack's
 * column of unit cards is always drawn).
 */
export function calloutBox(
  from: MapPoint,
  size: BoxSize,
  avoid: readonly MapRect[],
  options: CalloutBoxOptions & { readonly crowded: true }
): MapRect;
export function calloutBox(
  from: MapPoint,
  size: BoxSize,
  avoid: readonly MapRect[],
  options: CalloutBoxOptions
): MapRect | undefined;
export function calloutBox(
  from: MapPoint,
  size: BoxSize,
  avoid: readonly MapRect[],
  options: CalloutBoxOptions
): MapRect | undefined {
  const { gap } = options;
  let best: { readonly box: MapRect; readonly score: number } | undefined;
  for (let ring = 0; ring < options.rings; ring += 1) {
    const out = ring * (size.height + gap);
    for (const direction of directions) {
      const box: MapRect = {
        ...size,
        x: from.x + direction.x * (size.width / 2 + gap + out) - size.width / 2,
        y: from.y + direction.y * (size.height / 2 + gap + out) - size.height / 2
      };
      const padded = { height: box.height + 2 * gap, width: box.width + 2 * gap, x: box.x - gap, y: box.y - gap };
      const covered = avoid.filter((other) => intersects(padded, other));
      if (covered.length > 0 && options.crowded !== true) continue;
      // Land costs two rings of distance: a callout goes a little further to sit over the sea.
      const score =
        landShare(options.land, box) * 2 +
        ring +
        (options.focus === undefined || within(box, options.focus) ? 0 : 1) +
        (covered.length === 0 ? 0 : 100 + overlapShare(box, covered));
      if (best === undefined || score < best.score) best = { box, score };
    }
  }
  return best?.box;
}

/** How much of a box the others cover, as a share of its area (each counted on its own). */
function overlapShare(box: MapRect, others: readonly MapRect[]): number {
  const area = Math.max(box.width * box.height, Number.EPSILON);
  return others.reduce((sum, other) => {
    const width = Math.min(box.x + box.width, other.x + other.width) - Math.max(box.x, other.x);
    const height = Math.min(box.y + box.height, other.y + other.height) - Math.max(box.y, other.y);
    return sum + (Math.max(0, width) * Math.max(0, height)) / area;
  }, 0);
}

/**
 * Each hidden marker is counted on the drawn marker
 * nearest its territory's spot (among those on screen, when given), the first placed winning a tie.
 */
export function foldHidden(
  requests: readonly MarkerRequest[],
  hidden: readonly TerritoryId[],
  placements: readonly MarkerPlacement[],
  /** Only markers drawn in this area (map units) can carry a count: one panned away would hide it. */
  within?: MapRect
): ReadonlyMap<TerritoryId, readonly TerritoryId[]> {
  const folds = new Map<TerritoryId, TerritoryId[]>();
  for (const id of hidden) {
    const spot = requests.find((request) => request.territoryId === id)?.spot.point;
    if (spot === undefined) continue;
    let host: MarkerPlacement | undefined;
    let nearest = Number.POSITIVE_INFINITY;
    for (const placement of placements) {
      if (within !== undefined && !intersects(placement.box, within)) continue;
      const distance = Math.hypot(
        placement.box.x + placement.box.width / 2 - spot.x,
        placement.box.y + placement.box.height / 2 - spot.y
      );
      if (distance < nearest) {
        nearest = distance;
        host = placement;
      }
    }
    if (host !== undefined) folds.set(host.territoryId, [...(folds.get(host.territoryId) ?? []), id]);
  }
  return folds;
}

/** How much of a box is land: the share of nine points over it that fall on land. */
function landShare(land: LandGrid, box: MapRect): number {
  let count = 0;
  for (const across of [0, 0.5, 1]) {
    for (const down of [0, 0.5, 1]) {
      if (isLand(land, { x: box.x + across * box.width, y: box.y + down * box.height })) count += 1;
    }
  }
  return count / 9;
}

function within(box: MapRect, area: MapRect): boolean {
  return (
    box.x >= area.x &&
    box.y >= area.y &&
    box.x + box.width <= area.x + area.width &&
    box.y + box.height <= area.y + area.height
  );
}

/** The point of the box nearest to a point outside it. */
export function nearestPoint(box: MapRect, point: MapPoint): MapPoint {
  return {
    x: Math.min(box.x + box.width, Math.max(box.x, point.x)),
    y: Math.min(box.y + box.height, Math.max(box.y, point.y))
  };
}
