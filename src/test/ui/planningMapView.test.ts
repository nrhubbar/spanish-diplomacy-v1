import { describe, expect, it } from "vitest";
import { planningMapView } from "../../main/screens/planningMapView";
import { initialGameState } from "../../main/engine/resolution";
import type { AirMissionOrder, SackOrder, SubTerritoryId, TerritoryId } from "../../main/engine/types";
import type { PlanningSession } from "../../main/state/planning";
import { faction, move, spainId, spainWithAir, territory, unit, testGame } from "../support/support";
import { draftOf, type DraftShape } from "../support/drafts";

const scenario = spainWithAir();
const start = initialGameState(scenario);
const republic = faction("republic");
const sub = (id: string): SubTerritoryId => id as SubTerritoryId;

function session(draft: DraftShape = {}): PlanningSession {
  return {
    draft: draftOf({ ...draft }),
    factionId: republic,
    game: { assignments: {}, history: [], ready: [], scenarioId: spainId, gameId: testGame, state: start },
    phase: "planning"
  };
}

describe("the planning map's view (O1, C1, U2, X3)", () => {
  it("shows a bare board before anything is open", () => {
    const view = planningMapView(scenario, session());
    expect(view.destinationIds).toEqual([]);
    expect(view).not.toHaveProperty("destinationPins");
    expect(view).not.toHaveProperty("selectedAircraftId");
    expect(view).not.toHaveProperty("selectedTerritoryId");
    expect(view).not.toHaveProperty("unitOrders");
    expect(view.selectedUnitIds.size).toBe(0);
    expect(view.plannedAirMissions).toEqual([]);
    expect(view.plannedOrders).toEqual([]);
  });

  it("carries the open place, its chosen units and the pins, and draws a Withdraw as its move and only air missions", () => {
    const raid: AirMissionOrder = {
      factionId: republic,
      kind: "air-mission",
      mission: { kind: "raid", subTerritoryId: sub("burgos") },
      unitId: unit("rep-breguet-bombers")
    };
    const sack: SackOrder = { factionId: republic, kind: "sack", unitId: unit("rep-general-miaja") };
    const withdraw = {
      factionId: republic,
      from: territory("andalucia"),
      kind: "withdraw" as const,
      to: territory("murcia"),
      unitId: unit("rep-vitoria-8")
    };
    const march = move("republic", "rep-wad-ras-1", "madrid", "castilla-la-mancha");
    const pins = new Map<TerritoryId, number>([[territory("castilla-la-mancha"), 1]]);
    const view = planningMapView(
      scenario,
      session({
        airOrders: [raid, sack],
        orders: [march, withdraw],
        selectedTerritoryId: territory("madrid"),
        selectedUnitIds: [unit("rep-covadonga-4")]
      }),
      pins
    );
    expect(view.destinationPins).toBe(pins);
    expect(view.destinationIds).toEqual(["castilla-la-mancha"]);
    expect(view.selectedTerritoryId).toBe("madrid");
    expect(view).not.toHaveProperty("selectedAircraftId");
    expect([...view.selectedUnitIds]).toEqual(["rep-covadonga-4"]);
    expect([...view.orderedUnitIds]).toEqual(["rep-wad-ras-1", "rep-vitoria-8"]);
    expect(view.plannedOrders).toEqual([march, { ...withdraw, kind: "move" }]);
    expect(view.plannedAirMissions).toEqual([raid]);
  });

  it("opens an aircraft where it stands, with no ground units chosen", () => {
    const bomber = unit("rep-breguet-bombers");
    const view = planningMapView(scenario, session({ selectedAircraftId: bomber }));
    expect(view.selectedAircraftId).toBe(bomber);
    expect(view.selectedTerritoryId).toBe(start.units[bomber]?.territoryId);
    expect(view.selectedUnitIds.size).toBe(0);
  });
});
