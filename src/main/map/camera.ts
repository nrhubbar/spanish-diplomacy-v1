import type { MapPoint, MapRect } from "../scenarios/loader";

/**
 * Camera in map coordinates. `zoom` is relative to the scale that fits the map's focus area
 * into the unobscured viewport, so a camera stays meaningful across resizes.
 */
export interface Camera {
  readonly centerX: number;
  readonly centerY: number;
  readonly zoom: number;
}

export interface Viewport {
  readonly height: number;
  /** Height of a bottom overlay (the mobile pane bar) that framing should avoid. */
  readonly insetBottom: number;
  /** Width of the right-hand overlay (the open pane) that framing should avoid. */
  readonly insetRight: number;
  readonly width: number;
}

export interface ViewportInsets {
  readonly bottom: number;
  readonly right: number;
}

export interface CameraBounds {
  readonly content: MapRect;
  /**
   * The deepest zoom, in screen pixels per map unit: where a marker fits the map's
   * smallest territory (`mapFit`). Without it the camera stops at four times the framing.
   */
  readonly deepestScale?: number;
  readonly focus: MapRect;
}

export type SemanticLevel = "overview" | "operational" | "detail";

export const cameraLimits = { maxZoom: 4, minZoom: 1, zoomStep: 0.25 } as const;

/** The deepest camera zoom for this viewport: the map's deepest scale over the framing scale. */
export function maxZoomFor(viewport: Viewport, bounds: CameraBounds): number {
  if (bounds.deepestScale === undefined) return cameraLimits.maxZoom;
  return Math.max(cameraLimits.minZoom, bounds.deepestScale / fitScale(viewport, bounds));
}

function fitScale(viewport: Viewport, bounds: CameraBounds): number {
  const usableWidth = Math.max(1, viewport.width - viewport.insetRight);
  const usableHeight = Math.max(1, viewport.height - viewport.insetBottom);
  return Math.max(0.0001, Math.min(usableWidth / bounds.focus.width, usableHeight / bounds.focus.height));
}

export function pixelsPerUnit(camera: Camera, viewport: Viewport, bounds: CameraBounds): number {
  return fitScale(viewport, bounds) * camera.zoom;
}

/** Frames the focus area in the part of the viewport the pane does not cover. */
export function initialCamera(viewport: Viewport, bounds: CameraBounds): Camera {
  const scale = fitScale(viewport, bounds);
  return {
    centerX: bounds.focus.x + bounds.focus.width / 2 + viewport.insetRight / 2 / scale,
    centerY: bounds.focus.y + bounds.focus.height / 2 + viewport.insetBottom / 2 / scale,
    zoom: 1
  };
}

/**
 * Frames a map rectangle (the player's own ground) in the viewport, centred
 * on it and zoomed to fit it, but never deeper than the map allows. A box wider or taller than the
 * scenario's focus gets the focus framing instead (`initialCamera`, also what Reset does).
 */
export function cameraFor(rect: MapRect, viewport: Viewport, bounds: CameraBounds): Camera {
  if (rect.width > bounds.focus.width || rect.height > bounds.focus.height) return initialCamera(viewport, bounds);
  const usableWidth = Math.max(1, viewport.width - viewport.insetRight);
  const usableHeight = Math.max(1, viewport.height - viewport.insetBottom);
  const scale = Math.min(usableWidth / Math.max(1e-6, rect.width), usableHeight / Math.max(1e-6, rect.height));
  return clampCamera(
    {
      centerX: rect.x + rect.width / 2,
      centerY: rect.y + rect.height / 2,
      zoom: scale / fitScale(viewport, bounds)
    },
    bounds,
    viewport
  );
}

/** The smallest rectangle around these, grown by `margin` (a share of its longer side) on every side; undefined for none. */
export function surroundingRect(rects: Iterable<MapRect>, margin: number): MapRect | undefined {
  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (const rect of rects) {
    left = Math.min(left, rect.x);
    top = Math.min(top, rect.y);
    right = Math.max(right, rect.x + rect.width);
    bottom = Math.max(bottom, rect.y + rect.height);
  }
  if (left > right) return undefined;
  const pad = Math.max(right - left, bottom - top) * margin;
  return { height: bottom - top + pad * 2, width: right - left + pad * 2, x: left - pad, y: top - pad };
}

