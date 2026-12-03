import { type JSX, type PointerEvent, useEffect, useRef, useState } from "react";
import { useAppDispatch, useAppSelector } from "../../hooks";
import "../../i18n/en/shell";
import { useT } from "../../i18n/useT";
import { selectPaneWidth, setPaneWidth } from "../../state/displaySlice";
import { clampPaneWidth, paneDefaultWidth, paneKey, paneLimits } from "../../state/paneSize";

/** The stage the pane sits on, whose width bounds the pane (the window's, outside a stage). */
function stageOf(grip: Element | null): Element | null {
  return grip?.closest(".game-stage") ?? null;
}

/**
 * Revision 3 (item 22): the handle on the docked card pane's left edge, restored from rev 1.
 * Drag it, or use the arrow keys (Left widens), Home, End, and Enter (or a double click) for the
 * default. While dragging only the pane follows (through `--pane-width` on the root); the width
 * is kept with the display settings once the drag ends. The pane never takes more of the stage
 * than leaves 320 px of map, so the width read out is the one drawn on this stage.
 */
export function PaneGrip({ paneId }: { readonly paneId: string }): JSX.Element {
  const t = useT();
  const dispatch = useAppDispatch();
  const stored = useAppSelector(selectPaneWidth);
  const chosen = stored ?? paneDefaultWidth;
  const grip = useRef<HTMLDivElement>(null);
  const [stageWidth, setStageWidth] = useState(() => window.innerWidth);
  useEffect(() => {
    const stage = stageOf(grip.current);
    if (stage === null) return undefined;
    const observer = new ResizeObserver(() => { setStageWidth(stage.clientWidth); });
    observer.observe(stage);
    return () => { observer.disconnect(); };
  }, []);
  const limits = paneLimits(stageWidth);
  const width = clampPaneWidth(chosen, stageWidth);
  const drag = useRef<{ readonly from: number; width: number } | undefined>(undefined);
  const draw = (drawn: number): void => { document.documentElement.style.setProperty("--pane-width", `${String(drawn)}px`); };
  const choose = (next: number | undefined): void => {
    // The display settings write the root's variable; with the default, the stylesheet's own comes back.
    dispatch(setPaneWidth(next));
  };
  const end = (): void => {
    if (drag.current === undefined) return;
    const dropped = drag.current.width;
    drag.current = undefined;
    if (dropped !== width) choose(dropped);
  };
  /** The gesture was taken away (cancelled, or its capture lost): the pane goes back to its width. */
  const revert = (): void => {
    if (drag.current === undefined) return;
    drag.current = undefined;
    if (stored === undefined) document.documentElement.style.removeProperty("--pane-width");
    else draw(stored);
  };
  return (
    <div
      aria-controls={paneId}
      aria-label={t("shell.card.width")}
      aria-orientation="vertical"
      aria-valuemax={limits.max}
      aria-valuemin={limits.min}
      aria-valuenow={width}
      aria-valuetext={t("shell.card.widthValue", { width })}
      className="pane-grip"
      onDoubleClick={() => { choose(undefined); }}
      onKeyDown={(event) => {
        const next = paneKey(event.key, width, stageWidth);
        if (next === undefined) return;
        event.preventDefault();
        event.stopPropagation();
        choose(next === "reset" ? undefined : next);
      }}
      onLostPointerCapture={revert}
      onPointerCancel={revert}
      onPointerDown={(event: PointerEvent<HTMLDivElement>) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { from: event.clientX, width };
      }}
      onPointerMove={(event: PointerEvent<HTMLDivElement>) => {
        if (drag.current === undefined) return;
        drag.current.width = clampPaneWidth(width + drag.current.from - event.clientX, stageWidth);
        draw(drag.current.width);
      }}
      onPointerUp={end}
      ref={grip}
      role="separator"
      tabIndex={0}
    />
  );
}
