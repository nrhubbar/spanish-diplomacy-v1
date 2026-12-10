import { describe, expect, it } from "vitest";
import { planningMapView } from "../../main/screens/planningMapView";
import { initialGameState } from "../../main/engine/resolution";
import type { AirMissionOrder, GameState, UnitId } from "../../main/engine/types";
import type { MapPackage } from "../../main/scenarios/loader";
import { createGameReducer } from "../../main/state/gameSlice";
import { chooseProposalTarget, giveProposal, proposeAction, removeFromPlan } from "../../main/state/gameActions";
import { cancelIdleSupport, type PlanningSession, planFromOrders, unitKey } from "../../main/state/planning";
import type { Draft } from "../../main/state/session";
import { faction, move, spainWithAir, territory, unit, testGame, told } from "../support/support";
import { draftOf, type DraftShape, shapeOf, toDraft } from "../support/drafts";

/** One planned attack, one planned move. */

const scenario = spainWithAir();
const start = initialGameState(scenario);
const republic = faction("republic");
const castile = territory("castilla-y-leon");
const extremadura = territory("extremadura");
const wadRas = unit("rep-wad-ras-1");
const security = unit("rep-madrid-security");
const fighters = unit("rep-ni52-fighters");
const bombers = unit("rep-breguet-xix");

const support = (unitId: UnitId, territoryId = castile): AirMissionOrder => ({
  factionId: republic,
  kind: "air-mission",
  mission: { kind: "support", territoryId },
  unitId
});
const marches = (...unitIds: readonly string[]) =>
  unitIds.map((id) => move("republic", id, "madrid", "castilla-y-leon"));

function session(draft: DraftShape | Draft = {}, state: GameState = start): PlanningSession {
  return {
    draft: toDraft(draft.plan === undefined ? { selectedUnitIds: [], ...draft } : draft),
    factionId: republic,
    game: { assignments: {}, history: [], ready: [], scenarioId: scenario.id, gameId: testGame, state },
    phase: "planning"
  };
}

const reduce = createGameReducer({
  registry: { list: () => [], require: () => ({ map: {} as MapPackage, scenario, version: "test" }) }
});
/** The draft after these actions, each reduced in turn as the store does. */
const after = (before: PlanningSession, ...actions: readonly Parameters<typeof reduce>[1][]) => {
  let state: ReturnType<typeof reduce> = { session: before };
  for (const action of actions) state = reduce(state, action);
  const next = state.session;
  if (next.phase !== "planning") throw new Error("still planning");
  return shapeOf(next);
};

describe("N3: Air Support goes with the attack it was planned for", () => {
  const attack = { airOrders: [support(fighters)], orders: marches("rep-wad-ras-1", "rep-madrid-security") };
  const note = "Air Support over Castilla y León is cancelled too. None of your units go there now.";

  it("stays while a unit still goes, and is cancelled with the last one, saying so", () => {
    const one = after(session(attack), removeFromPlan([unitKey(wadRas)]));
    expect(one.airOrders).toEqual(attack.airOrders);
    expect(one.feedback).toBeUndefined();
    const none = after(session(one), removeFromPlan([unitKey(security)]));
    expect(none.airOrders).toEqual([]);
    expect(told(scenario, none.feedback)).toBe(note);
    expect(planningMapView(scenario, session(none)).plannedAirMissions).toEqual([]);
  });

  it("is cancelled by every other way the attack ends: Disband, and a Move elsewhere", () => {
    const one = {
      ...attack,
      orders: marches("rep-wad-ras-1"),
      selectedTerritoryId: territory("madrid"),
      selectedUnitIds: [wadRas]
    };
    expect(after(session(one), proposeAction("disband"), giveProposal())).toMatchObject({
      airOrders: [],
      feedback: { before: { code: "disband-planned" }, code: "support-cancelled", territoryIds: [castile] }
    });
    const elsewhere = after(
      session(one),
      proposeAction("move"),
      chooseProposalTarget({ kind: "territory", territoryId: territory("castilla-la-mancha") }),
      giveProposal()
    );
    expect(elsewhere.orders.map((order) => [order.unitId, order.to])).toEqual([[wadRas, "castilla-la-mancha"]]);
    expect(elsewhere.airOrders).toEqual([]);
    expect(told(scenario, elsewhere.feedback)).toContain(note);
  });

  it("keeps a flight the same change gives, even with no units left to go", () => {
    const given = session({ airOrders: [support(fighters)], orders: [] });
    expect(cancelIdleSupport(scenario, session({ orders: marches("rep-wad-ras-1") }), given)).toBe(given);
  });

  it("stays planned on its own, or over ground where the player's units stand", () => {
    const alone = session({
      airOrders: [support(fighters)],
      orders: [move("republic", "rep-wad-ras-1", "madrid", "castilla-la-mancha")]
    });
    expect(after(alone, removeFromPlan([unitKey(wadRas)])).airOrders).toEqual([support(fighters)]);
    expect(
      Object.values(start.units).some((each) => each.factionId === republic && each.territoryId === extremadura)
    ).toBe(true);
    const standing = {
      airOrders: [support(fighters, extremadura)],
      orders: [move("republic", "rep-wad-ras-1", "madrid", "extremadura")]
    };
    expect(after(session(standing), removeFromPlan([unitKey(wadRas)])).airOrders).toEqual(standing.airOrders);
  });

  it("leaves other missions and other places alone, and reads no support where none is planned", () => {
    const both: Draft = draftOf({
      ...shapeOf(session()),
      airOrders: [
        support(fighters),
        { ...support(bombers), mission: { kind: "patrol", territoryId: castile } },
        { factionId: republic, kind: "sack", unitId: unit("nobody") }
      ],
      orders: marches("rep-wad-ras-1")
    });
    expect(after(session(both), removeFromPlan([unitKey(wadRas)])).airOrders.map((order) => order.unitId)).toEqual([
      bombers,
      "nobody"
    ]);
    const bare = session({ orders: [] });
    expect(cancelIdleSupport(scenario, session({ orders: marches("rep-wad-ras-1") }), bare)).toBe(bare);
    expect(after(session({ airOrders: [support(fighters)] }), removeFromPlan([unitKey(fighters)])).airOrders).toEqual(
      []
    );
  });

  it("draws only the missions that will be submitted: a unit's last order replaces its mission", () => {
    const moved = session({
      cursor: {},
      plan: planFromOrders([support(fighters), move("republic", fighters, "madrid", "valencia")])
    });
    expect(planningMapView(scenario, moved).plannedAirMissions).toEqual([]);
  });
});
