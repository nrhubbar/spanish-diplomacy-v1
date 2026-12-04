// Playtest note 2: an enemy or contested place's Invade section shows every unit already ordered
// into it ticked, so the combined forecast and the ticks agree; unticking one takes it out of that move.
import { describe, expect, it } from "vitest";
import { initialGameState } from "../../main/engine/resolution";
import type { MoveOrder, Order, TerritoryId, UnitId } from "../../main/engine/types";
import { planningMapView } from "../../main/screens/planningMapView";
import { invadeViewOf } from "../../main/screens/cards/proposalViews";
import {
  chooseAllUnits,
  giveOrder,
  invadeTicked,
  openSubject,
  planFromOrders,
  planOrders,
  type PlanningSession,
  placeForces,
  pretickedIds,
  toggleForce,
  toggleUnit
} from "../../main/state/planning";
import { emptyDraft } from "../../main/state/session";
import { faction, spainId, spainWithAir, territory, testGame, unit } from "../support";

const scenario = spainWithAir();
const start = initialGameState(scenario);
const republic = faction("republic");
const madrid = territory("madrid");
const castilla = territory("castilla-y-leon");
const cantabria = territory("cantabria");
const [wadRas, covadonga, security] = ["rep-wad-ras-1", "rep-covadonga-4", "rep-madrid-security"].map(unit) as [UnitId, UnitId, UnitId];
const santander = unit("rep-santander-column");

const moveTo = (unitId: UnitId, from: TerritoryId, to: TerritoryId): MoveOrder => ({ factionId: republic, from, kind: "move", to, unitId });

function planning(orders: readonly Order[]): PlanningSession {
  return {
    draft: orders.length === 0 ? emptyDraft : { cursor: {}, plan: planFromOrders(orders) },
    factionId: republic,
    game: { assignments: {}, gameId: testGame, history: [], ready: [], scenarioId: spainId, state: start },
    phase: "planning"
  };
}

const open = (session: PlanningSession, territoryId: TerritoryId): PlanningSession => openSubject(session, { kind: "place", territoryId });
const movesTo = (session: PlanningSession, to: TerritoryId): readonly UnitId[] => planOrders(session.draft.plan).flatMap((order) => (order.kind === "move" && order.to === to ? [order.unitId] : []));

describe("units already ordered into an enemy place show ticked in its Invade section", () => {
  const ordered = [moveTo(wadRas, madrid, castilla), moveTo(covadonga, madrid, castilla)];

  it("ticks the units with a move into the place, and not one ordered elsewhere, nor a place the side holds", () => {
    const session = open(planning([...ordered, moveTo(security, madrid, territory("castilla-la-mancha"))]), castilla);
    expect(pretickedIds(scenario, session, castilla)).toEqual([wadRas, covadonga]);
    expect([...invadeTicked(scenario, session, castilla)]).toEqual([wadRas, covadonga]);
    expect(invadeTicked(scenario, session, castilla).has(security)).toBe(false);
    // A place the side holds is Reinforce's, not Invade's.
    expect(pretickedIds(scenario, session, madrid)).toEqual([]);
    // Nothing is ordered there: nothing is ticked.
    expect(invadeTicked(scenario, open(planning([]), castilla), castilla).size).toBe(0);
  });

  it("counts them in the forecast at the top, and glows them on the map", () => {
    const session = open(planning(ordered), castilla);
    const without = invadeViewOf(scenario, open(planning([]), castilla), castilla);
    expect(invadeViewOf(scenario, session, castilla).lines).not.toEqual(without.lines);
    expect(planningMapView(scenario, session).selectedUnitIds).toEqual(new Set([wadRas, covadonga]));
    // Opening a place the side holds glows nothing it was not ticked for.
    expect(planningMapView(scenario, open(planning(ordered), madrid)).selectedUnitIds.size).toBe(0);
  });

  it("keeps them ticked beside a unit ticked since, and Give the order sends only the new one", () => {
    const session = open(planning(ordered), castilla);
    const added = toggleUnit(scenario, session, santander);
    expect(added.draft.cursor.proposal?.unitIds).toEqual([santander]);
    expect([...invadeTicked(scenario, added, castilla)]).toEqual([wadRas, covadonga, santander]);
    const given = giveOrder(scenario, added);
    expect(movesTo(given, castilla)).toEqual([wadRas, covadonga, santander]);
    expect(planOrders(given.draft.plan).slice(0, 2)).toEqual(ordered);
  });

  it("takes a unit out of its move when it is unticked; the move's other units stay", () => {
    const session = open(planning(ordered), castilla);
    const fewer = toggleUnit(scenario, session, wadRas);
    expect(movesTo(fewer, castilla)).toEqual([covadonga]);
    expect([...invadeTicked(scenario, fewer, castilla)]).toEqual([covadonga]);
    // It is a plain unticked unit now: ticking it again adds it for the next Give the order.
    const again = toggleUnit(scenario, fewer, wadRas);
    expect(again.draft.cursor.proposal?.unitIds).toEqual([wadRas]);
    expect(movesTo(again, castilla)).toEqual([covadonga]);
  });

  it("removes a whole force's ordered units with Remove, and adds the force again with Add", () => {
    const session = open(planning(ordered), castilla);
    const force = placeForces(scenario, session, castilla).find((each) => each.from === madrid)!;
    const cleared = toggleForce(scenario, session, madrid);
    expect(movesTo(cleared, castilla)).toEqual([]);
    expect(invadeTicked(scenario, cleared, castilla).size).toBe(0);
    const added = toggleForce(scenario, cleared, madrid);
    expect(added.draft.cursor.proposal?.unitIds).toEqual(force.unitIds);
    // A force with a unit ordered and another ticked since goes off whole.
    const mixed = toggleUnit(scenario, session, security);
    const off = toggleForce(scenario, mixed, madrid);
    expect(movesTo(off, castilla)).toEqual([]);
    expect(off.draft.cursor.proposal).toBeUndefined();
  });

  it("leaves Tick all and a unit ordered into the place alone when the place is the player's own", () => {
    const own = chooseAllUnits(scenario, open(planning([moveTo(santander, cantabria, madrid)]), madrid), true);
    expect(invadeTicked(scenario, own, madrid).size).toBe(0);
  });
});
