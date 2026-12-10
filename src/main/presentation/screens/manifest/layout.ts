import type { BranchId, ItemId } from "../../../engine/types";
import type { ItemNode, ManifestModel } from "./model";

/**
 * Where the tree's items stand. Branches are lanes, one above the other, each with its name
 * above its first row; an item stands in the column of its depth (the chain of items it needs),
 * so reading left to right is reading the order things are done in. Units are the drawing's own
 * (the view zooms them), not pixels.
 */

export const NODE_WIDTH = 208;
export const NODE_HEIGHT = 108;
export const GAP_X = 40;
const GAP_Y = 20;
const LANE_HEAD = 44;
const LANE_GAP = 28;
/** A lane reaches this far past its items on each side. */
export const LANE_MARGIN = 16;

export interface Spot {
  readonly x: number;
  readonly y: number;
}

export interface LaneBox {
  readonly height: number;
  readonly id: BranchId;
  readonly name: string;
  readonly width: number;
  readonly x: number;
  readonly y: number;
}

export interface Link {
  readonly id: string;
  readonly source: ItemId;
  readonly target: ItemId;
}

export interface TreeLayout {
  readonly height: number;
  readonly lanes: readonly LaneBox[];
  readonly links: readonly Link[];
  readonly spots: ReadonlyMap<ItemId, Spot>;
  readonly width: number;
}

/** The layout of a model. */
export function layoutOf(model: ManifestModel): TreeLayout {
  const columns = Math.max(0, ...model.nodes.map((node) => node.depth)) + 1;
  const width = columns * NODE_WIDTH + (columns - 1) * GAP_X;
  const spots = new Map<ItemId, Spot>();
  const lanes: LaneBox[] = [];
  let top = 0;
  for (const lane of model.lanes) {
    const filled = new Map<number, number>();
    for (const id of lane.items) {
      const node = model.byId.get(id);
      if (node === undefined) continue;
      const row = filled.get(node.depth) ?? 0;
      filled.set(node.depth, row + 1);
      spots.set(id, { x: node.depth * (NODE_WIDTH + GAP_X), y: top + LANE_HEAD + row * (NODE_HEIGHT + GAP_Y) });
    }
    const rows = Math.max(1, ...filled.values());
    const height = LANE_HEAD + rows * NODE_HEIGHT + (rows - 1) * GAP_Y + LANE_MARGIN;
    lanes.push({ height, id: lane.id, name: lane.name, width: width + 2 * LANE_MARGIN, x: -LANE_MARGIN, y: top });
    top += height + LANE_GAP;
  }
  const links = model.nodes.flatMap((node) =>
    node.requires
      .filter((need) => spots.has(need))
      .map((need): Link => ({ id: `${need}->${node.id}`, source: need, target: node.id }))
  );
  return { height: Math.max(0, top - LANE_GAP), lanes, links, spots, width };
}

