import type { JSX } from "react";
import type { ScreenRect, ScreenSize } from "./placement";

/** What a screen asks the map to point at: a place, with the line to say (the map holds no English). */
export interface GuideView {
  /** False when something else announces the line (the tutorial's live region): the line is then not a status of its own. */
  readonly announce?: boolean;
  readonly closeLabel: string;
  /** A short figure beside the line ("3/6"). */
  readonly count?: string;
  readonly detail?: string;
  readonly onClose: () => void;
  readonly territoryId: string;
  readonly title: string;
}

interface GuideRingProps {
  readonly guide: GuideView;
  /** What the ring keeps off where it can: its own place's name and the boxes beside it. */
  readonly avoid?: readonly ScreenRect[];
  /** Markers and names on screen, which the line keeps off where it can. */
  readonly obstacles?: readonly ScreenRect[];
  /** The place's marker on screen, else its point (a zero-sized rectangle). */
  readonly target: ScreenRect;
  readonly viewport: ScreenSize;
}

/** Space between the ring and the line, and from the map's edges. */
const gap = 10;
const edge = 8;
/** The line's widest and its estimated height, to choose above or below before it is measured. */
const lineWidth = 260;
const fullLineHeight = 78;
/** A line of one sentence (the tutorial's) is shorter: its Skip is the tallest thing in it. */
const shortLineHeight = 60;
/** The ring stands this far off the marker, and is at least this wide round a bare point. */
const ringPad = 8;
const ringMin = 76;

/** The ring's rectangle: round the marker, with room, never smaller than a finger's reach. */
export function ringRect(target: ScreenRect, avoid: readonly ScreenRect[] = []): ScreenRect {
  // An ellipse round a box must reach past its corners.
  const width = Math.max(ringMin, target.width * ringReach + ringPad * 2);
  const height = Math.max(ringMin, target.height * ringReach + ringPad * 2);
  const centred: ScreenRect = {
    height,
    width,
    x: target.x + target.width / 2 - width / 2,
    y: target.y + target.height / 2 - height / 2
  };
  if (avoid.length === 0) return centred;
  // The ring may slide while it still holds the marker's corners: it keeps off its own place's
  // name and neighbouring boxes where there is room, and covers them only where there is none.
  const steps = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1];
  const slide = { x: (width - target.width) / 2, y: (height - target.height) / 2 };
  const cost = (rect: ScreenRect): number => avoid.reduce((sum, other) => sum + overlapArea(rect, other), 0);
  const candidates = steps
    .flatMap((fx) =>
      steps.map((fy) => ({
        distance: Math.hypot(fx, fy),
        rect: { ...centred, x: centred.x + fx * slide.x, y: centred.y + fy * slide.y }
      }))
    )
    .filter((candidate) => holds(candidate.rect, target));
  const [best] = candidates
    .map((candidate) => ({ ...candidate, cost: cost(candidate.rect) }))
    .sort((a, b) => a.cost - b.cost || a.distance - b.distance);
  return best?.rect ?? centred;
}

/** Whether the ellipse in `ring` holds every corner of `target`, with `ringHold` to spare. */
function holds(ring: ScreenRect, target: ScreenRect): boolean {
  const [cx, cy] = [ring.x + ring.width / 2, ring.y + ring.height / 2];
  const [a, b] = [ring.width / 2 - ringHold, ring.height / 2 - ringHold];
  return [target.x, target.x + target.width].every((x) =>
    [target.y, target.y + target.height].every((y) => ((x - cx) / a) ** 2 + ((y - cy) / b) ** 2 <= 1)
  );
}

/** How far past a marker's corners the ring reaches, as a multiple of the marker's size. */
const ringReach = 1.3;

/** The marker keeps at least this much room inside a ring that has slid off a name. */
const ringHold = 4;

/** A spot over the ring costs more than any pile of markers. */
const coversRing = 1e12;

function overlapArea(a: ScreenRect, b: ScreenRect): number {
  return (
    Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))
  );
}

/**
 * Where the line goes: the spot beside the ring, or along the top or bottom of the map, that
 * covers the least of the markers and names (`obstacles`), never any of the ring; ties go to the
 * first, nearest the ring. Always inside the map.
 */
export function linePlace(
  ring: ScreenRect,
  viewport: ScreenSize,
  obstacles: readonly ScreenRect[] = [],
  lineHeight = fullLineHeight
): { readonly left: number; readonly top: number; readonly width: number } {
  const width = Math.min(lineWidth, viewport.width - edge * 2);
  const clampX = (x: number): number => Math.max(edge, Math.min(x, viewport.width - edge - width));
  const clampY = (y: number): number => Math.max(edge, Math.min(y, viewport.height - edge - lineHeight));
  const centreX = ring.x + ring.width / 2 - width / 2;
  const centreY = ring.y + ring.height / 2 - lineHeight / 2;
  const spots = [
    { x: centreX, y: ring.y - gap - lineHeight },
    { x: centreX, y: ring.y + ring.height + gap },
    { x: ring.x - gap - width, y: centreY },
    { x: ring.x + ring.width + gap, y: centreY },
    { x: edge, y: edge },
    { x: viewport.width, y: edge },
    { x: centreX, y: edge },
    { x: edge, y: viewport.height },
    { x: viewport.width, y: viewport.height },
    { x: centreX, y: viewport.height }
  ].map((spot) => ({ height: lineHeight, width, x: clampX(spot.x), y: clampY(spot.y) }));
  const scored = spots.map((rect, order) => ({
    cost:
      overlapArea(rect, ring) > 0 ? coversRing : obstacles.reduce((sum, other) => sum + overlapArea(rect, other), 0),
    order,
    rect
  }));
  const [best] = scored.sort((a, b) => a.cost - b.cost || a.order - b.order);
  const rect = best === undefined || best.cost >= coversRing ? { ...spots[0], x: edge, y: edge } : best.rect;
  return { left: rect.x, top: rect.y, width };
}

/**
 * The first prompt on the map: a ring round a place and one short line beside it, in screen
 * space so both follow pan and zoom. The ring is decoration and lets taps through to the place;
 * the line is a status message with its own Close, and is not in the focus order until it is tabbed to.
 */
export function GuideRing({ avoid, guide, obstacles, target, viewport }: GuideRingProps): JSX.Element {
  const ring = ringRect(target, avoid);
  const line = linePlace(ring, viewport, obstacles, guide.detail === undefined ? shortLineHeight : fullLineHeight);
  return (
    <div className="guide-layer">
      <span
        aria-hidden="true"
        className="guide-ring"
        style={{ height: ring.height, left: ring.x, top: ring.y, width: ring.width }}
      />
      <div
        className="guide-line"
        data-short={guide.detail === undefined ? "" : undefined}
        {...(guide.announce === false ? {} : { role: "status" })}
        style={{ left: line.left, top: line.top, width: line.width }}
      >
        <div className="guide-words">
          <p className="guide-title">{guide.title}</p>
          {guide.detail === undefined ? null : <p className="guide-detail">{guide.detail}</p>}
        </div>
        {guide.count === undefined ? null : (
          <span aria-hidden="true" className="guide-count">
            {guide.count}
          </span>
        )}
        <button className="guide-close" data-guide-close="" type="button">
          {guide.closeLabel}
        </button>
      </div>
    </div>
  );
}
