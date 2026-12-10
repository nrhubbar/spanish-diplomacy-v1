// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { isMissionAction } from "../../main/engine/actions";
import { initialGameState } from "../../main/engine/resolution";
import type { AirMissionOrder, GameState, SubTerritoryId } from "../../main/engine/types";
import { AirLayer } from "../../main/map/layers/AirLayer";
import { staticMapView } from "../../main/map/view";
import { chooseAllUnits, offersHere, openSubject, type PlanningSession } from "../../main/state/planning";
import { emptyDraft } from "../../main/state/session";
import { faction, shippedRegistry, spainId, spainWithAir, territory, unit, testGame } from "../support/support";
import { shapeOf } from "../support/drafts";

/** Air on the map. */

afterEach(cleanup);

function planning(state: GameState): PlanningSession {
  return {
    draft: emptyDraft,
    factionId: faction("republic"),
    game: { assignments: {}, history: [], ready: [], scenarioId: spainId, gameId: testGame, state },
    phase: "planning"
  };
}

describe("note 7: a bomber raid's order line ends at the target sub-territory", () => {
  it("draws the raid line to Burgos, not to the Castilla y Leon label", () => {
    const scenario = spainWithAir();
    const pkg = shippedRegistry().require(spainId);
    const start = initialGameState(scenario);
    const toScreen = (point: { readonly x: number; readonly y: number }) => point;
    const scenarioPackage = { ...pkg, scenario };
    const raid: AirMissionOrder = {
      factionId: faction("republic"),
      kind: "air-mission",
      mission: { kind: "raid", subTerritoryId: "burgos" as SubTerritoryId },
      unitId: unit("rep-breguet-bombers")
    };
    const view = { ...staticMapView, plannedAirMissions: [raid] };
    const { container } = render(
      <AirLayer
        game={start}
        level="detail"
        scenarioPackage={scenarioPackage}
        toScreen={toScreen}
        unitSymbols={new Map()}
        view={view}
      />
    );
    const line = container.querySelector('.air-mission-line[data-mission="raid"]');
    expect(line).not.toBeNull();
    const end = { x: Number(line?.getAttribute("x2")), y: Number(line?.getAttribute("y2")) };
    const territoryLabel = pkg.map.territories.get(territory("castilla-y-leon"))?.label;
    const burgos = pkg.map.subTerritories?.entries.get("burgos" as SubTerritoryId);
    expect(burgos).toBeDefined();
    // Today the line ends at the territory label of Castilla y Leon.
    expect(end).not.toEqual({ x: territoryLabel?.x, y: territoryLabel?.y });
    expect([burgos?.label, burgos?.capital]).toContainEqual(end);
  });

  it("still ends a territory mission (Air Support) on the territory's label", () => {
    const scenario = spainWithAir();
    const pkg = shippedRegistry().require(spainId);
    const start = initialGameState(scenario);
    const toScreen = (point: { readonly x: number; readonly y: number }) => point;
    const scenarioPackage = { ...pkg, scenario };
    const support: AirMissionOrder = {
      factionId: faction("republic"),
      kind: "air-mission",
      mission: { kind: "support", territoryId: territory("castilla-la-mancha") },
      unitId: unit("rep-breguet-bombers")
    };
    const { container } = render(
      <AirLayer
        game={start}
        level="detail"
        scenarioPackage={scenarioPackage}
        toScreen={toScreen}
        unitSymbols={new Map()}
        view={{ ...staticMapView, plannedAirMissions: [support] }}
      />
    );
    const line = container.querySelector('.air-mission-line[data-mission="support"]');
    const label = pkg.map.territories.get(territory("castilla-la-mancha"))?.label;
    expect({ x: Number(line?.getAttribute("x2")), y: Number(line?.getAttribute("y2")) }).toEqual({
      x: label?.x,
      y: label?.y
    });
  });

  it("falls back to the territory's label on a map without sub-territories", () => {
    const scenario = spainWithAir();
    const pkg = shippedRegistry().require(spainId);
    const start = initialGameState(scenario);
    const toScreen = (point: { readonly x: number; readonly y: number }) => point;
    const map = { ...pkg.map };
    delete (map as { subTerritories?: unknown }).subTerritories;
    const scenarioPackage = { ...pkg, map, scenario };
    const raid: AirMissionOrder = {
      factionId: faction("republic"),
      kind: "air-mission",
      mission: { kind: "raid", subTerritoryId: "burgos" as SubTerritoryId },
      unitId: unit("rep-breguet-bombers")
    };
    const { container } = render(
      <AirLayer
        game={start}
        level="detail"
        scenarioPackage={scenarioPackage}
        toScreen={toScreen}
        unitSymbols={new Map()}
        view={{ ...staticMapView, plannedAirMissions: [raid] }}
      />
    );
    const line = container.querySelector('.air-mission-line[data-mission="raid"]');
    const label = pkg.map.territories.get(territory("castilla-y-leon"))?.label;
    expect({ x: Number(line?.getAttribute("x2")), y: Number(line?.getAttribute("y2")) }).toEqual({
      x: label?.x,
      y: label?.y
    });
  });
});

describe("aircraft on the map (U-11)", () => {
  it("draws the selected aircraft's range ring at its base, and nothing without a ring or a mission", () => {
    const scenario = spainWithAir();
    const scenarioPackage = { ...shippedRegistry().require(spainId), scenario };
    const start = initialGameState(scenario);
    const toScreen = (point: { readonly x: number; readonly y: number }) => point;
    const bomber = unit("rep-breguet-bombers");
    const { container } = render(
      <AirLayer
        game={start}
        level="detail"
        scenarioPackage={scenarioPackage}
        toScreen={toScreen}
        unitSymbols={new Map()}
        view={{ ...staticMapView, selectedAircraftId: bomber }}
      />
    );
    const ring = container.querySelector(".air-range-ring");
    expect(ring).not.toBeNull();
    expect(Number(ring?.getAttribute("r"))).toBeGreaterThan(0);
    cleanup();
    const { container: none } = render(
      <AirLayer
        game={start}
        level="detail"
        scenarioPackage={scenarioPackage}
        toScreen={toScreen}
        unitSymbols={new Map()}
        view={staticMapView}
      />
    );
    expect(none).toBeEmptyDOMElement();
  });
});

describe("U14: opening an aircraft offers only air orders", () => {
  const scenario = spainWithAir();
  const bomber = unit("rep-breguet-bombers");

  it("leaves no ground units chosen, so its card offers no ground orders", () => {
    const withArmies = chooseAllUnits(
      scenario,
      openSubject(planning(initialGameState(scenario)), { kind: "place", territoryId: territory("madrid") }),
      true
    );
    expect(shapeOf(withArmies).selectedUnitIds.length).toBeGreaterThan(0);
    const picked = openSubject(withArmies, { kind: "unit", unitId: bomber });
    expect(shapeOf(picked).selectedAircraftId).toBe(bomber);
    expect(shapeOf(picked).selectedUnitIds).toEqual([]);
    const kinds = offersHere(scenario, picked).map((offer) => offer.kind);
    expect(kinds).toContain("raid");
    expect(kinds.every((kind) => kind === "move" || isMissionAction(kind) || kind === "disband")).toBe(true);
  });
});
