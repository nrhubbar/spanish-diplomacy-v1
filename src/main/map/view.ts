import type { GuideView } from "./GuideRing";
import type { AirMissionOrder, MoveOrder, SubTerritoryId, TerritoryId, TurnOutcome, UnitId } from "../engine/types";

/** How a press was made: a mouse (or pen) or a finger (U5, U7). */
export type PointerInput = "mouse" | "touch";

/** What a screen asks the map to show and how map input flows back to it. */
export interface MapView {
  readonly changedTerritoryIds: readonly TerritoryId[];
  readonly destinationIds: readonly TerritoryId[];
  /** U-5, pattern 2: the open list's numbered pins, each the same number as its row in the card. */
  readonly destinationPins?: ReadonlyMap<TerritoryId, number>;
  /**
   * F1: the place the turn report is focused on. The map highlights it like a selection and
   * shows its armies one by one (Z2).
   */
  readonly focusedTerritoryId?: TerritoryId;
  /** The first prompt: a ring round a place and one line (a guide step, worded by the screen). */
  readonly guide?: GuideView;
  /** X3: the sub-territory the pane is focused on, outlined on the map. */
  readonly focusedSubTerritoryId?: SubTerritoryId;
  /** A click or Enter on the map that hit no territory or counter. */
  readonly onSelectNothing?: () => void;
  /** `input` says how the click was made, when the map knows (U7: a tap on a phone). */
  readonly onSelectTerritory?: (territoryId: TerritoryId, input?: PointerInput) => void;
  /**
   * Revision 2: a tap on one of the viewer's units in an opened stack ticks or unticks it for the
   * next order, as its row in the card does. Without it the stack's units are pictures only.
   */
  readonly onToggleUnit?: (unitId: UnitId) => void;
  readonly orderedUnitIds: ReadonlySet<UnitId>;
  readonly outcomes: readonly TurnOutcome[];
  /** U2: the planning player's air missions, drawn from base to target (m3r1-air-generals). */
  readonly plannedAirMissions?: readonly AirMissionOrder[];
  readonly plannedOrders: readonly MoveOrder[];
  /** U2: the aircraft whose range ring the air layer draws. */
  readonly selectedAircraftId?: UnitId;
  readonly selectedTerritoryId?: TerritoryId;
  /** The units the next order applies to: they glow in their opened stack. */
  readonly selectedUnitIds: ReadonlySet<UnitId>;
}

export const staticMapView: MapView = {
  changedTerritoryIds: [],
  destinationIds: [],
  orderedUnitIds: new Set(),
  outcomes: [],
  plannedOrders: [],
  selectedUnitIds: new Set()
};

/** The territory the map outlines as chosen and opens into single armies: the selection or the focus. */
export function highlightedTerritoryId(view: MapView): TerritoryId | undefined {
  return view.selectedTerritoryId ?? view.focusedTerritoryId;
}
