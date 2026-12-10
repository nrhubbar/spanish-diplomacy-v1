import { type JSX, useEffect, useState } from "react";
import { dockedWidth } from "../presentation/screens/breakpoints";
import type { ElementName } from "./machine";
import { bringIntoCard, findTarget } from "./targets";

interface Box {
  readonly height: number;
  readonly left: number;
  readonly top: number;
  readonly width: number;
}

interface ElementPointerProps {
  readonly count: string;
  /** What the control is named for, when the card holds several alike. */
  readonly detail?: string | undefined;
  readonly element: ElementName;
  readonly line: string;
  readonly onSkip: () => void;
  readonly place?: string;
  /** The Skip button's own words, and its longer name for assistive technology. */
  readonly skipLabel: string;
  readonly skipName: string;
  /** Changes with each step, so a new step brings its control into view again. */
  readonly stepKey: string;
}

/** Room round the control the ring stands in. */
const room = 4;
/** The line's height: its Skip is a full tap target. */
const lineHeight = 60;

function same(a: Box | undefined, b: Box | undefined): boolean {
  return (
    a === b ||
    (a !== undefined &&
      b !== undefined &&
      Math.abs(a.left - b.left) < 0.5 &&
      Math.abs(a.top - b.top) < 0.5 &&
      Math.abs(a.width - b.width) < 0.5 &&
      Math.abs(a.height - b.height) < 0.5)
  );
}

/** The control's box on screen, followed frame by frame (the card scrolls, the map pans, the text grows). */
function useBox(
  element: ElementName,
  place: string | undefined,
  detail: string | undefined,
  stepKey: string
): Box | undefined {
  const [box, setBox] = useState<Box | undefined>(undefined);
  useEffect(() => {
    let frame = 0;
    let last: HTMLElement | null = null;
    let kept: Box | undefined;
    const look = (): void => {
      const found = findTarget(element, place, document, detail);
      if (found !== last) {
        last = found;
        if (found !== null) bringIntoCard(found);
      }
      const rect = found?.getBoundingClientRect();
      const next: Box | undefined =
        rect === undefined ? undefined : { height: rect.height, left: rect.left, top: rect.top, width: rect.width };
      if (!same(kept, next)) {
        kept = next;
        setBox(next);
      }
      frame = requestAnimationFrame(look);
    };
    look();
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [detail, element, place, stepKey]);
  return box;
}

/**
 * A ring round a control in a card or the bottom bar, and the step's line along the map's top
 * (never over a card, the bars or the control). The ring is an outline round the control, so the
 * control stays in plain sight; the layer lets every press through but the Skip's.
 */
export function ElementPointer({
  count,
  detail,
  element,
  line,
  onSkip,
  place,
  skipLabel,
  skipName,
  stepKey
}: ElementPointerProps): JSX.Element | null {
  const box = useBox(element, place, detail, stepKey);
  const stage = document.querySelector(".game-stage")?.getBoundingClientRect();
  const width = Math.min(360, (stage?.width ?? window.innerWidth) - 16);
  // The line rides at the map's top, or, over the full-stage report whose header is there, at the foot above the bar; either way it gives way to the control it points at.
  const full =
    document.querySelector('.card-host[data-full="true"]') !== null && stage !== undefined && stage.width < dockedWidth;
  const high = (stage?.top ?? 0) + 8;
  const low = (stage?.bottom ?? window.innerHeight) - lineHeight - 8;
  const spots = full ? [low, high] : [high, low];
  const hides = (spot: number): boolean =>
    box !== undefined && box.top < spot + lineHeight + room && box.top + box.height > spot - room;
  const top = spots.find((spot) => !hides(spot)) ?? spots[0];
  return (
    <div className="tutorial-layer" data-element={element}>
      {box === undefined ? null : (
        <span
          aria-hidden="true"
          className="guide-ring tutorial-ring"
          style={{
            height: box.height + room * 2,
            left: box.left - room,
            top: box.top - room,
            width: box.width + room * 2
          }}
        />
      )}
      <div className="guide-line tutorial-line" data-short="" style={{ left: (stage?.left ?? 0) + 8, top, width }}>
        <div className="guide-words">
          <p className="guide-title">{line}</p>
        </div>
        <span aria-hidden="true" className="guide-count">
          {count}
        </span>
        <button aria-label={skipName} className="guide-close" onClick={onSkip} type="button">
          {skipLabel}
        </button>
      </div>
    </div>
  );
}