export function clampCamera(camera: Camera, bounds: CameraBounds, viewport: Viewport): Camera {
  const { content } = bounds;
  return {
    centerX: Math.min(content.x + content.width, Math.max(content.x, camera.centerX)),
    centerY: Math.min(content.y + content.height, Math.max(content.y, camera.centerY)),
    zoom: Math.min(maxZoomFor(viewport, bounds), Math.max(cameraLimits.minZoom, camera.zoom))
  };
}

export function visibleRect(camera: Camera, viewport: Viewport, bounds: CameraBounds): MapRect {
  const scale = pixelsPerUnit(camera, viewport, bounds);
  const width = viewport.width / scale;
  const height = viewport.height / scale;
  return { height, width, x: camera.centerX - width / 2, y: camera.centerY - height / 2 };
}

export function mapToScreen(point: MapPoint, camera: Camera, viewport: Viewport, bounds: CameraBounds): MapPoint {
  const scale = pixelsPerUnit(camera, viewport, bounds);
  return {
    x: (point.x - camera.centerX) * scale + viewport.width / 2,
    y: (point.y - camera.centerY) * scale + viewport.height / 2
  };
}

export function screenToMap(point: MapPoint, camera: Camera, viewport: Viewport, bounds: CameraBounds): MapPoint {
  const scale = pixelsPerUnit(camera, viewport, bounds);
  return {
    x: (point.x - viewport.width / 2) / scale + camera.centerX,
    y: (point.y - viewport.height / 2) / scale + camera.centerY
  };
}

export function panCamera(
  camera: Camera,
  deltaX: number,
  deltaY: number,
  viewport: Viewport,
  bounds: CameraBounds
): Camera {
  const scale = pixelsPerUnit(camera, viewport, bounds);
  return clampCamera(
    { ...camera, centerX: camera.centerX - deltaX / scale, centerY: camera.centerY - deltaY / scale },
    bounds,
    viewport
  );
}

/** Zooms while keeping the map point under `focus` (screen pixels) fixed. */
export function zoomCameraAt(
  camera: Camera,
  zoom: number,
  focus: MapPoint,
  viewport: Viewport,
  bounds: CameraBounds
): Camera {
  const anchor = screenToMap(focus, camera, viewport, bounds);
  const next = clampCamera({ ...camera, zoom }, bounds, viewport);
  const scale = pixelsPerUnit(next, viewport, bounds);
  return clampCamera(
    {
      centerX: anchor.x - (focus.x - viewport.width / 2) / scale,
      centerY: anchor.y - (focus.y - viewport.height / 2) / scale,
      zoom: next.zoom
    },
    bounds,
    viewport
  );
}

/** A screen rectangle, in pixels from the map's top left. */
export interface ScreenArea {
  readonly height: number;
  readonly width: number;
  readonly x: number;
  readonly y: number;
}

/**
 * Pans the least that brings a map point into a screen area, `margin` pixels in from its edges
 * (or to its middle when the area is narrower than that): so the card host never hides the place
 * it describes. A point already inside leaves the camera as it is.
 */
export function revealPoint(
  camera: Camera,
  point: MapPoint,
  area: ScreenArea,
  margin: number,
  viewport: Viewport,
  bounds: CameraBounds
): Camera {
  const at = mapToScreen(point, camera, viewport, bounds);
  const shift = (value: number, start: number, length: number): number => {
    const inset = Math.min(margin, length / 2);
    if (value < start + inset) return start + inset - value;
    if (value > start + length - inset) return start + length - inset - value;
    return 0;
  };
  const dx = shift(at.x, area.x, area.width);
  const dy = shift(at.y, area.y, area.height);
  return dx === 0 && dy === 0 ? camera : panCamera(camera, dx, dy, viewport, bounds);
}

export function semanticLevel(zoom: number): SemanticLevel {
  if (zoom >= 2.1) return "detail";
  if (zoom >= 1.45) return "operational";
  return "overview";
}
