// @vitest-environment jsdom
// What each level of a territory's marker draws.
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { initialGameState } from "../../main/engine/resolution";
import type { ScenarioId, TerritoryId } from "../../main/engine/types";
import type { DetailLevel } from "../../main/map/detail";
import { MarkerLayer } from "../../main/map/MarkerLayer";
import { markerMetrics, strongestForce, type TerritoryMarker, territoryMarkers } from "../../main/map/markers";
import { mapWords } from "../../main/screens/MapScreenFrame";
import { shippedRegistry, spainId } from "../support/support";

afterEach(cleanup);

const metrics = markerMetrics(14);
const europe = shippedRegistry().require("third-coalition-1805" as ScenarioId).scenario;
const serbia = "serbia" as TerritoryId;
const madridId = "madrid" as TerritoryId;
const spainScenario = shippedRegistry().require(spainId).scenario;
const spainMarkers = territoryMarkers(spainScenario, initialGameState(spainScenario));
const madrid = spainMarkers.find((marker) => marker.territoryId === madridId)!;
const contested = territoryMarkers(europe, initialGameState(europe)).find((marker) => marker.territoryId === serbia)!;

function draw(
  marker: TerritoryMarker,
  scenario: typeof spainScenario,
  level: DetailLevel,
  extra: Partial<Parameters<typeof MarkerLayer>[0]> = {}
) {
  const placements = [{ box: { height: 60, width: 120, x: 20, y: 20 }, level, territoryId: marker.territoryId }];
  return render(
    <MarkerLayer
      describe={mapWords(scenario).marker}
      markers={new Map([[marker.territoryId, marker]])}
      metrics={metrics}
      placements={placements}
      selectedTerritoryId={undefined}
      strongest={strongestForce(spainMarkers)}
      toScreen={(point) => point}
      viewport={{ height: 400, width: 400 }}
      {...extra}
    />
  );
}

const spoken = mapWords(spainScenario).marker(madrid);

describe("level 1: full detail", () => {
  it("draws a row per side with its flag, attack-defence and aircraft, and no count of units", () => {
    draw(madrid, spainScenario, 1);
    const marker = document.querySelector<HTMLElement>(".map-marker")!;
    expect(marker).toHaveAttribute("data-level", "1");
    const rows = [...marker.querySelectorAll(".map-marker-row")];
    expect(rows[0]!.querySelector("svg.flag")).not.toBeNull();
    expect(rows.map((row) => row.textContent)).toEqual(expect.arrayContaining([expect.stringMatching(/\d/u)]));
    expect(rows.some((row) => row.textContent.endsWith("✈︎2"))).toBe(true);
    expect(marker.textContent).not.toContain("×");
    expect(marker).toHaveAccessibleName(spoken);
  });

  it("draws an arrow onto the defender of a contested place", () => {
    draw(contested, europe, 1);
    expect(document.querySelectorAll(".map-marker-row")).toHaveLength(2);
    expect(document.querySelector(".map-marker-arrow")).not.toBeNull();
  });
});

describe("level 2: a box per side", () => {
  it("draws the flag and attack-defence only, with no aircraft icon beside the figures", () => {
    draw(madrid, spainScenario, 2);
    const marker = document.querySelector<HTMLElement>(".map-marker")!;
    expect(marker).toHaveAttribute("data-level", "2");
    expect(marker.querySelector("svg.flag")).not.toBeNull();
    const texts = [...marker.querySelectorAll(".map-marker-row")].map((row) => row.textContent);
    expect(texts.some((text) => /^\d+-\d+$/u.test(text))).toBe(true);
    // A side with figures prints nothing else; only a side with aircraft alone prints its count.
    expect(texts.every((text) => /^\d+-\d+$/u.test(text) || /^✈︎\d+$/u.test(text))).toBe(true);
    expect(marker).toHaveAccessibleName(spoken);
  });

  it("puts the attacker-to-defender arrow between a contested place's two boxes", () => {
    draw(contested, europe, 2);
    expect(document.querySelectorAll(".map-marker-row")).toHaveLength(2);
    expect(
      document.querySelector(".map-marker-row:nth-child(2) .map-marker-arrow, .map-marker-row .map-marker-arrow")
    ).not.toBeNull();
  });
});