export interface Viewport {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

export interface Size {
  readonly height: number;
  readonly width: number;
}

/** The smallest zoom the first view may have: names stay readable (the fitted tree of 24 is a thumbnail). */
export const START_ZOOM = 0.65;
/** Two columns are shown only at a zoom this large or more: names stay readable. */
const READABLE = START_ZOOM;
export const MAX_START_ZOOM = 0.9;
const PAD = 24;

interface Box {
  readonly height: number;
  readonly width: number;
  readonly x: number;
  readonly y: number;
}

function viewportFor(boxes: readonly Box[], size: Size, floor: number): Viewport {
  const left = Math.min(...boxes.map((box) => box.x));
  const top = Math.min(...boxes.map((box) => box.y));
  const right = Math.max(...boxes.map((box) => box.x + box.width));
  const bottom = Math.max(...boxes.map((box) => box.y + box.height));
  const zoom = Math.min(
    MAX_START_ZOOM,
    Math.max(floor, Math.min((size.width - 2 * PAD) / (right - left), (size.height - 2 * PAD) / (bottom - top)))
  );
  return {
    x: size.width / 2 - ((left + right) / 2) * zoom,
    y: Math.max(PAD, size.height / 2 - ((top + bottom) / 2) * zoom),
    zoom
  };
}

/** The items to start on: what is in hand first (in progress, ordered, paused), then what may be started. */
export function nextOptions(model: ManifestModel): readonly ItemNode[] {
  const rank = (node: ItemNode): number =>
    node.mark === "active" || node.mark === "planned" ? 0 : node.mark === "paused" ? 1 : node.mark === "open" ? 2 : 9;
  return model.nodes.filter((node) => rank(node) < 9).sort((a, b) => rank(a) - rank(b));
}

/**
 * The first view: it starts at the top left of the branch of the first thing to do, and shows
 * whole columns only: two when the box is wide enough to read them, else one, larger. The next
 * column begins past the box edge, so no item is cut at the side, and `edgeCues` say the tree
 * goes on. The rows go on below.
 */
export function startViewport(model: ManifestModel, layout: TreeLayout, size: Size): Viewport {
  const first = nextOptions(model)[0];
  const spot = first === undefined ? undefined : layout.spots.get(first.id);
  const lane =
    layout.lanes.find(
      (candidate) => spot !== undefined && spot.y >= candidate.y && spot.y < candidate.y + candidate.height
    ) ?? layout.lanes[0];
  if (lane === undefined) return { x: PAD, y: PAD, zoom: 1 };
  const pitch = NODE_WIDTH + GAP_X;
  const columns = Math.max(1, Math.round((layout.width + GAP_X) / pitch));
  /** The zooms at which `count` whole columns show and the next begins past the edge. */
  const range = (count: number): { readonly high: number; readonly low: number } => ({
    high: (size.width - 2 * PAD) / ((count - 1) * pitch + NODE_WIDTH),
    low: columns > count ? (size.width - PAD) / (count * pitch) : 0
  });
  const two = range(Math.min(2, columns));
  const one = range(1);
  const pick = (found: { readonly high: number; readonly low: number }): number =>
    found.low > 0 && found.low <= found.high ? (found.low + found.high) / 2 : found.high;
  const zoom =
    columns > 1 && two.high >= READABLE && two.low <= two.high
      ? Math.min(MAX_START_ZOOM, pick(two))
      : Math.min(1.4, pick(one));
  return { x: PAD - lane.x * zoom, y: PAD - lane.y * zoom, zoom };
}

/** Which edges of the box the tree goes on past: a cue is drawn on each, so a cut item is never taken for the end. */
export function edgeCues(
  layout: TreeLayout,
  view: Viewport,
  size: Size
): { readonly bottom: boolean; readonly left: boolean; readonly right: boolean; readonly top: boolean } {
  const slack = 6;
  return {
    bottom: (layout.height + LANE_MARGIN) * view.zoom + view.y > size.height + slack,
    left: view.x < -LANE_MARGIN * view.zoom - slack,
    right: (layout.width + LANE_MARGIN) * view.zoom + view.x > size.width + slack,
    top: view.y < -slack
  };
}

/** The whole tree in view. */
export function wholeViewport(layout: TreeLayout, size: Size): Viewport {
  const all = [...layout.lanes.map((lane) => ({ height: lane.height, width: lane.width, x: lane.x, y: lane.y }))];
  return all.length === 0 ? { x: PAD, y: PAD, zoom: 1 } : viewportFor(all, size, 0.05);
}

/** A viewport that shows the spot centred, at this zoom. */
export function centredOn(spot: Spot, size: Size, zoom: number): Viewport {
  return {
    x: size.width / 2 - (spot.x + NODE_WIDTH / 2) * zoom,
    y: size.height / 2 - (spot.y + NODE_HEIGHT / 2) * zoom,
    zoom
  };
}
