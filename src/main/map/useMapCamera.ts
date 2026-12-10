import { type KeyboardEvent, type PointerEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  type Camera,
  type CameraBounds,
  cameraFor,
  cameraLimits,
  initialCamera,
  revealPoint,
  type ScreenArea,
  type Viewport,
  zoomCameraAt
} from "./camera";
import type { MapPoint, MapRect } from "../scenarios/loader";
import { idleGesture, pointerDown, pointerMove, pointerUp } from "./gesture";
import { classifyKeyTarget, mapKeyIntent, panKeyDown, shouldHandleMapKey } from "./keyboard";
import { keyCode, useKeyPan } from "./useKeyPan";

export interface MapCameraControls {
  readonly camera: Camera;
  /** True right after a drag, so the click that ends a drag does not select a territory. */
  readonly consumeDrag: () => boolean;
  readonly containerRef: (element: HTMLDivElement | null) => void;
  readonly onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  readonly onPointerCancel: (event: PointerEvent<HTMLDivElement>) => void;
  readonly onPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
  readonly onPointerMove: (event: PointerEvent<HTMLDivElement>) => void;
  readonly onPointerUp: (event: PointerEvent<HTMLDivElement>) => void;
  readonly reset: () => void;
  /** False until the container has been measured; layers render only once it is true. */
  readonly measured: boolean;
  /** Pans the least that brings a map point into a screen area (`revealPoint`). */
  readonly reveal: (point: MapPoint, area: ScreenArea) => void;
  readonly viewport: Viewport;
  /** Zooms about the middle by a factor. */
  readonly zoomBy: (factor: number) => void;
  /** Zooms by a factor about the point of a pointer event. */
  readonly zoomAt: (factor: number, at: { readonly clientX: number; readonly clientY: number }) => void;
}

/**
 * Where a turn's planning starts, and which turn it is for: a new key
 * frames the camera on the rectangle again (`cameraFor`).
 */
export interface HomeFrame {
  readonly key: string;
  readonly rect: MapRect;
}

const unmeasured: Viewport = { height: 0, insetBottom: 0, insetRight: 0, width: 0 };

/** How far in from the free area's edge a revealed place is brought. */
const revealMargin = 48;

/**
 * Owns the camera: measures the container, frames the focus area once, and turns wheel,
 * pointer (drag and pinch) and keyboard input into camera changes through the pure camera and
 * gesture modules. There are no zoom buttons.
 */
