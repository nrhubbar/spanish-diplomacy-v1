// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { initialGameState } from "../../main/engine/resolution";
import type { AirMissionOrder, SubTerritoryId } from "../../main/engine/types";
import { AirLayer, basePoint } from "../../main/map/layers/AirLayer";
import { territoryMarkers } from "../../main/map/markers";
import { BattleIconLayer } from "../../main/map/BattleIconLayer";
import { DestinationPinLayer, placeOddsPlaques } from "../../main/map/DestinationPinLayer";
import { staticMapView } from "../../main/map/view";
import type { ScenarioPackage } from "../../main/scenarios/loader";
import { faction, spain, spainWithAir, territory, unit } from "../support/support";

afterEach(cleanup);

const scenario = spainWithAir();
const republic = faction("republic");
const bomber = unit("rep-breguet-bombers");
const sub = (id: string): SubTerritoryId => id as SubTerritoryId;

const start = initialGameState(scenario);
const raid: AirMissionOrder = {
  factionId: republic,
  kind: "air-mission",
  mission: { kind: "raid", subTerritoryId: sub("burgos") },
  unitId: bomber
};

describe("the air layer (B1, M3)", () => {
  it("counts aircraft apart from the armies on the markers", () => {
    const madrid = territoryMarkers(scenario, start).find((marker) => marker.territoryId === territory("madrid"));
    expect(madrid?.rows.find((row) => row.factionId === republic)?.aircraft).toBe(2);
    expect(
      territoryMarkers(spain(), initialGameState(spain())).every((marker) =>
        marker.rows.every((row) => row.aircraft === 0)
      )
    ).toBe(true);
  });

  const pkg = { map: mapStub(), scenario } as unknown as ScenarioPackage;
  const toScreen = (point: { readonly x: number; readonly y: number }) => point;

  it("draws planned missions from the base and the selected aircraft's ring, and nothing for an aircraft not on the map", () => {
    const view = { ...staticMapView, plannedAirMissions: [raid], selectedAircraftId: bomber };
    const { container } = render(
      <AirLayer
        game={start}
        level="overview"
        scenarioPackage={pkg}
        toScreen={toScreen}
        unitSymbols={new Map()}
        view={view}
      />
    );
    expect(container.querySelector(".air-range-ring")).not.toBeNull();
    const line = container.querySelector('.air-mission-line[data-mission="raid"]');
    // The base is the airfield's town when the faction holds one there, else the territory's label.
    const base = basePoint(scenario, pkg.map, start, start.units[bomber]!);
    expect({ x: Number(line?.getAttribute("x1")), y: Number(line?.getAttribute("y1")) }).toEqual({
      x: base.x,
      y: base.y
    });
    expect(screen.queryByRole("button")).toBeNull();
    cleanup();
    const gone: AirMissionOrder = { ...raid, unitId: unit("gone") };
    const { container: none } = render(
      <AirLayer
        game={start}
        level="detail"
        scenarioPackage={pkg}
        toScreen={toScreen}
        unitSymbols={new Map()}
        view={{ ...staticMapView, plannedAirMissions: [gone], selectedAircraftId: unit("gone") }}
      />
    );
    expect(none).toBeEmptyDOMElement();
  });
});

describe("battle icons on the resolution map (B5, D8)", () => {
  const marks = [{ at: { x: 10, y: 20 }, key: "a|b", territoryId: territory("andalucia"), title: "Defender routed" }];
  const toScreen = (point: { readonly x: number; readonly y: number }) => point;

  it("names the result in a tooltip button that is part of its territory's hit area (U-10)", () => {
    render(<BattleIconLayer marks={marks} scenario={scenario} toScreen={toScreen} />);
    const button = screen.getByRole("button", { name: "Battle for Andaluc\u00eda: Defender routed" });
    const icon = button.closest<HTMLElement>(".battle-icon");
    expect(icon).toHaveAttribute("data-territory-id", "andalucia");
    expect(icon).toHaveStyle({ left: "10px", top: "20px" });
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("is absent without battles", () => {
    const { container: none } = render(<BattleIconLayer marks={[]} scenario={scenario} toScreen={toScreen} />);
    expect(none).toBeEmptyDOMElement();
  });
});

describe("destination plaques on a phone (M8)", () => {
  it("keeps plaques inside the map, pulling one in from the edge", () => {
    const viewport = { height: 300, width: 200 };
    const spots = placeOddsPlaques(
      [
        { at: { x: 195, y: 100 }, territoryId: territory("valencia"), text: "Reinforce" },
        { at: { x: 100, y: 150 }, territoryId: territory("madrid"), text: "1:1" }
      ],
      [],
      viewport
    );
    for (const rect of spots.values()) {
      expect(rect.x).toBeGreaterThanOrEqual(6);
      expect(rect.x + rect.width).toBeLessThanOrEqual(194);
    }
    // Without a viewport, the first free spot is taken as it is.
    expect(
      placeOddsPlaques([{ at: { x: 195, y: 100 }, territoryId: territory("valencia"), text: "Reinforce" }], []).get(
        territory("valencia")
      )!.x
    ).toBeGreaterThan(150);
  });

  it("pins each target's number by its name, for the eye only, inside the map", () => {
    const pins = new Map([
      [territory("valencia"), 1],
      [territory("aragon"), 2]
    ]);
    const { container } = render(
      <DestinationPinLayer
        counters={[]}
        labelAt={() => ({ x: 195, y: 100 })}
        pins={pins}
        viewport={{ height: 300, width: 200 }}
      />
    );
    const layer = container.querySelector(".pin-layer");
    expect(layer).toHaveAttribute("aria-hidden", "true");
    const shown = [...container.querySelectorAll(".target-pin")];
    expect(shown.map((pin) => [pin.getAttribute("data-territory-id"), pin.textContent])).toEqual([
      ["valencia", "1"],
      ["aragon", "2"]
    ]);
    for (const pin of shown) expect(Number.parseFloat((pin as HTMLElement).style.left)).toBeLessThanOrEqual(194);
  });
});

/** A map package stub: every territory's label and every city at a distinct point. */
function mapStub() {
  const territories = new Map(
    scenario.territories.map((entry, index) => [
      entry.id,
      { label: { tier: "overview", x: 100 + 60 * index, y: 300 }, shape: undefined }
    ])
  );
  const cities = new Map(
    scenario.cities.map((entry, index) => [entry.id, { tier: "overview", x: 100 + 60 * index, y: 500 }])
  );
  return { cities, territories };
}

describe("the legend's Milestone 3 entries (m11, X8)", () => {
  it("lists rail, aircraft and generals where the board has them, each with its symbol", async () => {
    const { legendEntries, MapLegend } = await import("../../main/map/MapLegend");
    expect(legendEntries(scenario, start, staticMapView)).toEqual(
      expect.arrayContaining(["rail", "aircraft", "general"])
    );
    render(<MapLegend game={start} scenario={scenario} view={staticMapView} />);
    expect(screen.getByText(/^Aircraft at their airfield/u)).toBeInTheDocument();
    expect(screen.getByText(/^General with his units$/u)).toBeInTheDocument();
    expect(screen.getByText(/^Units: attack-defence/u)).toBeInTheDocument();
  });
});
