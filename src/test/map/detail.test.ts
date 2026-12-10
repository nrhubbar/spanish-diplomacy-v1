// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { initialGameState } from "../../main/engine/resolution";
import type { FactionId, ScenarioId, TerritoryId } from "../../main/engine/types";
import { type CameraBounds, maxZoomFor, pixelsPerUnit, semanticLevel } from "../../main/map/camera";
import {
  chooseDetail,
  crowdGap,
  nameWidth,
  type OrnamentRequest,
  type DetailLayout,
  type DetailLevel,
  type DetailRequest,
  hysteresis,
  labelRect,
  levelForBox,
  levelsOf,
  type LabelRequest,
  nameRequests,
  settleDetail,
  territoryBox
} from "../../main/map/detail";
import { mapFit } from "../../main/map/mapFit";
import { ornamentRequests } from "../../main/map/ornaments";
import {
  compactSize,
  markerMetrics,
  markerSize,
  minimumPipsSize,
  pipsSize,
  referenceRow,
  referenceSize,
  strongestForce,
  territoryMarkers
} from "../../main/map/markers";
import { prepareGeometry } from "../../main/map/markup";
import { intersects } from "../../main/map/placement";
import type { ScenarioPackage } from "../../main/scenarios/loader";
import { shippedRegistry } from "../support/support";

const metrics = markerMetrics(14);