describe("level 3: a pip per side", () => {
  it("draws a flag disc for each side, larger for the stronger, and no text", () => {
    draw(contested, europe, 3, { strongest: strongestForce(territoryMarkers(europe, initialGameState(europe))) });
    const pips = [...document.querySelectorAll<HTMLElement>(".map-pip")];
    expect(pips).toHaveLength(contested.rows.length);
    for (const pip of pips) {
      expect(pip).toHaveAttribute("data-pip", "flag");
      expect(pip.querySelector("svg.flag")).not.toBeNull();
    }
    const widths = pips.map((pip) => Number.parseFloat(pip.style.width));
    const strengths = contested.rows.map((row) => row.attack + row.defence);
    expect(widths.every((width) => width >= metrics.pip.min && width <= metrics.pip.max)).toBe(true);
    // A stronger side's pip is never smaller.
    for (const [index, width] of widths.entries()) {
      for (const [other, otherWidth] of widths.entries())
        if (strengths[index]! > strengths[other]!) expect(width).toBeGreaterThanOrEqual(otherWidth);
    }
    expect(document.querySelector(".map-marker")).toHaveAccessibleName(mapWords(europe).marker(contested));
  });

  it("puts the attacker first with a small arrow onto the defender, and says nothing in print but the arrow", () => {
    draw(contested, europe, 3);
    const marker = document.querySelector<HTMLElement>(".map-marker")!;
    const order = [...marker.children].map((child) => child.className);
    expect(order).toEqual(["map-pip", "map-pip-arrow", "map-pip"]);
    expect(marker.querySelector(".map-pip-arrow")).toHaveAttribute("aria-hidden", "true");
    const factions = [...marker.querySelectorAll(".map-pip")].map((pip) => pip.getAttribute("data-faction"));
    expect(factions).toEqual(contested.rows.map((row) => row.factionId));
  });

  it("draws every pip at its smallest where nothing larger fit", () => {
    const placements = [
      {
        box: { height: 12, width: 40, x: 20, y: 20 },
        level: 3 as const,
        shrunk: true,
        territoryId: contested.territoryId
      }
    ];
    render(
      <MarkerLayer
        describe={mapWords(europe).marker}
        markers={new Map([[serbia, contested]])}
        metrics={metrics}
        placements={placements}
        selectedTerritoryId={undefined}
        strongest={50}
        toScreen={(point) => point}
        viewport={{ height: 400, width: 400 }}
      />
    );
    const widths = [...document.querySelectorAll<HTMLElement>(".map-pip")].map((pip) =>
      Number.parseFloat(pip.style.width)
    );
    expect(new Set(widths)).toEqual(new Set([metrics.pip.floor]));
  });
});

describe("level 4: nothing drawn", () => {
  it("keeps a marker with no size and no text, named in full", () => {
    draw(madrid, spainScenario, 4);
    const marker = document.querySelector<HTMLElement>(".map-marker")!;
    expect(marker).toHaveAttribute("data-level", "4");
    expect(marker.textContent).toBe("");
    expect(marker.querySelector("svg, .map-pip")).toBeNull();
    expect(marker.style.width).toBe("");
    expect(marker).toHaveAccessibleName(spoken);
  });
});

describe("every level", () => {
  it("says the same words, and presses its place's units where it can be dragged", () => {
    const names = ([1, 2, 3, 4] as const).map((level) => {
      const view = draw(madrid, spainScenario, level, { drag: { hint: "Drag to move", unitIds: () => [] } });
      const name = document.querySelector(".map-marker")!.getAttribute("aria-label");
      view.unmount();
      return name;
    });
    expect(new Set(names)).toEqual(new Set([spoken]));
  });

  it("does not draw a marker panned off the screen", () => {
    draw(madrid, spainScenario, 2, { viewport: { height: 10, width: 10 } });
    expect(document.querySelector(".map-marker")).toBeNull();
  });

  it("marks the selected place, and drags the place's units from a pip", () => {
    const onUnits = vi.fn(() => []);
    draw(madrid, spainScenario, 3, { drag: { hint: "Drag to move", unitIds: onUnits }, selectedTerritoryId: madridId });
    const marker = document.querySelector<HTMLElement>(".map-marker")!;
    expect(marker).toHaveAttribute("data-selected", "true");
    fireEvent.pointerDown(marker);
    expect(onUnits).toHaveBeenCalled();
  });
});
