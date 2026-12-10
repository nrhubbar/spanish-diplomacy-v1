import { isMoveOrder, type MoveOrder, type Scenario, type TerritoryId } from "../engine/types";
import type { MapView } from "../map/view";
import {
  airOrdersOf,
  movesOf,
  placeOf,
  type PlanningSession,
  pretickedIds,
  selectedAircraftOf,
  selectedUnitIdsOf
} from "../state/planning";

/** What the planning map shows; the screen adds the tap handlers. */
export type PlanningMapView = Omit<MapView, "onSelectNothing" | "onSelectTerritory">;

/**
 * The planning map: the place open in the card, the units its next order applies to, the open
 * list's numbered pins (the same numbers as its rows), and the planned moves (a Withdraw drawn as
 * the move it makes) and air missions.
 */
export function planningMapView(
  scenario: Scenario,
  session: PlanningSession,
  pins: ReadonlyMap<TerritoryId, number> = new Map()
): PlanningMapView {
  const { draft } = session;
  const moves = movesOf(draft.plan);
  const aircraftId = selectedAircraftOf(draft);
  const territoryId = placeOf(session);
  return {
    changedTerritoryIds: [],
    destinationIds: [...pins.keys()],
    ...(pins.size === 0 ? {} : { destinationPins: pins }),
    orderedUnitIds: new Set(moves.map((order) => order.unitId)),
    outcomes: [],
    plannedAirMissions: airOrdersOf(draft.plan).filter((order) => order.kind === "air-mission"),
    plannedOrders: moves.map((order): MoveOrder => (isMoveOrder(order) ? order : { ...order, kind: "move" })),
    ...(aircraftId === undefined ? {} : { selectedAircraftId: aircraftId }),
    // The units already ordered into the open enemy or contested place glow with those ticked for its invasion.
    selectedUnitIds: new Set([
      ...selectedUnitIdsOf(session),
      ...(territoryId === undefined || draft.cursor.subject?.kind !== "place"
        ? []
        : pretickedIds(scenario, session, territoryId))
    ]),
    ...(territoryId === undefined ? {} : { selectedTerritoryId: territoryId })
  };
}
