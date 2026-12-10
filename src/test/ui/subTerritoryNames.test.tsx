// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { initialGameState } from "../../main/engine/resolution";
import type { ScenarioId, SubTerritoryId } from "../../main/engine/types";
import { maxZoomFor, pixelsPerUnit, type Viewport } from "../../main/map/camera";
import { SubTerritoryLayer } from "../../main/map/layers/SubTerritoryLayer";
import { cachedClear, clearScales, nameShows, nameWidth } from "../../main/map/layers/subTerritoryNames";
import { mapFit } from "../../main/map/mapFit";
import { markerMetrics, referenceSize } from "../../main/map/markers";
import { prepareGeometry } from "../../main/map/markup";
import { type MapView, staticMapView } from "../../main/map/view";
import { territoryName } from "../../main/presentation/words/names";
import type { ScenarioPackage } from "../../main/scenarios/loader";
import { shippedRegistry, spainId, testRegistry } from "../support/support";

afterEach(cleanup);

const sub = (id: string): SubTerritoryId => id as SubTerritoryId;
const name = (id: string, x: number, y: number, width = 40) => ({ id: sub(id), point: { x, y }, width });

describe("Revision 2: how far in a district name clears the others", () => {
  it("measures a name by its letters, a territory's in wider small capitals", () => {
    expect(nameWidth("Henares", 10)).toBeCloseTo(38.5);
    expect(nameWidth("Madrid", 10, "territory")).toBeCloseTo(37.2);
  });

  it("has nothing to clear with no names, and a lone name clears at once", () => {
    expect(clearScales([], 10).size).toBe(0);
    expect(clearScales([name("a", 0, 0)], 10).get(sub("a"))).toBe(0);
  });

  it("clears side by side, one above the other, or the easier way when apart both ways", () => {
    // Same height (dy = 0): 40 px apart plus a letter's height, over 10 map units.
    expect(clearScales([name("a", 0, 0), name("b", 10, 0)], 10).get(sub("a"))).toBeCloseTo(5);
    // Same column (dx = 0): a line (12 px) plus a letter's height, over 10 map units.
    expect(clearScales([name("a", 0, 0), name("c", 0, 10)], 10).get(sub("c"))).toBeCloseTo(2.2);
    expect(clearScales([name("a", 0, 0), name("d", 10, 10)], 10).get(sub("a"))).toBeCloseTo(2.2);
    // On one point they never clear: the deepest zoom shows them all the same (`nameShows`).
    expect(clearScales([name("a", 0, 0), name("e", 0, 0)], 10).get(sub("e"))).toBe(Number.POSITIVE_INFINITY);
  });

  it("keeps clear of the territory names, which have no scale of their own", () => {
    const clear = clearScales([name("a", 0, 0)], 10, [{ point: { x: 0, y: 5 }, width: 60 }]);
    expect(clear.get(sub("a"))).toBeCloseTo(4.4);
    expect(clear.size).toBe(1);
  });

  it("shows a name from its clearing scale, not just below it, and every name at the deepest zoom", () => {
    const least = clearScales([name("a", 0, 0), name("b", 10, 0)], 10).get(sub("a"))!;
    expect(nameShows(least, least * 0.99, 100)).toBe(false);
    expect(nameShows(least, least, 100)).toBe(true);
    // Clearing only past the deepest zoom, or never: shown at the deepest zoom.
    expect(nameShows(8, 3, 3)).toBe(true);
    expect(nameShows(Number.POSITIVE_INFINITY, 3 * (1 - 1e-9), 3)).toBe(true);
    expect(nameShows(Number.POSITIVE_INFINITY, 2.9, 3)).toBe(false);
    expect(nameShows(undefined, 100, 3)).toBe(false);
  });
});

describe("Revision 2: the measured names per map", () => {
  const spainPackage = (): ScenarioPackage => testRegistry().require(spainId);

  it("measures a set of names once, and again for another text size", () => {
    const pkg = spainPackage();
    const names = pkg.scenario.subTerritories.slice(0, 6);
    const first = cachedClear(pkg, names, 14);
    expect(cachedClear(pkg, names, 14)).toBe(first);
    expect(cachedClear(pkg, names, 18)).not.toBe(first);
    expect([...first.keys()]).toEqual(names.map((each) => each.id));
  });

  it("leaves out a district the map has no point for, and never clears one on a territory's name", () => {
    const base = spainPackage();
    const cordoba = base.map.subTerritories!.entries.get(sub("cordoba"))!;
    const sevilla = base.map.subTerritories!.entries.get(sub("sevilla"))!;
    const andalucia = [...base.map.territories].find(([, entry]) => entry.label.x !== cordoba.label.x)!;
    const entries = new Map(
      [...base.map.subTerritories!.entries]
        .filter(([id]) => id !== sub("cordoba"))
        .map(([id, entry]) => [id, id === sub("sevilla") ? { ...sevilla, label: andalucia[1].label } : entry])
    );
    const map = { ...base.map, subTerritories: { ...base.map.subTerritories!, entries } };
    const names = base.scenario.subTerritories.filter(
      (each) => each.id === sub("cordoba") || each.id === sub("sevilla")
    );
    const clear = cachedClear({ map, scenario: base.scenario }, names, 14);
    expect(clear.has(sub("cordoba"))).toBe(false);
    expect(clear.get(sub("sevilla"))).toBe(Number.POSITIVE_INFINITY);
  });
});

