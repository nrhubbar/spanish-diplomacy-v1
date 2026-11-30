import { describe, expect, it } from "vitest";
import { initialGameState } from "../main/engine/resolution";
import type { SubTerritoryId, UnitId } from "../main/engine/types";
import { focusSubTerritory, planAirMission, toggleSackOrder } from "../main/state/gameSlice";
import type { PlanningSession } from "../main/state/planning";
import { submittedDraftOrders } from "../main/state/planning/submitted";
import { emptyDraft } from "../main/state/session";
import { faction, shippedRegistry, spainId, spainWithAir, territory, testGame, testStore } from "./support";

/** Spain as shipped, aircraft and generals included, with the Republic planning. */
function planning() {
  const game = { assignments: { [faction("republic")]: "local-human" as const, [faction("north")]: "computer" as const, [faction("south")]: "computer" as const }, history: [], ready: [], scenarioId: spainId, gameId: testGame, state: initialGameState(spainWithAir()) };
  return testStore({ game: { session: { draft: emptyDraft, factionId: faction("republic"), game, phase: "planning" } } }, shippedRegistry());
}

const planned = (store: ReturnType<typeof planning>) => submittedDraftOrders((store.getState().game.session as PlanningSession).draft).map((order) => order.kind).sort();

describe("looking at a district never drops planned orders", () => {
  it("keeps air missions and a general's sacking through focusing a district and back", () => {
    const store = planning();
    store.dispatch(toggleSackOrder("rep-general-miaja" as UnitId));
    store.dispatch(planAirMission({ mission: { kind: "patrol", territoryId: territory("madrid") }, unitId: "rep-ni52-fighters" as UnitId }));
    const before = planned(store);
    expect(before).toEqual(["air-mission", "sack"]);
    store.dispatch(focusSubTerritory("barcelona" as SubTerritoryId));
    store.dispatch(focusSubTerritory(undefined));
    expect(planned(store)).toEqual(before);
  });
});
