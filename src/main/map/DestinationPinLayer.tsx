import type { JSX } from "react";
import type { TerritoryId } from "../engine/types";
import type { MapPoint } from "../scenarios/loader";
import { intersects, type ScreenRect, type ScreenSize } from "./placement";

interface DestinationPinLayerProps {
  /** Marker rectangles on screen, which the pins try not to cover. */
  readonly counters: readonly ScreenRect[];
  /** Screen position of each territory's name label, where its pin sits just above. */
  readonly labelAt: (territoryId: TerritoryId) => MapPoint;
  readonly pins: ReadonlyMap<TerritoryId, number>;
  /** The uncovered map, which every pin stays inside. */
  readonly viewport?: ScreenSize | undefined;
}

/** Plaques keep this far from the map's edges. */
const edgeMargin = 6;

/** Plaque height and an over-estimate of its glyph width at 12 px bold, in screen pixels. */
const plaqueHeight = 21;
const glyphWidth = 6.8;
/**
 * Where each plaque goes: above the territory's name, else below it, else beside it, then one
 * plaque further out, taking the first spot that covers no counter and no other plaque. Deterministic, in scenario order.
 */
export function placeOddsPlaques(
  entries: readonly { readonly at: MapPoint; readonly territoryId: TerritoryId; readonly text: string }[],
  counters: readonly ScreenRect[],
  viewport?: ScreenSize
): ReadonlyMap<TerritoryId, ScreenRect> {
  // Inside the uncovered map where a spot allows, then pulled in from the edges.
  const inside = (rect: ScreenRect) =>
    viewport === undefined ||
    (rect.x >= edgeMargin &&
      rect.y >= edgeMargin &&
      rect.x + rect.width <= viewport.width - edgeMargin &&
      rect.y + rect.height <= viewport.height - edgeMargin);
  const clamp = (rect: ScreenRect): ScreenRect =>
    viewport === undefined
      ? rect
      : {
          ...rect,
          x: Math.max(edgeMargin, Math.min(rect.x, viewport.width - edgeMargin - rect.width)),
          y: Math.max(edgeMargin, Math.min(rect.y, viewport.height - edgeMargin - rect.height))
        };
  const placed = new Map<TerritoryId, ScreenRect>();
  for (const { at, territoryId, text } of entries) {
    const width = text.length * glyphWidth + 18;
    const candidates: readonly ScreenRect[] = [
      { height: plaqueHeight, width, x: at.x - width / 2, y: at.y - 15 - plaqueHeight },
      { height: plaqueHeight, width, x: at.x - width / 2, y: at.y + 6 },
      { height: plaqueHeight, width, x: at.x + width / 2 + 8, y: at.y - 13 },
      { height: plaqueHeight, width, x: at.x - (width * 3) / 2 - 8, y: at.y - 13 },
      // A second ring, one plaque further out, before giving up on a free spot (a crowded map at its widest).
      { height: plaqueHeight, width, x: at.x - width / 2, y: at.y - 19 - plaqueHeight * 2 },
      { height: plaqueHeight, width, x: at.x - width / 2, y: at.y + 10 + plaqueHeight },
      { height: plaqueHeight, width, x: at.x + width / 2 + 8, y: at.y - 17 - plaqueHeight },
      { height: plaqueHeight, width, x: at.x - (width * 3) / 2 - 8, y: at.y - 17 - plaqueHeight },
      { height: plaqueHeight, width, x: at.x + width / 2 + 8, y: at.y - 9 + plaqueHeight },
      { height: plaqueHeight, width, x: at.x - (width * 3) / 2 - 8, y: at.y - 9 + plaqueHeight }
    ];
    const free = (rect: ScreenRect) => ![...counters, ...placed.values()].some((other) => intersects(rect, other));
    const [first] = candidates;
    const chosen = candidates.find((rect) => free(rect) && inside(rect)) ?? candidates.map(clamp).find(free) ?? first;
    if (chosen !== undefined) placed.set(territoryId, clamp(chosen));
  }
  return placed;
}

/**
 * A numbered pin on each target of the open list, by the territory's name, the same
 * number as its row in the card. Pins are decorative and let taps through to the territory,
 * whose tap does what the row does; the card's list is the one keyboard and screen readers use.
 */
export function DestinationPinLayer({ counters, labelAt, pins, viewport }: DestinationPinLayerProps): JSX.Element {
  const entries = [...pins].map(([territoryId, number]) => ({
    at: labelAt(territoryId),
    territoryId,
    text: `${String(number)}xx`
  }));
  const spots = placeOddsPlaques(entries, counters, viewport);
  return (
    <div aria-hidden="true" className="pin-layer">
      {[...pins].map(([territoryId, number]) => {
        const spot = spots.get(territoryId);
        return spot === undefined ? null : (
          <span
            className="target-pin"
            data-territory-id={territoryId}
            key={territoryId}
            style={{ left: spot.x, top: spot.y }}
          >
            {number}
          </span>
        );
      })}
    </div>
  );
}
