// @vitest-environment jsdom
// An outcome icon keeps its spot. No marker, visible name, pin or other icon
// overlaps it; a box it displaces moves to the side before it drops a level.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { FactionId, ScenarioId, TerritoryId } from "../../main/engine/types";
import { battleIconObstacles, battleIconRects } from "../../main/map/BattleIconLayer";
import { type CameraBounds, maxZoomFor, pixelsPerUnit, semanticLevel } from "../../main/map/camera";
import { territoryAnchor } from "../../main/map/anchors";
import { chooseDetail, type DetailRequest, labelRect, nameRequests } from "../../main/map/detail";
import { placeOddsPlaques } from "../../main/map/DestinationPinLayer";
import { mapFit } from "../../main/map/mapFit";
import {
  compactSize,
  markerMetrics,
  markerSize,
  minimumPipsSize,
  pipsSize,
  referenceSize,
  strongestForce,
  territoryMarkers
} from "../../main/map/markers";
import { prepareGeometry } from "../../main/map/markup";
import { intersects } from "../../main/map/placement";
import { battleMarkPoints, spreadBattleMarks, standingBattles } from "../../main/map/RouteLayer";
import { staticMapView } from "../../main/map/view";
import type { ScenarioPackage } from "../../main/scenarios/loader";
import { seededEntropy } from "../../sim/entropy";
import { createGame } from "../../main/game/service";
import { standingBattle } from "../support/battleFixtures";
import { endedWith, shippedRegistry } from "../support/support";

const metrics = markerMetrics(14);

