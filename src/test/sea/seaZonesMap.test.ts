// @vitest-environment jsdom
// The 1805 map's sea zones: the build's clipping, the map package, and the geometry the app draws.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { containsPoint, type Point } from "../../../scripts/map/geometry.ts";
import { traceZones } from "../../../scripts/map/seaZones.ts";
import { prepareGeometry } from "../../main/map/markup";
import { pathRings } from "../../main/map/shapes";
import { checkMap, indexMap } from "../../main/scenarios/loader/map";
import { mapSchema } from "../../main/scenarios/schema/mapSchema";

const read = (file: string): string => readFileSync(join(process.cwd(), file), "utf8");
const mapDocument = mapSchema.parse(JSON.parse(read("src/scenarios/third-coalition-1805/map.json")));
const source = JSON.parse(read("scripts/sources/sea-zones-1805.json")) as { zones: { id: string; name: string }[] };
const zonesSvg = read("assets/maps/europe-sea-zones.svg");
const ids = source.zones.map((zone) => zone.id);

const outlines = new Map(
  [...zonesSvg.matchAll(/<path id="zone-([^"]+)" d="([^"]+)"/gu)].map(([, id = "", d = ""]) => [id, pathRings(d)])
);
const inside = (id: string, point: Point): boolean =>
  containsPoint(
    (outlines.get(id) ?? []).map((ring) => [...ring]),
    point
  );

describe("the build's zones", () => {
  it("clips a zone to the water, gives every water cell one owner, and leaves holes for islands", () => {
    // A land stripe down the middle of a small world; zone `a` is listed first and reaches over it and over `b`.
    const stripe = (point: Point): boolean => point.x >= 40 && point.x < 60 && point.y > 10;
    const world = traceZones({
      bounds: { height: 100, width: 100, x: 0, y: 0 },
      cell: 2,
      isLand: stripe,
      minimumArea: 4,
      project: ([x, y]) => ({ x, y }),
      tolerance: 0.5,
      zones: [
        {
          id: "a",
          name: "A",
          polygon: [
            [0, 0],
            [70, 0],
            [70, 100],
            [0, 100]
          ]
        },
        {
          id: "b",
          name: "B",
          polygon: [
            [30, 0],
            [100, 0],
            [100, 100],
            [30, 100]
          ]
        }
      ]
    });
    const [a, b] = world.zones;
    for (const point of [
      { x: 50, y: 50 },
      { x: 45, y: 80 }
    ]) {
      expect(containsPoint(a?.rings ?? [], point)).toBe(false);
      expect(containsPoint(b?.rings ?? [], point)).toBe(false);
    }
    // The sea over the stripe's top, joining its two sides, goes to `a`; `b` keeps only what `a` leaves.
    expect(containsPoint(a?.rings ?? [], { x: 50, y: 5 })).toBe(true);
    expect(containsPoint(b?.rings ?? [], { x: 50, y: 5 })).toBe(false);
    expect(containsPoint(b?.rings ?? [], { x: 90, y: 50 })).toBe(true);
    expect(containsPoint(a?.rings ?? [], { x: 90, y: 50 })).toBe(false);
  });

  it("refuses a zone with no water in it", () => {
    expect(() =>
      traceZones({
        bounds: { height: 10, width: 10, x: 0, y: 0 },
        cell: 1,
        isLand: () => true,
        minimumArea: 1,
        project: ([x, y]) => ({ x, y }),
        tolerance: 0.5,
        zones: [
          {
            id: "dry",
            name: "Dry",
            polygon: [
              [0, 0],
              [10, 0],
              [10, 10]
            ]
          }
        ]
      })
    ).toThrow(/no water/u);
  });
});

describe("the 1805 sea zone map entries", () => {
  it("draw every zone of the source, each with an anchor inside its own outline and no other", () => {
    expect([...outlines.keys()].sort()).toEqual([...ids].sort());
    expect(Object.keys(mapDocument.seaZones?.entries ?? {}).sort()).toEqual([...ids].sort());
    for (const id of ids) {
      const anchor = mapDocument.seaZones?.entries[id]?.unitAnchor ?? { x: 0, y: 0 };
      expect(inside(id, anchor)).toBe(true);
      expect(ids.filter((other) => other !== id && inside(other, anchor))).toEqual([]);
    }
  });
});

describe("the map package with sea zones", () => {
  it("keeps the zones a scenario lists, as places with an anchor and a region of their own", () => {
    const listed = indexMap(mapDocument, ["sea-gibraltar", "sea-not-drawn"]);
    expect(listed.territories.get("sea-gibraltar" as never)?.unitAnchor).toEqual(
      mapDocument.seaZones?.entries["sea-gibraltar"]?.unitAnchor
    );
    expect([...(listed.seaZones?.regions ?? [])]).toEqual([["zone-sea-gibraltar", "sea-gibraltar"]]);
    expect(indexMap(mapDocument).seaZones).toBeUndefined();
  });

  it("asks for an entry for every zone the scenario lists", () => {
    const scenario = {
      cities: [],
      seaZones: [{ id: "sea-nowhere" }],
      subTerritories: [],
      territories: [],
      unitTypes: []
    };
    const issues = checkMap(scenario as never, mapDocument, new Set());
    expect(issues.some((issue) => issue.includes("sea-nowhere"))).toBe(true);
  });

  it("draws the zones as selectable places, apart from the land's borders", () => {
    const map = indexMap(mapDocument, ["sea-gibraltar", "sea-alboran"]);
    const names = new Map([
      ["sea-gibraltar", "Strait of Gibraltar"],
      ["sea-alboran", "Alboran Sea"]
    ]);
    const prepared = prepareGeometry(
      '<svg xmlns="http://www.w3.org/2000/svg"><g id="map-group"/></svg>',
      map,
      (id) => names.get(id) ?? id,
      zonesSvg
    );
    expect(prepared.seaZones).toEqual(new Set(["sea-gibraltar", "sea-alboran"]));
    expect(prepared.markup).toContain('data-territory-id="sea-gibraltar"');
    expect(prepared.markup).toContain("map-sea-zone");
    expect(prepared.markup).not.toContain("sea-black-sea");
    expect(prepared.shapes.get("sea-gibraltar" as never)?.rings.length).toBeGreaterThan(0);
  });

  it("leaves out a zone whose element is missing, and strokes only the shared borders, after the land", () => {
    const map = indexMap(mapDocument, ["sea-gibraltar", "sea-alboran"]);
    const without = zonesSvg.replace(/<path id="zone-sea-alboran"[^>]*>/u, "");
    const prepared = prepareGeometry(
      '<svg xmlns="http://www.w3.org/2000/svg"><path id="land" d="M0 0Z"/></svg>',
      map,
      (id) => id,
      without
    );
    expect(prepared.seaZones).toEqual(new Set(["sea-gibraltar"]));
    expect(prepared.markup.indexOf('id="land"')).toBeLessThan(prepared.markup.indexOf("map-sea-zones"));
    expect(prepared.markup).toContain("map-sea-zone-borders");
  });
});