export function useMapCamera(
  bounds: CameraBounds,
  onSelect: (target: EventTarget | null) => void,
  home?: HomeFrame
): MapCameraControls {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState<Viewport>(unmeasured);
  const [camera, setCamera] = useState<Camera>(() => initialCamera(unmeasured, bounds));
  const gesture = useRef(idleGesture);
  const dragged = useRef(false);
  const framed = useRef<string | undefined>(undefined);
  const homeRect = useRef(home?.rect);
  useEffect(() => {
    homeRect.current = home?.rect;
  });
  const frameKey = home?.key ?? "";
  // Re-measures on resize; frames the map once, and again for each new home key (a new turn's
  // planning). The card host floats over the map, so it never changes the framing (the map
  // would jump each time a card opened).
  useEffect(() => {
    if (element === null) return undefined;
    const measure = (): void => {
      const next: Viewport = {
        height: element.clientHeight,
        insetBottom: 0,
        insetRight: 0,
        width: element.clientWidth
      };
      setViewport((current) => (current.width === next.width && current.height === next.height ? current : next));
      if (framed.current !== frameKey && next.width > 0) {
        framed.current = frameKey;
        const rect = homeRect.current;
        setCamera(rect === undefined ? initialCamera(next, bounds) : cameraFor(rect, next, bounds));
      }
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [element, bounds, frameKey]);

  useEffect(() => {
    if (element === null) return undefined;
    const handleWheel = (event: globalThis.WheelEvent): void => {
      // Non-passive so the page never scrolls while the pointer is over the map.
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      const focus = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      setCamera((current) =>
        zoomCameraAt(current, current.zoom * Math.exp(-event.deltaY * 0.0022), focus, viewport, bounds)
      );
    };
    element.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      element.removeEventListener("wheel", handleWheel);
    };
  }, [element, viewport, bounds]);

  const { panRef, startPan } = useKeyPan(setCamera, bounds, viewport);

  const local = useCallback(
    (event: { readonly clientX: number; readonly clientY: number }) => {
      const rect = element?.getBoundingClientRect();
      return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) };
    },
    [element]
  );

  // Keys zoom by a factor, so each press is as big a step at 40x as at 1x.
  const zoomBy = useCallback(
    (factor: number) => {
      const focus = { x: viewport.width / 2, y: viewport.height / 2 };
      setCamera((current) => zoomCameraAt(current, current.zoom * factor, focus, viewport, bounds));
    },
    [viewport, bounds]
  );

  const zoomAt = useCallback(
    (factor: number, at: { readonly clientX: number; readonly clientY: number }) => {
      const focus = local(at);
      setCamera((current) => zoomCameraAt(current, current.zoom * factor, focus, viewport, bounds));
    },
    [local, viewport, bounds]
  );

  const reset = useCallback(() => {
    setCamera(initialCamera(viewport, bounds));
  }, [viewport, bounds]);

  const reveal = useCallback(
    (point: MapPoint, area: ScreenArea) => {
      setCamera((current) => revealPoint(current, point, area, revealMargin, viewport, bounds));
    },
    [viewport, bounds]
  );

  const consumeDrag = useCallback(() => {
    const wasDrag = dragged.current;
    dragged.current = false;
    return wasDrag;
  }, []);

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      const intent = mapKeyIntent(event.key);
      if (intent === undefined || !shouldHandleMapKey(intent, classifyKeyTarget(event.target))) return;
      // A pan chord such as Cmd+D is a browser shortcut, and macOS sends no keyup for its key
      // while Cmd is down, so it would pan until the window lost focus.
      if (intent.kind === "pan" && (event.metaKey || event.ctrlKey || event.altKey)) return;
      event.preventDefault();
      switch (intent.kind) {
        case "select":
          onSelect(event.target);
          return;
        case "pan":
          // Auto-repeat is ignored: a held key already pans continuously.
          if (event.repeat) return;
          panRef.current = panKeyDown(panRef.current, keyCode(event), intent.direction);
          startPan();
          return;
        case "zoom-in":
          zoomBy(1 + cameraLimits.zoomStep);
          return;
        case "zoom-out":
          zoomBy(1 / (1 + cameraLimits.zoomStep));
          return;
        case "reset":
          reset();
      }
    },
    [onSelect, zoomBy, reset, startPan, panRef]
  );

  const onPointerDown = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (event.button > 0) return;
      if (event.target instanceof Element && event.target.closest("[data-map-control]") !== null) return;
      gesture.current = pointerDown(gesture.current, event.pointerId, local(event), camera);
    },
    [camera, local]
  );

  const onPointerMove = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      const result = pointerMove(gesture.current, event.pointerId, local(event), viewport, bounds);
      if (result.state.moved && !gesture.current.moved) event.currentTarget.setPointerCapture(event.pointerId);
      gesture.current = result.state;
      if (result.camera !== undefined) setCamera(result.camera);
    },
    [viewport, bounds, local]
  );

  const onPointerUp = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      dragged.current = gesture.current.moved;
      gesture.current = pointerUp(gesture.current, event.pointerId, camera);
      if (gesture.current.pointers.size === 0) gesture.current = idleGesture;
    },
    [camera]
  );

  const onPointerCancel = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      gesture.current = pointerUp(gesture.current, event.pointerId, camera);
    },
    [camera]
  );

  // A pointer let go off the map (a drag of units ended over the card, say) never reaches the
  // handlers above: forget it here, so the next touch does not pinch against a stale finger.
  const cameraNow = useRef(camera);
  useEffect(() => {
    cameraNow.current = camera;
  }, [camera]);
  useEffect(() => {
    const release = (event: globalThis.PointerEvent): void => {
      if (!gesture.current.pointers.has(event.pointerId)) return;
      gesture.current = pointerUp(gesture.current, event.pointerId, cameraNow.current);
      if (gesture.current.pointers.size === 0) gesture.current = idleGesture;
    };
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    return () => {
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
    };
  }, []);

  return {
    camera,
    consumeDrag,
    containerRef: setElement,
    onKeyDown,
    onPointerCancel,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    measured: viewport.width > 0,
    reset,
    reveal,
    viewport,
    zoomAt,
    zoomBy
  };
}