function turnOne(id: string, viewer: string) {
  const scenarioPackage: ScenarioPackage = shippedRegistry().require(id as ScenarioId);
  const { scenario } = scenarioPackage;
  const seats = Object.fromEntries(
    scenario.factions.map((faction) => [
      faction.id,
      faction.id === viewer
        ? { kind: "human" as const, playerId: "this-device" as never }
        : { kind: "computer" as const }
    ])
  );
  const fresh = createGame(
    scenario,
    { gameId: "g" as never, scenarioVersion: "test", seats, timerMinutes: 0 },
    0,
    seededEntropy(1)()
  );
  const record = endedWith(scenario, fresh, viewer as FactionId, []);
  const report = record.report;
  if (report === undefined) throw new Error("no report");
  const svg = readFileSync(scenarioPackage.map.geometryPath.replace(/^\//, ""), "utf8");
  const geometry = prepareGeometry(svg, scenarioPackage.map, (territoryId) => territoryId);
  const fit = mapFit(scenarioPackage.map, geometry.shapes, referenceSize(metrics));
  const game = report.finalState;
  const markers = territoryMarkers(scenario, game);
  const strongest = strongestForce(markers);
  const requests = markers.map((marker): DetailRequest => {
    const room = fit.territories.get(marker.territoryId);
    if (room === undefined) throw new Error(`no room for ${marker.territoryId}`);
    return {
      minimum: minimumPipsSize(marker, metrics),
      own: marker.rows.some((row) => row.factionId === viewer),
      sizes: {
        1: markerSize(marker, metrics),
        2: compactSize(marker, metrics),
        3: pipsSize(marker, strongest, metrics)
      },
      spot: room.spot,
      strength: marker.rows.reduce((sum, row) => sum + row.attack + row.defence, 0),
      territoryId: marker.territoryId
    };
  });
  const bounds: CameraBounds = {
    content: scenarioPackage.map.viewBox,
    deepestScale: fit.deepestScale,
    focus: scenarioPackage.map.focus
  };
  const view = { ...staticMapView, outcomes: report.outcomes };
  return { bounds, fit, game, requests, scenarioPackage, view, viewer: viewer as FactionId };
}

const maps = {
  europe: turnOne("third-coalition-1805", "france"),
  spain: turnOne("spanish-civil-war-1936", "republic")
};
/** Overlap by more than float rounding: a box that touches an icon is fine. */
const overlaps = (icon: Rect, other: Rect): boolean =>
  intersects({ height: icon.height - 1e-6, width: icon.width - 1e-6, x: icon.x + 5e-7, y: icon.y + 5e-7 }, other);
type Rect = { readonly height: number; readonly width: number; readonly x: number; readonly y: number };
const viewports = [
  { height: 844, width: 390 },
  { height: 800, width: 1440 },
  { height: 1440, width: 3440 }
].map((size) => ({ ...size, insetBottom: 0, insetRight: 0 }));

function marksAt(map: typeof maps.spain, scale: number) {
  const {
    scenarioPackage: { map: geo, scenario },
    game,
    view
  } = map;
  return battleMarkPoints(view, scenario, (id) => territoryAnchor(geo, id), 1 / scale, {
    game,
    subPoint: (id) => geo.subTerritories?.entries.get(id)?.capital
  });
}

function zoomsFor(map: typeof maps.spain, viewport: (typeof viewports)[number]): readonly number[] {
  const deepest = maxZoomFor(viewport, map.bounds);
  return Array.from({ length: 7 }, (_, index) => 1 + ((deepest - 1) * index) / 6);
}

function layoutAt(map: typeof maps.spain, viewport: (typeof viewports)[number], zoom: number, withIcons: boolean) {
  const scale = pixelsPerUnit({ centerX: 0, centerY: 0, zoom }, viewport, map.bounds);
  const marks = marksAt(map, scale);
  const labels = nameRequests(map.scenarioPackage, map.fit, map.game, semanticLevel(zoom), metrics.text, map.viewer);
  const obstacles = withIcons ? battleIconObstacles(marks, scale) : [];
  const layout = chooseDetail(map.requests, scale, { aspect: map.fit.aspect, labels, obstacles, viewport });
  const drawn = layout.placements
    .filter((placement) => placement.level < 4)
    .map((placement) => ({
      id: placement.territoryId,
      level: placement.level,
      rect: {
        height: placement.box.height * scale,
        width: placement.box.width * scale,
        x: placement.box.x * scale,
        y: placement.box.y * scale
      }
    }));
  const names = labels
    .filter((label) => !layout.hiddenNames.has(label.territoryId))
    .map((label) => ({ id: label.territoryId, rect: labelRect(label, scale) }));
  return { drawn, labels, layout, marks, names, obstacles, scale };
}

describe("battle icons keep their spot", () => {
  it("the first turn of each scenario has battles to draw", () => {
    expect(marksAt(maps.spain, 1).length).toBeGreaterThan(0);
    expect(marksAt(maps.europe, 1).length).toBeGreaterThan(0);
  });

  for (const [name, map] of Object.entries(maps)) {
    for (const viewport of viewports) {
      it(`${name} at ${String(viewport.width)}x${String(viewport.height)}: no marker, name, pin or icon overlaps an icon, at any zoom`, () => {
        for (const zoom of zoomsFor(map, viewport)) {
          const { drawn, marks, names, obstacles, scale } = layoutAt(map, viewport, zoom, true);
          const at = `zoom ${String(zoom)}`;
          for (const [index, icon] of obstacles.entries()) {
            for (const other of obstacles.slice(index + 1))
              expect(overlaps(icon, other), `icons ${String(index)} and ${at}`).toBe(false);
            for (const marker of drawn)
              expect(overlaps(icon, marker.rect), `marker ${marker.id} over an icon at ${at}`).toBe(false);
            for (const label of names)
              expect(overlaps(icon, label.rect), `name ${label.id} over an icon at ${at}`).toBe(false);
          }
          // Pins, drawn as they are on a planning map, around the battle places.
          const counters = [...drawn.map((marker) => marker.rect), ...obstacles];
          const entries = marks.map((mark) => ({
            at: { x: mark.at.x * scale, y: mark.at.y * scale - 20 },
            territoryId: mark.territoryId,
            text: "1xx"
          }));
          for (const [territoryId, plaque] of placeOddsPlaques(entries, counters)) {
            for (const icon of obstacles)
              expect(overlaps(icon, plaque), `pin ${territoryId} over an icon at ${at}`).toBe(false);
          }
        }
      });
    }
  }

  it("a box an icon displaces is still drawn at its level, beside the icon", () => {
    let beside = 0;
    for (const map of Object.values(maps)) {
      for (const viewport of viewports) {
        for (const zoom of zoomsFor(map, viewport)) {
          const bare = layoutAt(map, viewport, zoom, false);
          const placed = layoutAt(map, viewport, zoom, true);
          for (const marker of bare.drawn) {
            const icon = placed.obstacles.find((rect) => intersects(rect, marker.rect));
            const now = placed.drawn.find((other) => other.id === marker.id);
            if (icon === undefined || now === undefined || now.level !== marker.level) continue;
            const touching = now.rect.x + now.rect.width <= icon.x + 1e-6 || now.rect.x >= icon.x + icon.width - 1e-6;
            if (touching && !intersects(now.rect, icon)) beside += 1;
          }
        }
      }
    }
    expect(beside).toBeGreaterThan(0);
  });

  it("keys two standing battles of one side in one place apart", () => {
    const keys = standingBattles([standingBattle, standingBattle]).map((entry) => entry.key);
    expect(keys).toHaveLength(2);
    expect(new Set(keys).size).toBe(2);
  });

  it("spreads icons of one place apart, in order, the same way every time", () => {
    const one = { at: { x: 100, y: 100 }, key: "a", territoryId: "x" as TerritoryId, title: "A" };
    const marks = [one, { ...one, key: "b" }, { ...one, key: "c" }, { ...one, at: { x: 110, y: 104 }, key: "d" }];
    const spread = spreadBattleMarks(marks, [{ x: 100, y: 100 }], 1);
    expect(spread).toEqual(spreadBattleMarks(marks, [{ x: 100, y: 100 }], 1));
    const rects = battleIconRects(spread, (point) => point);
    for (const [index, rect] of rects.entries()) {
      for (const other of rects.slice(index + 1)) expect(intersects(rect, other)).toBe(false);
      expect(intersects(rect, { height: 24, width: 24, x: 88, y: 88 })).toBe(false);
    }
    expect(spreadBattleMarks([one], [], 1)[0]?.at).toEqual(one.at);
  });

  it("keeps an icon where it is when every nearby spot is taken", () => {
    const ring = [-4, -3, -2, -1, 0, 1, 2, 3, 4].flatMap((x) =>
      [-4, -3, -2, -1, 0, 1, 2, 3, 4].map((y) => ({ x: 100 + x * 26, y: 100 + y * 26 }))
    );
    const mark = { at: { x: 100, y: 100 }, key: "a", territoryId: "x" as TerritoryId, title: "A" };
    expect(spreadBattleMarks([mark], ring, 1)[0]?.at).toEqual(mark.at);
  });
});
