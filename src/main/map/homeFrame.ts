import type { FactionId, GameState, TerritoryId } from "../engine/types";
import type { MapRect } from "../scenarios/loader";
import { surroundingRect } from "./camera";
import type { Shape } from "./shapes";

/** Room around the player's ground, as a share of its longer side. */
const homeMargin = 0.12;

/** Room round the prompted place and its neighbours, a share of the longer side. */
const promptMargin = 0.15;

/**
 * A frame with more places than this is too crowded to read on a phone, so the prompt's frame
 * narrows to the prompted place and its neighbours. A smaller one (Spain's whole campaign, 16) stays whole.
 */
export const crowdedFrame = 24;

/** The prompt's frame is at least this share of the focus on each side. */
const minShare = 0.22;

/** A held place counts as "nearby" within this many of the prompted place's longer sides, centre to centre. */
const nearbyReach = 1.2;

/**
 * The box around every territory the viewer holds or is fighting for, plus
 * a margin: where each turn's planning starts (`cameraFor` keeps it no wider than the focus).
 * `also` adds places that must be in view. Undefined when nothing is drawn on the map.
 *
 * When the first prompt points at a place (`also`) and the whole frame is crowded
 * (`crowdedFrame`), the frame is the prompted place with the viewer's nearby ground round it,
 * never smaller than a share of the map's `focus`, so the place a finger must find is in the middle and large,
 * instead of a crop of the whole of France and its far holdings.
 */
export function homeRect(
  game: Pick<GameState, "control">,
  viewer: FactionId,
  shapes: ReadonlyMap<TerritoryId, Shape>,
  also: readonly TerritoryId[] = [],
  focus?: { readonly height: number; readonly width: number }
): MapRect | undefined {
  const held = Object.entries(game.control).filter(([, control]) =>
    control.kind === "controlled" ? control.factionId === viewer : control.factionIds.includes(viewer)
  );
  // `also`: places the screen needs in view (the first prompt's), held or not.
  const ids = [...new Set([...held.map(([id]) => id as TerritoryId), ...also])];
  const boundsOf = (list: readonly TerritoryId[]): MapRect[] =>
    list.flatMap((id) => {
      const shape = shapes.get(id);
      return shape === undefined ? [] : [shape.bounds];
    });
  const whole = surroundingRect(boundsOf(ids), homeMargin);
  const prompted = also.flatMap((id) => shapes.get(id)?.bounds ?? []);
  if (whole === undefined || focus === undefined || prompted.length === 0 || placesIn(whole, shapes) <= crowdedFrame)
    return whole;
  const core = surroundingRect(prompted, 0);
  if (core === undefined) return whole;
  const reach = Math.max(core.width, core.height) * nearbyReach;
  const centre = { x: core.x + core.width / 2, y: core.y + core.height / 2 };
  const near = held
    .map(([id]) => id as TerritoryId)
    .filter((id) => {
      const bounds = shapes.get(id)?.bounds;
      return (
        bounds !== undefined &&
        Math.hypot(bounds.x + bounds.width / 2 - centre.x, bounds.y + bounds.height / 2 - centre.y) <= reach
      );
    });
  const local = surroundingRect(boundsOf([...new Set([...near, ...also])]), promptMargin);
  if (local === undefined) return whole;
  // Centred on the prompted place, wide enough for the ground round it, and not so deep that the place sits alone.
  const halfWidth = Math.max(centre.x - local.x, local.x + local.width - centre.x, (focus.width * minShare) / 2);
  const halfHeight = Math.max(centre.y - local.y, local.y + local.height - centre.y, (focus.height * minShare) / 2);
  return { height: halfHeight * 2, width: halfWidth * 2, x: centre.x - halfWidth, y: centre.y - halfHeight };
}

/** How many places have their centre inside the rectangle. */
function placesIn(rect: MapRect, shapes: ReadonlyMap<TerritoryId, Shape>): number {
  return [...shapes.values()].filter(({ bounds }) => {
    const [x, y] = [bounds.x + bounds.width / 2, bounds.y + bounds.height / 2];
    return x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height;
  }).length;
}
