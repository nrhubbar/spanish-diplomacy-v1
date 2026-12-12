// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  type CameraBounds,
  clampCamera,
  homeCopy,
  initialCamera,
  mapToScreen,
  minZoomFor,
  nearestCopy,
  panCamera,
  revealPoint,
  unwrapLine,
  visibleRect,
  withinTurn,
  worldCopies,
  wrapViewShare
} from "../../main/map/camera";
import { screenBox } from "../../main/map/MarkerLayer";
import { routePoints } from "../../main/map/routes";
import { inertMarkup } from "../../main/map/VectorLayer";
import type { TerritoryId } from "../../main/engine/types";

// A whole world 1000 units round, its view box padded 10 units past the cut on each side.
const world: CameraBounds = {
  content: { height: 400, width: 1020, x: -510, y: -200 },
  focus: { height: 200, width: 300, x: -150, y: -100 },
  wrapWidth: 1000
};
const flat: CameraBounds = { content: world.content, focus: world.focus };
const viewport = { height: 400, insetBottom: 0, insetRight: 0, width: 600 };

describe("a whole-world map", () => {
  it("pans east without end, keeping the camera within one turn of the world", () => {
    let camera = initialCamera(viewport, world);
    for (let step = 0; step < 40; step += 1) camera = panCamera(camera, -300, 0, viewport, world);
    expect(camera.centerX).toBeGreaterThanOrEqual(-500);
    expect(camera.centerX).toBeLessThan(500);
    // A map that does not wrap still stops at its edge.
    let stopped = initialCamera(viewport, flat);
    for (let step = 0; step < 40; step += 1) stopped = panCamera(stopped, -300, 0, viewport, flat);
    expect(stopped.centerX).toBe(510);
  });

  it("draws each point at its copy nearest the camera, or nearest a line's other end", () => {
    const camera = clampCamera({ centerX: 480, centerY: 0, zoom: 2 }, world, viewport);
    // A point just past the cut, at -490, is 30 units east of the camera, not 970 west.
    const east = mapToScreen({ x: -490, y: 0 }, camera, viewport, world);
    expect(east.x).toBeGreaterThan(viewport.width / 2);
    expect(mapToScreen({ x: -490, y: 0 }, camera, viewport, flat).x).toBeLessThan(0);
    // With a near point, the copy beside that point: a line from -480 to 490 crosses the cut westward.
    const centred = clampCamera({ centerX: 0, centerY: 0, zoom: 2 }, world, viewport);
    const start = mapToScreen({ x: -480, y: 0 }, centred, viewport, world);
    expect(mapToScreen({ x: 490, y: 0 }, centred, viewport, world, { x: -480, y: 0 }).x).toBeLessThan(start.x);
    expect(mapToScreen({ x: 490, y: 0 }, centred, viewport, world).x).toBeGreaterThan(start.x);
    expect(nearestCopy(-490, 480, world)).toBe(510);
    expect(nearestCopy(-490, 480, flat)).toBe(-490);
    expect(homeCopy(1490, world)).toBe(490);
  });

  it("opens a place across the far side with a short pan", () => {
    const camera = clampCamera({ centerX: 450, centerY: 0, zoom: 2 }, world, viewport);
    const area = { height: viewport.height, width: viewport.width, x: 0, y: 0 };
    const moved = revealPoint(camera, { x: -400, y: 0 }, area, 40, viewport, world);
    const travelled = Math.abs(nearestCopy(moved.centerX, camera.centerX, world) - camera.centerX);
    expect(travelled).toBeGreaterThan(0);
    expect(travelled).toBeLessThan(200);
  });

  it("never shows more than part of a turn, however wide the screen", () => {
    const wide = { height: 300, insetBottom: 0, insetRight: 0, width: 2400 };
    const camera = clampCamera({ centerX: 0, centerY: 0, zoom: 0.1 }, world, wide);
    expect(visibleRect(camera, wide, world).width).toBeLessThanOrEqual(1000 * wrapViewShare + 1e-6);
    expect(initialCamera(wide, world).zoom).toBe(minZoomFor(wide, world));
    expect(minZoomFor(wide, flat)).toBe(minZoomFor(viewport, flat));
  });

  it("draws a second copy only where the view crosses the far side", () => {
    expect(worldCopies({ height: 10, width: 200, x: -100, y: 0 }, world)).toEqual([0]);
    expect(worldCopies({ height: 10, width: 200, x: 400, y: 0 }, world)).toEqual([0, 1000]);
    expect(worldCopies({ height: 10, width: 200, x: -600, y: 0 }, world)).toEqual([0, -1000]);
    expect(worldCopies({ height: 10, width: 200, x: 400, y: 0 }, flat)).toEqual([0]);
  });

  it("trims the relief to one turn so its copies meet edge to edge", () => {
    const trimmed = withinTurn({ height: 400, width: 1020, x: -510, y: -200 }, world);
    expect(trimmed?.rect).toEqual({ height: 400, width: 1000, x: -500, y: -200 });
    expect(trimmed?.from).toBeCloseTo(10 / 1020);
    expect(trimmed?.to).toBeCloseTo(1010 / 1020);
    expect(withinTurn({ height: 1, width: 5, x: 502, y: 0 }, world)).toBeUndefined();
    expect(withinTurn({ height: 1, width: 5, x: 502, y: 0 }, flat)).toEqual({
      from: 0,
      rect: { height: 1, width: 5, x: 502, y: 0 },
      to: 1
    });
  });

  it("runs lines and order routes the short way round", () => {
    const line = unwrapLine(
      [
        { x: 480, y: 0 },
        { x: -490, y: 5 },
        { x: -470, y: 9 }
      ],
      world
    );
    expect(line.map((point) => point.x)).toEqual([480, 510, 530]);
    const anchor = (id: TerritoryId) => (id === "a" ? { x: 480, y: 0 } : { x: -490, y: 0 });
    const route = { from: "a" as TerritoryId, line: [], to: "b" as TerritoryId };
    expect(routePoints(route, { anchor, wrapWidth: 1000 }).at(-1)?.x).toBe(510);
    expect(routePoints(route, { anchor }).at(-1)?.x).toBe(-490);
  });

  it("keeps a counter's box on one copy", () => {
    const camera = clampCamera({ centerX: 0, centerY: 0, zoom: 2 }, world, viewport);
    const toScreen = (point: { x: number; y: number }, near?: { x: number; y: number }) =>
      mapToScreen(point, camera, viewport, world, near);
    // A box whose corners sit either side of the point opposite the camera.
    const box = screenBox({ height: 10, width: 40, x: 480, y: 0 }, toScreen);
    expect(box.width).toBeCloseTo(40 * (toScreen({ x: 1, y: 0 }).x - toScreen({ x: 0, y: 0 }).x));
  });

  it("gives the copy's territories no ids, roles, names or tab stops, but keeps their places", () => {
    const geometry = {
      markup:
        '<g id="map-group"><path id="region-a" class="map-region" data-territory-id="a" role="button" tabindex="0" aria-label="Alpha" d="M0 0"/></g>',
      outlines: new Map(),
      seaZones: new Set<TerritoryId>(),
      shapes: new Map()
    };
    const copy = inertMarkup(geometry);
    // wording-ok: SVG markup, not player wording
    expect(copy).toBe('<g><path class="map-region" data-territory-id="a" d="M0 0"/></g>');
    expect(inertMarkup(geometry)).toBe(copy);
  });
});
