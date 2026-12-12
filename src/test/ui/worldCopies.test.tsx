// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { initialGameState } from "../../main/engine/resolution";
import { SubTerritoryWash } from "../../main/map/layers/SubTerritoryLayer";
import { prepareGeometry } from "../../main/map/markup";
import { TerrainLayer } from "../../main/map/TerrainLayer";
import { VectorLayer } from "../../main/map/VectorLayer";
import { staticMapView } from "../../main/map/view";
import { spainId, testRegistry } from "../support/support";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// Spain's map stands in for a whole world here: the layers only read the copies they are given.
const scenarioPackage = testRegistry().require(spainId);
const game = initialGameState(scenarioPackage.scenario);

describe("a copy of a whole-world map", () => {
  it("draws the places again, tappable but with no tab stops, roles or ids, after the map itself", () => {
    const svg = readFileSync(scenarioPackage.map.geometryPath.replace(/^\//, ""), "utf8");
    const geometry = prepareGeometry(svg, scenarioPackage.map, (id) => id);
    const { container } = render(
      <VectorLayer
        contextLabels={scenarioPackage.map.contextLabels}
        copies={[0, 2000]}
        game={game}
        geometry={geometry}
        hiddenNames={new Set()}
        hiddenOrnaments={new Set()}
        labelPx={14}
        level="overview"
        map={scenarioPackage.map}
        orderLines
        scenario={scenarioPackage.scenario}
        unit={1}
        view={staticMapView}
        visible={{ height: 1200, width: 1440, x: -680, y: -540 }}
        water={{ labels: [], riverLabels: [] }}
      />
    );
    const copies = container.querySelectorAll(".map-world-copy");
    // Below the rail and above it: shapes, then names and cities.
    expect(copies.length).toBe(2);
    for (const copy of copies) {
      expect(copy).toHaveAttribute("aria-hidden", "true");
      expect(copy).toHaveAttribute("transform", "translate(2000 0)");
      expect(copy.querySelectorAll("[tabindex], [role], [id]")).toHaveLength(0);
    }
    const territoryId = scenarioPackage.scenario.territories[0]!.id;
    expect(copies[0]?.querySelector(`[data-territory-id="${territoryId}"]`)).not.toBeNull();
    // The first match is the map's own, focusable place.
    expect(container.querySelector(`.map-region[data-territory-id="${territoryId}"]`)).toHaveAttribute("tabindex", "0");
  });

  it("washes the provinces again, one turn over", async () => {
    const toScreen = (point: { readonly x: number; readonly y: number }) => point;
    const { container } = render(
      <svg>
        <SubTerritoryWash
          borders
          copies={[0, -500]}
          game={game}
          level="overview"
          scenarioPackage={scenarioPackage}
          toScreen={toScreen}
          toScreenFlat={toScreen}
          unitSymbols={new Map()}
          view={staticMapView}
        />
      </svg>
    );
    await waitFor(() => {
      expect(container.querySelector('g[transform="translate(-500 0)"] .sub-territory-border')).not.toBeNull();
    });
  });

  it("places the relief pictures again where the view crosses the far side", () => {
    vi.useFakeTimers();
    const rect = { height: 10, width: 1000, x: -500, y: 0 };
    const { container } = render(
      <TerrainLayer
        layers={[{ bounds: rect, url: "overview" }]}
        onFallback={vi.fn()}
        place={(bounds) => bounds}
        visible={{ height: 10, width: 200, x: 400, y: 0 }}
        world={{ content: rect, wrapWidth: 1000 }}
      />
    );
    expect([...container.querySelectorAll("img")].map((img) => img.style.left)).toEqual(["-500px", "500px"]);
    vi.useRealTimers();
  });
});
