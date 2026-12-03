import type { FactionId, GameState, TerritoryId } from "../engine/types";
import type { MapRect } from "../scenarios/loader";
import { surroundingRect } from "./camera";
import type { Shape } from "./shapes";

/** Room around the player's ground, as a share of its longer side. */
const homeMargin = 0.12;

/**
 * Revision 3 (item 20): the box around every territory the viewer holds or is fighting for, plus
 * a margin: where each turn's planning starts (`cameraFor` keeps it no wider than the focus).
 * Undefined when the viewer holds nothing drawn on the map.
 */
export function homeRect(game: Pick<GameState, "control">, viewer: FactionId, shapes: ReadonlyMap<TerritoryId, Shape>): MapRect | undefined {
  const held = Object.entries(game.control).filter(([, control]) => (control.kind === "controlled" ? control.factionId === viewer : control.factionIds.includes(viewer)));
  return surroundingRect(held.flatMap(([id]) => {
    const shape = shapes.get(id as TerritoryId);
    return shape === undefined ? [] : [shape.bounds];
  }), homeMargin);
}