/** The names drawn by the layer, at this scale, with the deepest zoom at `maxScale`. */
function namesShown(
  pkg: ScenarioPackage,
  scale: number,
  maxScale: number,
  options: { readonly borders?: boolean; readonly view?: MapView } = {}
): readonly (string | null)[] {
  const { container, unmount } = render(
    <svg>
      <SubTerritoryLayer
        borders={options.borders ?? true}
        game={initialGameState(pkg.scenario)}
        labelPx={14}
        level="detail"
        maxScale={maxScale}
        scenarioPackage={pkg}
        toScreen={(point) => ({ x: point.x * scale, y: point.y * scale })}
        unitSymbols={new Map()}
        view={options.view ?? staticMapView}
      />
    </svg>
  );
  const shown = [...container.querySelectorAll(".sub-territory-name")].map((node) => node.textContent);
  unmount();
  return shown;
}

/** The districts the layer names with every border on: all but a capital its city names. */
function namedDistricts({ map, scenario }: ScenarioPackage): readonly string[] {
  return scenario.subTerritories
    .filter((each) => map.subTerritories?.entries.has(each.id) === true)
    .filter(
      (each) =>
        !(
          scenario.index.territories.get(each.territoryId)?.capitalSubTerritoryId === each.id && each.cityIds.length > 0
        )
    )
    .map((each) => each.name);
}

describe("Revision 2: district names on the map", () => {
  it("hides crowded names zoomed out and shows them zoomed in", () => {
    const pkg = testRegistry().require(spainId);
    const far = namesShown(pkg, 0.05, 1000);
    const near = namesShown(pkg, 200, 1000);
    expect(far.length).toBeLessThan(near.length);
    expect(near).toEqual(expect.arrayContaining([...far]));
  });

  it("names the focused district's territory however crowded, and every name at the deepest zoom", () => {
    const pkg = testRegistry().require(spainId);
    const henares = { ...staticMapView, focusedSubTerritoryId: sub("henares") };
    // So far out that nothing clears: only Madrid's districts, where Henares is focused.
    const focused = namesShown(pkg, 0.01, 1000, { borders: false, view: henares });
    const madrid = pkg.scenario.subTerritories.filter((each) => each.territoryId === "madrid").map((each) => each.name);
    expect(focused).toContain("Henares");
    expect(focused.every((each) => madrid.includes(each ?? ""))).toBe(true);
    // The deepest zoom is that far out: every name shows there.
    expect([...namesShown(pkg, 0.01, 0.01)].sort()).toEqual([...namedDistricts(pkg)].sort());
  });

  it.each([
    ["Spain", spainId],
    ["Europe", "third-coalition-1805" as ScenarioId]
  ])("shows every district name of %s at or before the map's deepest zoom", async (_label, id) => {
    const registry = shippedRegistry();
    const pkg = registry.require(id);
    const assets = await registry.loadAssets(id);
    const geometry = prepareGeometry(assets.geometrySvg, pkg.map, (territoryId) =>
      territoryName(pkg.scenario, territoryId)
    );
    const fit = mapFit(pkg.map, geometry.shapes, referenceSize(markerMetrics(14)));
    const viewport: Viewport = { height: 704, insetBottom: 0, insetRight: 0, width: 1280 };
    const bounds = { content: pkg.map.viewBox, deepestScale: fit.deepestScale, focus: pkg.map.focus };
    const deepest = pixelsPerUnit({ centerX: 0, centerY: 0, zoom: maxZoomFor(viewport, bounds) }, viewport, bounds);
    const named = namedDistricts(pkg);
    expect(named.length).toBeGreaterThan(30);
    expect([...namesShown(pkg, deepest, deepest)].sort()).toEqual([...named].sort());
    // Most clear by themselves well before then.
    expect(namesShown(pkg, deepest * 0.75, deepest).length).toBeGreaterThan(named.length / 2);
  });
});
