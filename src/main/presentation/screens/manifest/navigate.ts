import type { ItemId } from "../../../engine/types";
import type { TreeLayout } from "./layout";
import type { ManifestModel } from "./model";

/** An arrow key, as the way to go from one item to the next. */
export type Way = "ArrowDown" | "ArrowLeft" | "ArrowRight" | "ArrowUp";

export const ways: readonly string[] = ["ArrowDown", "ArrowLeft", "ArrowRight", "ArrowUp"];

/** The step along the way, in the drawing's own units: x grows to the right, y downward. */
const steps: Readonly<Record<Way, readonly [number, number]>> = {
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1]
};

/**
 * The item an arrow key moves to from an item. Right goes on to an item that needs this one and
 * Left back to one this needs, when there is one; otherwise, and for Up and Down, to the nearest
 * item that way, preferring the one most nearly straight on. Undefined at the edge.
 */
export function neighbour(model: ManifestModel, layout: TreeLayout, from: ItemId, way: Way): ItemId | undefined {
  const here = layout.spots.get(from);
  const node = model.byId.get(from);
  if (here === undefined || node === undefined) return undefined;
  const [sx, sy] = steps[way];
  const linked = (way === "ArrowRight" ? node.opens : way === "ArrowLeft" ? node.requires : []).filter((id) =>
    layout.spots.has(id)
  );
  const pool = linked.length > 0 ? linked : [...layout.spots.keys()].filter((id) => id !== from);
  const scored = pool.flatMap((id) => {
    const spot = layout.spots.get(id);
    if (spot === undefined) return [];
    const dx = (spot.x - here.x) * sx;
    const dy = (spot.y - here.y) * sy;
    const ahead = sx === 0 ? dy : dx;
    const aside = sx === 0 ? Math.abs(spot.x - here.x) : Math.abs(spot.y - here.y);
    return ahead > 0 ? [{ id, score: ahead + 3 * aside }] : [];
  });
  return scored.sort((a, b) => a.score - b.score)[0]?.id;
}
