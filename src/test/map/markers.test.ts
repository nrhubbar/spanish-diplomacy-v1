// @vitest-environment jsdom
import { generalOf } from "../../main/engine/generals/identity";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { initialGameState } from "../../main/engine/resolution";
import type { ScenarioId, TerritoryId } from "../../main/engine/types";
import {
  defaultCalloutRings,
  foldHidden,
  type MarkerRequest,
  nearestPoint,
  placeMarkers
} from "../../main/map/callouts";
import { readTextSmall } from "../../main/map/CampaignMap";
import { mapFit } from "../../main/map/mapFit";
import {
  compactSize,
  markerMetrics,
  markerRowText,
  markerSize,
  pipDiameter,
  pipsSize,
  referenceSize,
  strongestForce,
  territoryMarkers
} from "../../main/map/markers";
import { prepareGeometry } from "../../main/map/markup";
import { intersects } from "../../main/map/placement";
import {
  boxInsideShape,
  circleShape,
  fitScale,
  insideShape,
  isLand,
  landGrid,
  markerSpot,
  pathRings,
  roomAt,
  shapeOf
} from "../../main/map/shapes";
import type { ScenarioPackage } from "../../main/scenarios/loader";
import { shippedRegistry, spainId } from "../support/support";

const metrics = markerMetrics(14);
const reference = referenceSize(metrics);