function scenarioFor(id: string, viewer: string, capital: string) {
  const scenarioPackage: ScenarioPackage = shippedRegistry().require(id as ScenarioId);
  const svg = readFileSync(scenarioPackage.map.geometryPath.replace(/^\//, ""), "utf8");
  const geometry = prepareGeometry(svg, scenarioPackage.map, (territoryId) => territoryId);
  const fit = mapFit(scenarioPackage.map, geometry.shapes, referenceSize(metrics));
  const game = initialGameState(scenarioPackage.scenario);
  const markers = territoryMarkers(scenarioPackage.scenario, game);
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
  return { bounds, capital: capital as TerritoryId, fit, game, requests, scenarioPackage, viewer: viewer as FactionId };
}

type Scene = ReturnType<typeof scenarioFor>;
const maps = {
  europe: scenarioFor("third-coalition-1805", "france", "ile-de-france"),
  spain: scenarioFor("spanish-civil-war-1936", "republic", "madrid")
};
const viewports = [
  { height: 844, width: 390 },
  { height: 800, width: 1440 },
  { height: 1440, width: 3440 }
].map((size) => ({ ...size, insetBottom: 0, insetRight: 0 }));
type Viewport = (typeof viewports)[number];

function scaleAt(map: Scene, viewport: Viewport, zoom: number): number {
  return pixelsPerUnit({ centerX: 0, centerY: 0, zoom }, viewport, map.bounds);
}

function labelsAt(map: Scene, zoom: number): readonly LabelRequest[] {
  return nameRequests(map.scenarioPackage, map.fit, map.game, semanticLevel(zoom), metrics.text, map.viewer);
}

function levelsAt(
  map: Scene,
  viewport: Viewport,
  zoom: number,
  extra: { readonly prompted?: TerritoryId; readonly selected?: TerritoryId; readonly withOrnaments?: boolean } = {}
): DetailLayout & { readonly scale: number } {
  const scale = scaleAt(map, viewport, zoom);
  const { withOrnaments, ...rest } = extra;
  const ornaments = withOrnaments === true ? ornamentsAt(map, zoom) : undefined;
  const plainSizes = {
    1: referenceSize(metrics),
    2: compactSize({ rows: [referenceRow] }, metrics),
    3: { height: metrics.pip.floor, width: metrics.pip.floor }
  };
  const spots = new Map([...map.fit.territories].map(([id, entry]) => [id, entry.spot]));
  return {
    ...chooseDetail(map.requests, scale, {
      aspect: map.fit.aspect,
      labels: labelsAt(map, zoom),
      ...(ornaments === undefined ? {} : { ornaments, plainSizes, spots }),
      viewport,
      ...rest
    }),
    scale
  };
}

function ornamentsAt(map: Scene, zoom: number): readonly OrnamentRequest[] {
  return ornamentRequests(map.scenarioPackage, semanticLevel(zoom), metrics.text);
}

function zoomsFor(map: Scene, viewport: Viewport): readonly number[] {
  const deepest = maxZoomFor(viewport, map.bounds);
  return Array.from({ length: 13 }, (_, index) => 1 + ((deepest - 1) * index) / 12);
}

function count(layout: DetailLayout, level: DetailLevel): number {
  return layout.placements.filter((placement) => placement.level === level).length;
}

function drawnRects(layout: DetailLayout & { readonly scale: number }) {
  return layout.placements
    .filter((placement) => placement.level < 4)
    .map((placement) => ({
      height: placement.box.height * layout.scale,
      id: placement.territoryId,
      width: placement.box.width * layout.scale,
      x: placement.box.x * layout.scale,
      y: placement.box.y * layout.scale
    }));
}

describe("detail levels by room (map-levels)", () => {
  const sizes = { 1: { height: 28, width: 100 }, 2: { height: 22, width: 60 }, 3: { height: 12, width: 12 } };
  const view = { height: 800, width: 1440 };
  it("takes the richest level that fits the room, and none when even a pip does not", () => {
    expect(levelForBox({ height: 40, width: 140 }, sizes, view)).toBe(1);
    expect(levelForBox({ height: 24, width: 70 }, sizes, view)).toBe(2);
    expect(levelForBox({ height: 9, width: 27 }, sizes, view)).toBe(3);
    expect(levelForBox({ height: 4, width: 12 }, sizes, view)).toBe(4);
  });

  it("never lets a box take more than its share of a narrow viewport", () => {
    expect(levelForBox({ height: 40, width: 140 }, sizes, { height: 844, width: 200 })).toBe(2);
    expect(levelForBox({ height: 40, width: 140 }, sizes, { height: 844, width: 120 })).toBe(3);
  });

  it("measures a territory's room on screen as the box of the marker's shape inscribed in it", () => {
    expect(territoryBox({ point: { x: 0, y: 0 }, room: 5 }, 3, 2)).toEqual({ height: 20, width: 60 });
  });
});

describe("levels across the zoom range, both scenarios, three screens", () => {
  for (const [name, map] of Object.entries(maps)) {
    for (const viewport of viewports) {
      const label = `${name} at ${String(viewport.width)}x${String(viewport.height)}`;

      it(`${label}: no two drawn markers touch, no two visible names touch, and no marker covers a name, whatever the zoom`, () => {
        for (const zoom of zoomsFor(map, viewport)) {
          const layout = levelsAt(map, viewport, zoom);
          expect(layout.placements).toHaveLength(map.requests.length);
          const drawn = drawnRects(layout);
          for (const [index, one] of drawn.entries()) {
            for (const other of drawn.slice(index + 1)) {
              expect(
                intersects({ ...one, height: one.height + crowdGap - 0.01, width: one.width + crowdGap - 0.01 }, other),
                `${one.id} and ${other.id} at zoom ${String(zoom)}`
              ).toBe(false);
            }
          }
          const names = labelsAt(map, zoom)
            .filter((request) => !layout.hiddenNames.has(request.territoryId))
            .map((request) => ({ id: request.territoryId, rect: labelRect(request, layout.scale) }));
          for (const [index, one] of names.entries()) {
            for (const other of names.slice(index + 1))
              expect(intersects(one.rect, other.rect), `names ${one.id} and ${other.id} at zoom ${String(zoom)}`).toBe(
                false
              );
            for (const marker of drawn)
              expect(
                intersects(one.rect, marker),
                `name ${one.id} and marker ${marker.id} at zoom ${String(zoom)}`
              ).toBe(false);
          }
        }
      });

      it(`${label}: no pip, star or city dot covers a visible name, and stars and dots show only on territories at level 2 or richer`, () => {
        for (const zoom of zoomsFor(map, viewport)) {
          const layout = levelsAt(map, viewport, zoom, { withOrnaments: true });
          const names = labelsAt(map, zoom)
            .filter((request) => !layout.hiddenNames.has(request.territoryId))
            .map((request) => ({ id: request.territoryId, rect: labelRect(request, layout.scale) }));
          const levels = new Map(layout.placements.map((placement) => [placement.territoryId, placement.level]));
          for (const ornament of ornamentsAt(map, zoom).filter((each) => !layout.hiddenOrnaments.has(each.id))) {
            const rect = {
              height: ornament.height,
              width: ornament.width,
              x: ornament.point.x * layout.scale - ornament.width / 2,
              y: ornament.point.y * layout.scale + (ornament.dy ?? 0) - ornament.height / 2
            };
            for (const name of names)
              expect(intersects(rect, name.rect), `${ornament.id} and name ${name.id} at zoom ${String(zoom)}`).toBe(
                false
              );
            for (const marker of drawnRects(layout))
              expect(intersects(rect, marker), `${ornament.id} and marker ${marker.id} at zoom ${String(zoom)}`).toBe(
                false
              );
            expect(
              levels.get(ornament.territoryId) ?? 1,
              `${ornament.id} on a level 3 or 4 territory at zoom ${String(zoom)}`
            ).toBeLessThanOrEqual(2);
          }
        }
      });

      it(`${label}: draws less zoomed out than zoomed in, and gives nearly every territory a box at the deepest zoom`, () => {
        const out = levelsAt(map, viewport, 1);
        const into = levelsAt(map, viewport, maxZoomFor(viewport, map.bounds));
        if (viewport.width < 600)
          expect(count(out, 1) + count(out, 2)).toBeLessThanOrEqual(Math.ceil(map.requests.length * 0.4));
        expect(count(into, 3) + count(into, 4)).toBeLessThanOrEqual(Math.ceil(map.requests.length * 0.2));
        expect(count(into, 1)).toBeGreaterThan(count(out, 1));
      });

      it(`${label}: the viewer's capital with units is never drawn as nothing, at any zoom`, () => {
        for (const zoom of zoomsFor(map, viewport)) {
          const level = levelsAt(map, viewport, zoom).placements.find(
            (placement) => placement.territoryId === map.capital
          )?.level;
          expect(level, `${map.capital} at zoom ${String(zoom)}`).toBeLessThan(4);
        }
      });

      it(`${label}: a force drawn as nothing is covered by a marker of more importance, so the strongest is never dropped for a weaker one`, () => {
        for (const zoom of zoomsFor(map, viewport)) {
          const layout = levelsAt(map, viewport, zoom);
          const drawn = layout.placements.filter((placement) => placement.level < 4);
          for (const placement of layout.placements.filter((each) => each.level === 4)) {
            const request = map.requests.find((each) => each.territoryId === placement.territoryId)!;
            const minimum = {
              ...request.minimum,
              x: request.spot.point.x * layout.scale - request.minimum.width / 2,
              y: request.spot.point.y * layout.scale - request.minimum.height / 2
            };
            const blockers = drawn.filter((other) => {
              const rect = {
                height: other.box.height * layout.scale,
                width: other.box.width * layout.scale,
                x: other.box.x * layout.scale,
                y: other.box.y * layout.scale
              };
              const stronger = map.requests.find((each) => each.territoryId === other.territoryId)!;
              return (
                intersects(
                  {
                    height: minimum.height + 2 * crowdGap,
                    width: minimum.width + 2 * crowdGap,
                    x: minimum.x - crowdGap,
                    y: minimum.y - crowdGap
                  },
                  rect
                ) &&
                (stronger.own || stronger.strength >= request.strength)
              );
            });
            expect(blockers.length, `${placement.territoryId} at zoom ${String(zoom)}`).toBeGreaterThan(0);
          }
        }
      });
    }
  }
});

describe("who gets drawn (map-levels)", () => {
  const sizes = { 1: { height: 30, width: 90 }, 2: { height: 22, width: 60 }, 3: { height: 12, width: 12 } };
  const view = { height: 800, width: 1440 };
  const request = (id: string, x: number, extra: Partial<DetailRequest> = {}): DetailRequest => ({
    minimum: { height: 8, width: 8 },
    own: false,
    sizes,
    spot: { point: { x, y: 100 }, room: 12 },
    strength: 10,
    territoryId: id as TerritoryId,
    ...extra
  });

  it("keeps the larger territory's box and drops the smaller to a pip when two would touch", () => {
    const requests = [request("big", 100, { spot: { point: { x: 100, y: 100 }, room: 20 } }), request("small", 165)];
    expect(
      chooseDetail(requests, 1, { aspect: 3, viewport: view }).placements.map((placement) => placement.level)
    ).toEqual([1, 3]);
  });

  it("draws the viewer's own forces first, then the stronger, whatever the area", () => {
    const requests = [
      request("roomy", 20, { spot: { point: { x: 20, y: 100 }, room: 20 }, strength: 5 }),
      request("strong", 150, { strength: 40 }),
      request("own", 160, { own: true, strength: 1 })
    ];
    const levels = Object.fromEntries(
      chooseDetail(requests, 1, { aspect: 3, viewport: view }).placements.map((placement) => [
        placement.territoryId,
        placement.level
      ])
    );
    // Own takes the room beside it: the stronger one next to it gives way, and the roomy one (further away) keeps its box.
    expect(levels["own"]).toBeLessThan(4);
    expect(levels["strong"]).toBe(4);
    expect(levels["roomy"]).toBe(1);
  });

  it("gives a place with forces a smallest pip even where its room is far too small", () => {
    const tiny = [request("dot", 100, { spot: { point: { x: 100, y: 100 }, room: 0.5 } })];
    // On a phone, where a box has no room of its own beside the others.
    const [placement] = chooseDetail(tiny, 1, { aspect: 3, viewport: { height: 844, width: 390 } }).placements;
    expect(placement).toMatchObject({ level: 3, shrunk: true });
    expect(placement?.box.width).toBe(8);
  });

  it("draws nothing only where even the smallest pip would cover a marker of more importance", () => {
    const requests = [
      request("first", 100, { own: true }),
      request("second", 102, { spot: { point: { x: 102, y: 100 }, room: 0.5 } })
    ];
    const levels = chooseDetail(requests, 1, { aspect: 3, viewport: view }).placements.map(
      (placement) => placement.level
    );
    expect(levels[1]).toBe(4);
  });
});

describe("names (map-levels)", () => {
  const sizes = { 1: { height: 30, width: 90 }, 2: { height: 22, width: 60 }, 3: { height: 12, width: 12 } };
  const view = { height: 800, width: 1440 };
  const label = (id: string, x: number, extra: Partial<LabelRequest> = {}): LabelRequest => ({
    height: 18,
    offset: { x: -30, y: -13 },
    own: false,
    point: { x, y: 100 },
    room: 10,
    territoryId: id as TerritoryId,
    width: 60,
    ...extra
  });
  const marker = (id: string, x: number): DetailRequest => ({
    minimum: { height: 8, width: 8 },
    own: false,
    sizes,
    spot: { point: { x, y: 105 }, room: 12 },
    strength: 10,
    territoryId: id as TerritoryId
  });

  it("hides the smaller territory's name where two would overlap, and keeps the viewer's own", () => {
    const names = [label("small", 120, { room: 3 }), label("large", 100, { room: 30 })];
    expect([...chooseDetail([], 1, { aspect: 3, labels: names, viewport: view }).hiddenNames]).toEqual(["small"]);
    const own = [label("small", 120, { own: true, room: 3 }), label("large", 100, { room: 30 })];
    expect([...chooseDetail([], 1, { aspect: 3, labels: own, viewport: view }).hiddenNames]).toEqual(["large"]);
  });

  it("hides a name a marker would cover, and the selected place's name wins over a marker", () => {
    const requests = [marker("a", 100)];
    expect([
      ...chooseDetail(requests, 1, { aspect: 3, labels: [label("b", 100)], viewport: view }).hiddenNames
    ]).toEqual(["b"]);
    const selected = chooseDetail(requests, 1, {
      aspect: 3,
      labels: [label("b", 100)],
      selected: "b" as TerritoryId,
      viewport: view
    });
    expect(selected.hiddenNames.size).toBe(0);
    expect(selected.placements[0]?.level).toBe(4);
  });
});

describe("hysteresis (map-levels)", () => {
  const sizes = { 1: { height: 30, width: 90 }, 2: { height: 22, width: 60 }, 3: { height: 12, width: 12 } };
  const view = { height: 800, width: 1440 };
  const request: DetailRequest = {
    minimum: { height: 8, width: 8 },
    own: false,
    sizes,
    spot: { point: { x: 0, y: 0 }, room: 10 },
    strength: 1,
    territoryId: "t" as TerritoryId
  };
  const levelAt = (scale: number, previous?: DetailLevel): DetailLevel => {
    const options = {
      aspect: 3,
      viewport: view,
      ...(previous === undefined ? {} : { previous: new Map([[request.territoryId, previous]]) })
    };
    return chooseDetail([request], scale, options).placements[0]!.level;
  };

  it("keeps a level through a small wobble of the zoom across a threshold, and changes it once the zoom is a step past", () => {
    // Level 1 needs 90 / (2 * 3 * 10) = 1.5 pixels per unit.
    const threshold = 1.5;
    expect(levelAt(threshold * 1.01)).toBe(1);
    expect(levelAt(threshold * 0.99)).toBe(2);
    // Zooming out from level 1: held just below the threshold, lost a step below it.
    expect(levelAt(threshold * 0.99, 1)).toBe(1);
    expect(levelAt((threshold / hysteresis) * 0.99, 1)).toBe(2);
    // Zooming in from level 2: not gained just above the threshold, gained a step above it.
    expect(levelAt(threshold * 1.01, 2)).toBe(2);
    expect(levelAt(threshold * hysteresis * 1.01, 2)).toBe(1);
    // A pinch back and forth across the boundary changes nothing once a level is held.
    let held = levelAt(threshold * 1.2);
    for (const scale of [0.98, 1.02, 0.97, 1.03, 0.99]) held = levelAt(threshold * scale, held);
    expect(held).toBe(1);
  });
});

describe("the deepest zoom (map-levels)", () => {
  it("still fits the reference marker, one row and no aircraft, in every territory", () => {
    for (const map of Object.values(maps)) {
      const reference = referenceSize(metrics);
      expect(reference).toEqual(markerSize({ rows: [{ aircraft: 0, attack: 12, count: 5, defence: 23 }] }, metrics));
      for (const room of map.fit.territories.values()) {
        const box = territoryBox(room.spot, map.fit.aspect, map.fit.deepestScale);
        expect(reference.width).toBeLessThanOrEqual(box.width + 1e-6);
        expect(reference.height).toBeLessThanOrEqual(box.height + 1e-6);
      }
    }
  });
});

describe("a desktop keeps today's detail (map-levels)", () => {
  it("draws a box, level 2 or better, for every territory with units in Spain at 1440 and 3440, as rich or richer on the bigger screen", () => {
    const map = maps.spain;
    const counts = viewports.slice(1).map((viewport) => {
      const layout = levelsAt(map, viewport, 1);
      expect(layout.placements.filter((placement) => placement.level <= 2)).toHaveLength(map.requests.length);
      return count(layout, 1);
    });
    expect(counts[1]).toBeGreaterThanOrEqual(counts[0]!);
    expect(counts[0]).toBeGreaterThan(0);
  });

  it("draws every great power's strongest place as a box at 1440 and 3440 in Europe", () => {
    const map = maps.europe;
    const markers = territoryMarkers(map.scenarioPackage.scenario, map.game);
    const powers = ["france", "united-kingdom", "prussia", "russia", "austria", "ottoman-empire"];
    const strongest = powers.map(
      (power) =>
        markers
          .flatMap((marker) =>
            marker.rows
              .filter((row) => row.factionId === power)
              .map((row) => ({ strength: row.attack + row.defence, territoryId: marker.territoryId }))
          )
          .sort((a, b) => b.strength - a.strength)[0]!.territoryId
    );
    expect(new Set(strongest).size).toBeGreaterThan(4);
    for (const viewport of viewports.slice(1)) {
      const layout = levelsAt(map, viewport, 1);
      for (const id of strongest)
        expect(
          layout.placements.find((placement) => placement.territoryId === id)?.level,
          `${id} at ${String(viewport.width)}`
        ).toBeLessThanOrEqual(2);
    }
  });

  it("shows every name that Milestone 4 shows, and at the operational zoom all eighteen of Spain's, on a desktop", () => {
    const map = maps.spain;
    const total = map.scenarioPackage.scenario.territories.length;
    expect(total).toBe(18);
    for (const viewport of viewports.slice(1)) {
      for (const zoom of [1, 1.5, 2]) {
        const layout = levelsAt(map, viewport, zoom);
        const names = labelsAt(map, zoom);
        expect(layout.hiddenNames.size, `${String(viewport.width)} zoom ${String(zoom)}`).toBe(0);
        if (zoom >= 1.5) expect(names).toHaveLength(total);
      }
    }
  });

  it("keeps most of Europe's names at 1440, and hides crowded small ones on a phone", () => {
    const map = maps.europe;
    const desktop = levelsAt(map, viewports[1]!, 1.5);
    expect(desktop.hiddenNames.size).toBeLessThan(labelsAt(map, 1.5).length / 3);
    const phone = levelsAt(map, viewports[0]!, 2);
    expect(phone.hiddenNames.size).toBeGreaterThan(0);
  });

  it("keeps a marker off its own name, on the first free side, and keeps the name", () => {
    const sizes = { 1: { height: 30, width: 90 }, 2: { height: 22, width: 60 }, 3: { height: 12, width: 12 } };
    const request: DetailRequest = {
      minimum: { height: 8, width: 8 },
      own: false,
      sizes,
      spot: { point: { x: 100, y: 100 }, room: 4 },
      strength: 1,
      territoryId: "t" as TerritoryId
    };
    const name: LabelRequest = {
      height: 18,
      offset: { x: -30, y: -13 },
      own: false,
      point: { x: 100, y: 100 },
      room: 4,
      territoryId: "t" as TerritoryId,
      width: 60
    };
    const layout = chooseDetail([request], 1, { aspect: 3, labels: [name], viewport: { height: 800, width: 1440 } });
    expect(layout.hiddenNames.size).toBe(0);
    const box = layout.placements[0]!.box;
    expect(layout.placements[0]!.level).toBe(2);
    // Below the name: its top clears the name's bottom.
    expect(box.y).toBeGreaterThanOrEqual(100 - 13 + 18);
  });

  it("raises the smallest pip to read as a flag", () => {
    expect(markerMetrics(14).pip.min).toBeGreaterThanOrEqual(14);
    expect(markerMetrics(10).pip.min).toBeGreaterThanOrEqual(14);
  });
});

describe("crowded states (map-levels)", () => {
  it("leaves Germany's small states at pips or nothing on a phone, and boxes for most of them on a desktop", () => {
    const map = maps.europe;
    const germany = [
      "ansbach",
      "franconia",
      "swabia",
      "hesse",
      "saxony",
      "mecklenburg",
      "hanover",
      "westphalia"
    ] as TerritoryId[];
    for (const id of germany)
      expect(map.scenarioPackage.scenario.territories.some((territory) => territory.id === id)).toBe(true);
    // On a phone they are pips; a desktop has room for their boxes, as before this card.
    const phone = levelsAt(map, viewports[0]!, 1).placements.filter((placement) =>
      germany.includes(placement.territoryId)
    );
    expect(phone.length).toBeGreaterThan(0);
    for (const placement of phone) expect(placement.level, placement.territoryId).toBeGreaterThanOrEqual(3);
    const desktop = levelsAt(map, viewports[1]!, 1).placements.filter((placement) =>
      germany.includes(placement.territoryId)
    );
    expect(desktop.filter((placement) => placement.level <= 2).length).toBeGreaterThanOrEqual(desktop.length / 2);
  });
});

describe("the prompted place and the names (fixes-51)", () => {
  const phone = viewports[0] as Viewport;

  it("gives the prompted place a box of level 2 or richer at every zoom, in both scenarios", () => {
    for (const [prompted, map] of [
      ["picardy", maps.europe],
      ["madrid", maps.spain]
    ] as const) {
      for (const zoom of zoomsFor(map, phone)) {
        const placement = levelsAt(map, phone, zoom, { prompted: prompted as TerritoryId }).placements.find(
          (each) => each.territoryId === prompted
        );
        expect(placement?.level, `${prompted} at zoom ${String(zoom)}`).toBeLessThanOrEqual(2);
      }
    }
  });

  it("draws the prompted place before any other, so nothing displaces its box", () => {
    const map = maps.europe;
    const first = levelsAt(map, phone, 1, { prompted: "picardy" as TerritoryId });
    const placement = first.placements.find((each) => each.territoryId === "picardy");
    for (const other of drawnRects(first).filter((each) => each.id !== "picardy")) {
      expect(
        placement === undefined
          ? false
          : intersects(
              {
                height: placement.box.height * first.scale,
                width: placement.box.width * first.scale,
                x: placement.box.x * first.scale,
                y: placement.box.y * first.scale
              },
              other
            )
      ).toBe(false);
    }
  });

  it("keeps the prompted place's name, and never covers it with its own box where there is room", () => {
    const map = maps.europe;
    const layout = levelsAt(map, phone, 3, { prompted: "picardy" as TerritoryId });
    expect(layout.hiddenNames.has("picardy" as TerritoryId)).toBe(false);
    const name = labelsAt(map, 3).find((request) => request.territoryId === "picardy");
    const box = drawnRects(layout).find((each) => each.id === "picardy");
    expect(name !== undefined && box !== undefined && intersects(labelRect(name, layout.scale), box)).toBe(false);
  });

  it("measures a name wider than the plain 0.6 of its text size, as a bold serif prints", () => {
    expect(nameWidth("Belgium", 14)).toBeGreaterThan(7 * 14 * 0.6);
    expect(nameWidth("Belgium", 14)).toBeLessThan(7 * 14 * 0.9);
  });
});

describe("settling a layout", () => {
  const place = "madrid" as TerritoryId;
  const layoutAt = (level: DetailLevel): DetailLayout =>
    ({
      hiddenNames: new Set(),
      hiddenOrnaments: new Set(),
      placements: [{ box: { height: 1, width: 1, x: 0, y: 0 }, level, territoryId: place }]
    }) as unknown as DetailLayout;

  it("lays out again from its own levels until they hold, starting from the levels drawn", () => {
    const seen: (DetailLevel | undefined)[] = [];
    // Each layout leans one level toward 3, from the level it is given.
    const settled = settleDetail((previous) => {
      const given = previous.get(place);
      seen.push(given);
      return layoutAt(given === undefined ? 1 : (Math.min(3, given + 1) as DetailLevel));
    }, new Map());
    expect(levelsOf(settled).get(place)).toBe(3);
    expect(seen).toEqual([undefined, 1, 2, 3]);
  });

  it("still ends when the levels never hold", () => {
    const flip = settleDetail((previous) => layoutAt(previous.get(place) === 1 ? 2 : 1), new Map());
    expect(levelsOf(flip).size).toBe(1);
  });
});