function fitted(id: string) {
  const scenarioPackage: ScenarioPackage = shippedRegistry().require(id as ScenarioId);
  const svg = readFileSync(scenarioPackage.map.geometryPath.replace(/^\//, ""), "utf8");
  const geometry = prepareGeometry(svg, scenarioPackage.map, (territoryId) => territoryId);
  return { fit: mapFit(scenarioPackage.map, geometry.shapes, reference), geometry, scenarioPackage };
}

const spainFit = fitted("spanish-civil-war-1936");
const europeFit = fitted("third-coalition-1805");

function requests({ fit, scenarioPackage }: typeof spainFit): readonly MarkerRequest[] {
  const game = initialGameState(scenarioPackage.scenario);
  return territoryMarkers(scenarioPackage.scenario, game).map((marker) => {
    const room = fit.territories.get(marker.territoryId);
    if (room === undefined) throw new Error(`no room for ${marker.territoryId}`);
    return { size: markerSize(marker, metrics), spot: room.spot, territoryId: marker.territoryId };
  });
}

describe("territory outlines", () => {
  it("reads moveto, relative and absolute lines, curves' end points and closes", () => {
    const rings = pathRings(
      "M0 0l10 0 0 10-10 0zM20 20H30V30L20 30zm5 5c1 1 2 2 3 0q1 1 2 0s1 1 2 0t1 0a1 1 0 0 1 1 1z"
    );
    expect(rings).toHaveLength(3);
    expect(rings[0]).toEqual([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 }
    ]);
    expect(rings[1]).toEqual([
      { x: 20, y: 20 },
      { x: 30, y: 20 },
      { x: 30, y: 30 },
      { x: 20, y: 30 }
    ]);
    // After the second ring closes at (20, 20), "m5 5" starts at (25, 25).
    expect(rings[2]?.[0]).toEqual({ x: 25, y: 25 });
    expect(rings[2]?.at(-1)).toEqual({ x: 34, y: 26 });
  });

  it("reads an arc's run-together flags, and starts again from the first point after a close", () => {
    // "0110 10": the flags 0 and 1, then the end point (10, 10).
    expect(pathRings("M0 0a5 5 0 0110 10L0 10z")[0]).toEqual([
      { x: 0, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 10 }
    ]);
    expect(pathRings("M0 0H10V10zl5 0 0 5")[1]).toEqual([
      { x: 0, y: 0 },
      { x: 5, y: 0 },
      { x: 5, y: 5 }
    ]);
  });

  it("drops a path that stops part-way or has fewer than three points", () => {
    expect(pathRings("M0 0L1")).toEqual([]);
    expect(pathRings("M0 0L5 0 5 5X9")).toEqual([
      [
        { x: 0, y: 0 },
        { x: 5, y: 0 },
        { x: 5, y: 5 }
      ]
    ]);
    expect(pathRings("M0 0L5 0,5 5 junk")).toEqual([
      [
        { x: 0, y: 0 },
        { x: 5, y: 0 },
        { x: 5, y: 5 }
      ]
    ]);
    expect(pathRings("M0 0L5 5z")).toEqual([]);
    expect(pathRings("")).toEqual([]);
  });

  it("tests points and boxes against a shape with a hole, even-odd", () => {
    const shape = shapeOf(pathRings("M0 0H100V100H0zM40 40H60V60H40z"));
    expect(insideShape(shape, { x: 10, y: 10 })).toBe(true);
    expect(insideShape(shape, { x: 50, y: 50 })).toBe(false);
    expect(insideShape(shape, { x: 150, y: 50 })).toBe(false);
    expect(boxInsideShape(shape, { height: 10, width: 10, x: 5, y: 5 })).toBe(true);
    expect(boxInsideShape(shape, { height: 30, width: 30, x: 20, y: 20 })).toBe(false);
    expect(boxInsideShape(shape, { height: 10, width: 10, x: 45, y: 45 })).toBe(false);
    expect(roomAt(shape, { x: 50, y: 50 }, 2)).toBe(0);
  });

  it("measures room for a wide marker in the box metric", () => {
    const square = shapeOf(pathRings("M0 0H100V100H0z"));
    // A box three times as wide as tall: half-height 50/3 reaches the side walls first.
    expect(roomAt(square, { x: 50, y: 50 }, 3)).toBeCloseTo(50 / 3);
    expect(roomAt(square, { x: 50, y: 90 }, 1)).toBeCloseTo(10);
    const spot = markerSpot(square, 3, [{ x: 50, y: 52 }]);
    expect(spot.point).toEqual({ x: 50, y: 52 });
    // A marker 30 by 10 pixels needs 30 / (2 * 3 * room) pixels per unit.
    expect(fitScale(spot, 3, { height: 10, width: 30 })).toBeCloseTo(30 / (6 * spot.room));
    expect(fitScale({ point: { x: 0, y: 0 }, room: 0 }, 3, { height: 10, width: 30 })).toBe(Number.POSITIVE_INFINITY);
  });

  it("finds room in a thin shape away from a poor preferred point", () => {
    const strip = shapeOf(pathRings("M0 0H200V20H0z"));
    const spot = markerSpot(strip, 4, [{ x: 1, y: 1 }]);
    expect(spot.room).toBeGreaterThan(8);
    expect(
      boxInsideShape(strip, {
        height: spot.room * 2 * 0.99,
        width: spot.room * 8 * 0.99,
        x: spot.point.x - spot.room * 4 * 0.99,
        y: spot.point.y - spot.room * 0.99
      })
    ).toBe(true);
  });

  it("marks land in a grid and leaves the rest as sea", () => {
    const grid = landGrid([circleShape({ x: 50, y: 50 }, 20)], { height: 100, width: 100, x: 0, y: 0 }, 50);
    expect(isLand(grid, { x: 50, y: 50 })).toBe(true);
    expect(isLand(grid, { x: 5, y: 5 })).toBe(false);
    expect(isLand(grid, { x: -10, y: 50 })).toBe(false);
  });

  it("gives every territory of both maps an outline and a spot inside it", () => {
    for (const { fit, scenarioPackage } of [spainFit, europeFit]) {
      // Every place has a room: each territory and each sea zone.
      expect(fit.territories.size).toBe(
        scenarioPackage.scenario.territories.length + scenarioPackage.scenario.seaZones.length
      );
      for (const [, room] of fit.territories) {
        expect(room.spot.room).toBeGreaterThan(0);
        expect(insideShape(room.shape, room.spot.point)).toBe(true);
      }
    }
  });
});

describe("markers", () => {
  it("groups each territory's units into one row per side, in faction order, a contested place's attacker first", () => {
    const { scenario } = spainFit.scenarioPackage;
    const game = initialGameState(scenario);
    const markers = territoryMarkers(scenario, game);
    const unitsPlaced = new Set(Object.values(game.units).map((unit) => unit.territoryId));
    expect(markers.map((marker) => marker.territoryId)).toEqual(
      scenario.territories.map((entry) => entry.id).filter((id) => unitsPlaced.has(id))
    );
    for (const marker of markers) {
      const order = scenario.factions
        .map((faction) => faction.id)
        .filter((id) => marker.rows.some((row) => row.factionId === id));
      const roles = marker.rows.map((row) => row.role);
      // A contested place reads attacker to defender.
      if (roles.includes("defender")) expect(roles.indexOf("defender")).toBe(roles.lastIndexOf("attacker") + 1);
      else expect(marker.rows.map((row) => row.factionId)).toEqual(order);
      for (const row of marker.rows) {
        const units = Object.values(game.units).filter(
          (unit) => unit.territoryId === marker.territoryId && unit.factionId === row.factionId
        );
        expect(row.count + row.aircraft).toBe(units.length);
      }
    }
    expect(markers.some((marker) => marker.rows.length > 1)).toBe(true);
    expect(markers.some((marker) => marker.rows.some((row) => row.aircraft > 0))).toBe(true);
  });

  it('prints the values and aircraft after them, never a count of units ("×6 20-24" read as six times 20-24)', () => {
    expect(markerRowText({ aircraft: 0, attack: 12, count: 5, defence: 23 })).toBe("12-23");
    expect(markerRowText({ aircraft: 2, attack: 4, count: 1, defence: 6 })).toBe("4-6 ✈︎2");
    expect(markerRowText({ aircraft: 3, attack: 0, count: 0, defence: 0 })).toBe("✈︎3");
    // The compact box prints the figures only; a side with aircraft alone still prints its count.
    expect(markerRowText({ aircraft: 2, attack: 4, count: 1, defence: 6 }, { aircraft: false })).toBe("4-6");
    expect(markerRowText({ aircraft: 3, attack: 0, count: 0, defence: 0 }, { aircraft: false })).toBe("✈︎3");
    const long = { aircraft: 0, attack: 12, count: 5, defence: 23 };
    expect(markerSize({ rows: [long, { aircraft: 0, attack: 1, count: 1, defence: 1 }] }, metrics)).toEqual({
      height: 2 * metrics.row,
      width: markerSize({ rows: [long] }, metrics).width
    });
  });

  it("sizes each level: level 1 is richer than the compact boxes, which are larger than a pip row", () => {
    const rows = [
      { aircraft: 2, attack: 12, count: 5, defence: 23 },
      { aircraft: 0, attack: 4, count: 2, defence: 6 }
    ];
    const marker = { rows };
    const one = markerSize(marker, metrics);
    const two = compactSize(marker, metrics);
    const three = pipsSize(marker, 35, metrics);
    expect(two.width).toBeLessThan(one.width);
    expect(two.height).toBeLessThan(one.height);
    expect(three.width).toBeLessThan(two.width);
    expect(three.height).toBeLessThan(two.height);
    expect(compactSize({ rows: [rows[0]!] }, metrics).height).toBe(metrics.compact.row);
  });

  it("sizes a pip continuously by attack plus defence, between the smallest and the largest, against the strongest force", () => {
    const strongest = 35;
    expect(pipDiameter({ attack: 12, defence: 23 }, strongest, metrics)).toBe(metrics.pip.max);
    expect(pipDiameter({ attack: 0, defence: 0 }, strongest, metrics)).toBe(metrics.pip.min);
    const sizes = [2, 6, 12, 20, 35].map((total) => pipDiameter({ attack: 0, defence: total }, strongest, metrics));
    expect([...sizes].sort((a, b) => a - b)).toEqual(sizes);
    expect(new Set(sizes).size).toBe(sizes.length);
    // Stronger than the strongest is no larger; no force on the map at all is the smallest.
    expect(pipDiameter({ attack: 50, defence: 50 }, strongest, metrics)).toBe(metrics.pip.max);
    expect(pipDiameter({ attack: 5, defence: 5 }, 0, metrics)).toBe(metrics.pip.min);
  });

  it("finds the strongest force of any side anywhere", () => {
    const { scenario } = spainFit.scenarioPackage;
    const markers = territoryMarkers(scenario, initialGameState(scenario));
    const strongest = strongestForce(markers);
    expect(strongest).toBeGreaterThan(0);
    expect(Math.max(...markers.flatMap((marker) => marker.rows.map((row) => row.attack + row.defence)))).toBe(
      strongest
    );
    expect(strongestForce([])).toBe(0);
  });
});

describe("the markers' text size", () => {
  it("follows a pixel --text-small, and falls back to 14 px for anything else", () => {
    expect(readTextSmall("16px")).toBe(16);
    expect(readTextSmall(" 19px ")).toBe(19);
    expect(readTextSmall("0.875rem")).toBe(14);
    expect(readTextSmall("")).toBe(14);
    expect(readTextSmall("2px")).toBe(14);
    expect(readTextSmall()).toBe(14);
    expect(markerMetrics(19).row).toBeGreaterThan(metrics.row);
  });
});

describe("deepest zoom", () => {
  it("is the scale at which the reference marker fits the smallest territory, for each map", () => {
    for (const { fit } of [spainFit, europeFit]) {
      expect(fit.smallest).toBeDefined();
      const scales = [...fit.territories.values()].map((room) => fitScale(room.spot, fit.aspect, reference));
      expect(fit.deepestScale).toBe(Math.max(...scales));
      // At that scale the reference marker lies inside every territory (touching the smallest's outline).
      for (const [, room] of fit.territories) {
        const width = (reference.width / fit.deepestScale) * 0.999;
        const height = (reference.height / fit.deepestScale) * 0.999;
        expect(
          boxInsideShape(room.shape, {
            height,
            width,
            x: room.spot.point.x - width / 2,
            y: room.spot.point.y - height / 2
          })
        ).toBe(true);
      }
    }
  });
});

describe("territories without an outline", () => {
  it("measure a dot at the anchor, a hundredth of the map across, and a drawn dot as its circle", () => {
    const { map } = spainFit.scenarioPackage;
    const [first, second] = [...map.territories.keys()];
    const fit = mapFit(map, new Map(), reference);
    const bare = fit.territories.get(first!)!;
    expect(bare.shape.bounds.width).toBeCloseTo((2 * Math.max(map.viewBox.width, map.viewBox.height)) / 100);
    expect(insideShape(bare.shape, map.territories.get(first!)!.unitAnchor)).toBe(true);
    expect(fit.territories.get(second!)!.spot.room).toBeGreaterThan(0);
    // Ceuta is drawn as a dot of radius 12: its outline is that circle.
    const ceuta = spainFit.fit.territories.get("ceuta" as TerritoryId)!;
    expect(ceuta.shape.bounds.width).toBeCloseTo(24);
  });
});

describe("callouts", () => {
  const overlaps = (boxes: readonly { readonly box: { height: number; width: number; x: number; y: number } }[]) =>
    boxes.flatMap((a, i) =>
      boxes
        .slice(i + 1)
        .filter((b) => intersects(a.box, b.box))
        .map(() => 1)
    ).length;

  it("never overlaps two markers, on either map, at any zoom", () => {
    for (const shipped of [spainFit, europeFit]) {
      const list = requests(shipped);
      for (const factor of [0.05, 0.1, 0.2, 0.4, 0.7, 1]) {
        const scale = shipped.fit.deepestScale * factor;
        const layout = placeMarkers(list, scale, {
          aspect: shipped.fit.aspect,
          gap: 4,
          land: shipped.fit.land,
          rings: defaultCalloutRings
        });
        expect(overlaps(layout.placements)).toBe(0);
        expect(layout.placements.length + layout.hidden.length).toBe(list.length);
      }
    }
  });

  it("puts every marker inside its territory at the deepest zoom, and leads callouts back to their spot", () => {
    for (const shipped of [spainFit, europeFit]) {
      const list = requests(shipped).filter(
        (request) => request.size.height === metrics.row && request.size.width <= reference.width
      );
      const deep = placeMarkers(list, shipped.fit.deepestScale, {
        aspect: shipped.fit.aspect,
        gap: 4,
        land: shipped.fit.land,
        rings: defaultCalloutRings
      });
      expect(deep.placements.every((placement) => placement.inside)).toBe(true);
      const far = placeMarkers(list, shipped.fit.deepestScale / 8, {
        aspect: shipped.fit.aspect,
        gap: 4,
        land: shipped.fit.land,
        rings: defaultCalloutRings
      });
      const callouts = far.placements.filter((placement) => !placement.inside);
      expect(callouts.length).toBeGreaterThan(0);
      for (const callout of callouts) {
        expect(callout.leader?.to).toEqual(nearestPoint(callout.box, callout.leader?.from ?? { x: 0, y: 0 }));
      }
    }
  });

  it("moves a marker inside once the zoom lets it fit", () => {
    const square = shapeOf(pathRings("M0 0H100V100H0z"));
    const spot = markerSpot(square, 2);
    const request: MarkerRequest = { size: { height: 20, width: 40 }, spot, territoryId: "here" as TerritoryId };
    const options = {
      aspect: 2,
      gap: 4,
      land: landGrid([square], { height: 300, width: 300, x: -100, y: -100 }, 30),
      rings: 3
    };
    const needed = fitScale(spot, 2, request.size);
    expect(placeMarkers([request], needed * 0.9, options).placements[0]?.inside).toBe(false);
    expect(placeMarkers([request], needed, options).placements[0]?.inside).toBe(true);
  });

  it("folds every marker with no room into the nearest marker drawn, so each is counted (rubric: where you stand)", () => {
    for (const [shipped, across] of [
      [europeFit, 412 / 3200],
      [europeFit, 664 / 2500],
      [spainFit, 412 / 1166]
    ] as const) {
      const list = requests(shipped);
      const layout = placeMarkers(list, across, {
        aspect: shipped.fit.aspect,
        focus: shipped.scenarioPackage.map.focus,
        gap: 4,
        land: shipped.fit.land,
        rings: defaultCalloutRings
      });
      const folded = [...layout.folds.values()].flat();
      expect([...folded].sort()).toEqual([...layout.hidden].sort());
      const drawn = new Set(layout.placements.map((placement) => placement.territoryId));
      for (const host of layout.folds.keys()) expect(drawn.has(host)).toBe(true);
      expect(drawn.size + folded.length).toBe(list.length);
    }
  });

  it("counts a fold only on a marker on screen when told where the screen is", () => {
    const list = requests(europeFit);
    const layout = placeMarkers(list, 412 / 3200, {
      aspect: europeFit.fit.aspect,
      gap: 4,
      land: europeFit.fit.land,
      rings: defaultCalloutRings
    });
    const [firstHost] = [...layout.folds.keys()];
    const away = layout.placements.find((placement) => placement.territoryId === firstHost)!.box;
    // A screen that leaves the first host out: its count moves to a marker inside.
    const screen = { height: 10_000, width: 10_000, x: away.x + away.width + 1, y: -5_000 };
    const refolded = foldHidden(list, layout.hidden, layout.placements, screen);
    expect(refolded.has(firstHost!)).toBe(false);
    expect([...refolded.values()].flat().sort()).toEqual([...layout.hidden].sort());
  });

  it("prefers the sea beside a coastal territory, and hides a marker with no room left", () => {
    const land = shapeOf(pathRings("M0 0H100V100H0z"));
    const island = shapeOf(pathRings("M98 40H102V44H98z"));
    const grid = landGrid([land], { height: 300, width: 400, x: -100, y: -100 }, 100);
    const options = { aspect: 2, gap: 2, land: grid, rings: 2 };
    const request: MarkerRequest = {
      size: { height: 20, width: 40 },
      spot: markerSpot(island, 2),
      territoryId: "isle" as TerritoryId
    };
    const [callout] = placeMarkers([request], 1, options).placements;
    expect(callout?.inside).toBe(false);
    expect(callout?.box.x).toBeGreaterThanOrEqual(100);
    // A crowd of markers on one spot: the ones that find no free room are hidden, never overlapped.
    const crowd = Array.from({ length: 40 }, (_, index) => ({
      ...request,
      territoryId: `isle-${String(index)}` as TerritoryId
    }));
    const layout = placeMarkers(crowd, 1, options);
    expect(layout.hidden.length).toBeGreaterThan(0);
    expect(overlaps(layout.placements)).toBe(0);
  });
});

describe("a general on the map", () => {
  it("is counted on his territory's marker, not told on the map by hover", () => {
    const { scenario } = shippedRegistry().require(spainId);
    const initial = initialGameState(scenario);
    const miaja = Object.values(initial.units).find(
      (unit) => generalOf(scenario, initial.raised, unit.id)?.name === "Jos\u00e9 Miaja"
    )!;
    const marker = territoryMarkers(scenario, initial).find((entry) => entry.territoryId === miaja.territoryId)!;
    const side = Object.values(initial.units).filter(
      (unit) => unit.territoryId === miaja.territoryId && unit.factionId === miaja.factionId
    );
    const row = marker.rows.find((entry) => entry.factionId === miaja.factionId)!;
    expect(row.count + row.aircraft).toBe(side.length);
  });
});

describe("marker sizes (fixes-51)", () => {
  it("never plans text under the small size, at any declared size", () => {
    for (const declared of [0, 9, 10, 13.9]) expect(markerMetrics(declared).text).toBe(14);
    expect(markerMetrics(16).text).toBe(16);
  });

  it("draws flags larger than before, and a pip at least 16 px, keeping 14 px for the smallest", () => {
    const metrics = markerMetrics(14);
    expect(metrics.flag).toBeGreaterThanOrEqual(18);
    expect(metrics.compact.flag).toBeGreaterThanOrEqual(14);
    expect(metrics.pip.min).toBeGreaterThanOrEqual(16);
    expect(metrics.pip.floor).toBe(14);
  });
});
