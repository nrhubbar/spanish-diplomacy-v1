// U-15 to U-21: the cursor's proposals, from a tap to Give the order.
import { describe, expect, it } from "vitest";
import type { TargetOffer } from "../../main/engine/actions";
import { initialGameState } from "../../main/engine/resolution";
import type { FactionId, GameState, MoveOrder, Order, SubTerritoryId, TerritoryId } from "../../main/engine/types";
import {
  backOut,
  chooseAllUnits,
  chooseMission,
  chooseRoute,
  chooseTarget,
  chosenRoute,
  digIn,
  forceRoute,
  giveOrder,
  offerFor,
  offersHere,
  openSubject,
  placeOf,
  placeUnitIds,
  planFromOrders,
  planOrders,
  type PlanningSession,
  proposalForces,
  proposalOrders,
  proposalTargets,
  propose,
  replenishHere,
  selectedUnitIdsOf,
  tapTerritory,
  targetTerritory,
  toggleForce,
  toggleUnit,
  withCursor
} from "../../main/state/planning";
import { emptyDraft } from "../../main/state/session";
import { spainMidGame } from "../actions/sweep";
import { faction, spainId, spainWithAir, territory, testGame, unit } from "../support";

const scenario = spainWithAir();
const start = initialGameState(scenario);
const republic = faction("republic");
const madrid = territory("madrid");
const castilla = territory("castilla-y-leon");
const cantabria = territory("cantabria");
const asturias = territory("asturias");
const madridGround = ["rep-wad-ras-1", "rep-covadonga-4", "rep-madrid-security", "rep-madrid-sierra-column", "rep-general-miaja"].map(unit);
const fighters = unit("rep-ni52-fighters");
const bombers = unit("rep-breguet-bombers");
const miaja = unit("rep-general-miaja");

function planning(state: GameState = start, orders: readonly Order[] = [], factionId: FactionId = republic): PlanningSession {
  return {
    draft: orders.length === 0 ? emptyDraft : { cursor: {}, plan: planFromOrders(orders) },
    factionId,
    game: { assignments: {}, gameId: testGame, history: [], ready: [], scenarioId: spainId, state },
    phase: "planning"
  };
}

const at = (session: PlanningSession, territoryId: TerritoryId): PlanningSession => openSubject(session, { kind: "place", territoryId });
const kinds = (session: PlanningSession): readonly string[] => planOrders(session.draft.plan).map((order) => order.kind);

describe("opening a card (U-10)", () => {
  it("opens a place, or an aircraft of the player's own, and closes on nothing; nothing planned changes", () => {
    const moved = planning(start, [{ factionId: republic, from: madrid, kind: "move", to: castilla, unitId: madridGround[0]! }]);
    const open = at(moved, madrid);
    expect(open.draft.cursor).toEqual({ subject: { kind: "place", territoryId: madrid } });
    expect(open.draft.plan).toBe(moved.draft.plan);
    expect(placeOf(open)).toBe(madrid);
    expect(openSubject(open, { kind: "unit", unitId: fighters }).draft.cursor.subject).toEqual({ kind: "unit", unitId: fighters });
    expect(placeOf(openSubject(open, { kind: "unit", unitId: fighters }))).toBe(madrid);
    // Another side's unit opens nothing.
    expect(openSubject(open, { kind: "unit", unitId: unit("nat-mola-burgos") })).toBe(open);
    expect(openSubject(open, undefined).draft.cursor).toEqual({});
    expect(placeOf(openSubject(open, undefined))).toBeUndefined();
  });

  it("applies a place's actions to its units without an order, all of them when each has one, or those chosen (U-20)", () => {
    const open = at(planning(), madrid);
    expect(placeUnitIds(open, scenario)).toEqual(madridGround);
    const one = at(planning(start, [{ factionId: republic, from: madrid, kind: "move", to: castilla, unitId: madridGround[0]! }]), madrid);
    expect(placeUnitIds(one, scenario)).toEqual(madridGround.slice(1));
    const all = at(planning(start, madridGround.map((unitId) => ({ factionId: republic, kind: "disband", unitId }) as const)), madrid);
    expect(placeUnitIds(all, scenario)).toEqual(madridGround);
    const chosen = toggleUnit(scenario, open, madridGround[1]!);
    expect(placeUnitIds(chosen, scenario)).toEqual([madridGround[0], ...madridGround.slice(2)]);
    expect(selectedUnitIdsOf(chosen, scenario)).toEqual(placeUnitIds(chosen, scenario));
    expect(placeUnitIds(toggleUnit(scenario, chosen, madridGround[1]!), scenario)).toEqual(madridGround);
    expect(placeUnitIds(chooseAllUnits(chosen), scenario)).toEqual(madridGround);
    // A unit elsewhere is no choice here, and a unit's card has no place units.
    expect(toggleUnit(scenario, open, unit("rep-santander-column"))).toBe(open);
    expect(placeUnitIds(openSubject(open, { kind: "unit", unitId: fighters }), scenario)).toEqual([]);
  });

  it("asks the engine what the open card offers", () => {
    expect(offersHere(scenario, planning())).toEqual([]);
    expect(offersHere(scenario, at(planning(), madrid)).map((offer) => offer.kind)).toContain("move");
    expect(offersHere(scenario, openSubject(planning(), { kind: "unit", unitId: fighters })).map((offer) => offer.kind)).toEqual(["fly", "disband"]);
  });
});

describe("Move or attack (pattern 2, U-15)", () => {
  it("starts a proposal, lists its targets, and commits nothing before Give the order", () => {
    const moving = propose(scenario, at(planning(), madrid), "move");
    expect(moving.draft.cursor.proposal).toEqual({ action: "move", subject: { kind: "place", territoryId: madrid }, unitIds: madridGround });
    expect(selectedUnitIdsOf(moving, scenario)).toEqual(madridGround);
    const targets = proposalTargets(scenario, moving);
    expect(targets.some((offer) => offer.target.kind === "territory" && offer.target.territoryId === castilla)).toBe(true);
    expect(proposalOrders(scenario, moving)).toEqual([]);
    const chosen = chooseTarget(scenario, moving, { kind: "territory", territoryId: castilla });
    expect(chosen.draft.cursor.proposal?.target).toEqual({ kind: "territory", territoryId: castilla });
    expect(chosen.draft.plan).toBe(moving.draft.plan);
    const orders = proposalOrders(scenario, chosen) as readonly MoveOrder[];
    expect(orders.map((order) => [order.unitId, order.to])).toEqual(madridGround.map((id) => [id, castilla]));
    const given = giveOrder(scenario, chosen);
    expect(planOrders(given.draft.plan)).toEqual(orders);
    expect(given.draft.cursor).toEqual({ subject: { kind: "place", territoryId: madrid } });
    expect(given.draft.feedback).toEqual({ code: "order-given", order: "move", territoryId: castilla, unitIds: madridGround });
  });

  it("says why an action or a target is refused, and ignores what the card does not offer", () => {
    const contested = at(planning(), asturias);
    expect(propose(scenario, contested, "move").draft.feedback).toEqual({ code: "refused", refusals: [{ code: "move-in-contested-ground" }] });
    expect(propose(scenario, contested, "fly")).toBe(contested);
    expect(propose(scenario, planning(), "move").draft.cursor).toEqual({});
    const moving = propose(scenario, at(planning(), madrid), "move");
    // Not a target at all: nothing happens.
    expect(chooseTarget(scenario, moving, { kind: "territory", territoryId: territory("galicia") })).toBe(moving);
    const refused: TargetOffer = { availability: { ok: false, refusal: { code: "port-full" } }, relation: "attack", routes: [], target: { kind: "territory", territoryId: castilla } };
    expect(offerFor([refused], { kind: "territory", territoryId: castilla })).toBe(refused);
    expect(chooseTarget(scenario, planning(), { kind: "territory", territoryId: castilla }).draft.cursor).toEqual({});
  });

  it("picks a numbered target from the map, and leaves the proposal alone on any other tap", () => {
    const moving = propose(scenario, at(planning(), madrid), "move");
    expect(tapTerritory(scenario, moving, castilla).draft.cursor.proposal?.target).toEqual({ kind: "territory", territoryId: castilla });
    expect(tapTerritory(scenario, moving, territory("galicia"))).toBe(moving);
    // With no list open, a tap opens the place's card.
    expect(tapTerritory(scenario, planning(), castilla).draft.cursor).toEqual({ subject: { kind: "place", territoryId: castilla } });
  });

  it("goes back one step at a time: forecast, list, card", () => {
    const moving = propose(scenario, at(planning(), madrid), "move");
    const chosen = chooseTarget(scenario, moving, { kind: "territory", territoryId: castilla });
    expect(backOut(chosen).draft.cursor.proposal).toEqual(moving.draft.cursor.proposal);
    expect(backOut(moving).draft.cursor).toEqual({ subject: { kind: "place", territoryId: madrid } });
    expect(backOut(planning())).toEqual(planning());
  });

  it("changes route only where there is a real choice (U-21), and gives the order along it", () => {
    const state = spainMidGame();
    const north = faction("north");
    const cavalry = unit("r_north_cavalry-regiment_1");
    const from = state.units[cavalry]!.territoryId;
    const open = withCursor(planning(state, [], north), { chosenUnitIds: [cavalry], subject: { kind: "place", territoryId: from } });
    const chosen = chooseTarget(scenario, propose(scenario, open, "move"), { kind: "territory", territoryId: madrid });
    const offer = offerFor(proposalTargets(scenario, chosen), { kind: "territory", territoryId: madrid });
    expect(offer?.routes.length).toBeGreaterThan(1);
    const [best, other] = offer!.routes;
    expect(chosenRoute(chosen.draft.cursor.proposal!, offer)).toBe(best);
    const rerouted = chooseRoute(chosen, 1);
    expect(chosenRoute(rerouted.draft.cursor.proposal!, offer)).toBe(other);
    expect((proposalOrders(scenario, rerouted)[0] as MoveOrder).legs).toEqual(other!.route.shape === "step" ? undefined : other!.route.legs);
    expect(chooseRoute(open, 1)).toBe(open);
    // A route index past the list falls back to the best.
    expect(chosenRoute({ ...chosen.draft.cursor.proposal!, routeIndex: 9 }, offer)).toBe(best);
    expect(chosenRoute(chosen.draft.cursor.proposal!, undefined)).toBeUndefined();
  });
});

describe("Withdraw (C1)", () => {
  it("falls back from contested ground to a place held whole", () => {
    const withdrawing = propose(scenario, at(planning(), asturias), "withdraw");
    const [first] = proposalTargets(scenario, withdrawing).filter((offer) => offer.availability.ok);
    expect(first).toBeDefined();
    const chosen = chooseTarget(scenario, withdrawing, first!.target);
    const given = giveOrder(scenario, chosen);
    expect(kinds(given)).toEqual(["withdraw"]);
    expect(given.draft.feedback).toMatchObject({ code: "order-given", order: "withdraw" });
  });
});

describe("Invade and Reinforce (U-5, U6)", () => {
  it("adds and removes forces, by row or by a tap on where they stand, and sends them all", () => {
    const invading = propose(scenario, at(planning(), castilla), "invade");
    expect(invading.draft.cursor.proposal).toEqual({ action: "invade", subject: { kind: "place", territoryId: castilla }, unitIds: [] });
    expect(proposalForces(scenario, invading).map((force) => force.from)).toEqual([cantabria, madrid, territory("catalunya"), territory("valencia"), territory("murcia")]);
    const one = toggleForce(scenario, invading, cantabria);
    expect(one.draft.cursor.proposal?.unitIds).toEqual([unit("rep-santander-column")]);
    const two = tapTerritory(scenario, one, madrid);
    expect(two.draft.cursor.proposal?.unitIds.length).toBe(6);
    expect(tapTerritory(scenario, two, territory("galicia"))).toBe(two);
    expect(toggleForce(scenario, two, madrid).draft.cursor.proposal?.unitIds).toEqual([unit("rep-santander-column")]);
    expect(toggleForce(scenario, two, territory("galicia"))).toBe(two);
    expect(toggleForce(scenario, planning(), madrid)).toEqual(planning());
    // Choose units of a force: one unit off, then the rest go by a route asked again.
    const fewer = toggleUnit(scenario, two, madridGround[0]!);
    expect(fewer.draft.cursor.proposal?.unitIds).not.toContain(madridGround[0]);
    expect(toggleUnit(scenario, two, unit("rep-asturian-militia"))).toBe(two);
    const given = giveOrder(scenario, fewer);
    expect(planOrders(given.draft.plan).every((order) => order.kind === "move" && order.to === castilla)).toBe(true);
    expect(planOrders(given.draft.plan)).toHaveLength(5);
    expect(given.draft.feedback).toMatchObject({ code: "order-given", order: "move", territoryId: castilla });
    expect(given.draft.cursor).toEqual({ subject: { kind: "place", territoryId: castilla } });
    // Nothing added: nothing to give.
    expect(giveOrder(scenario, invading)).toBe(invading);
  });

  it("asks a part of a force for its own route, and keeps the force's own for the whole", () => {
    const invading = propose(scenario, at(planning(), castilla), "invade");
    const force = proposalForces(scenario, invading).find((each) => each.from === madrid)!;
    expect(forceRoute(scenario, invading, force, madrid, force.unitIds, castilla)).toBe(force.routes[0]);
    expect(forceRoute(scenario, invading, force, madrid, force.unitIds.slice(0, 1), castilla)?.route.to).toBe(castilla);
    expect(proposalForces(scenario, propose(scenario, at(planning(), madrid), "move"))).toEqual([]);
  });
});

describe("one-tap orders and loss orders (U-15)", () => {
  it("digs in at once, clearing the units' orders and recording none (U-16)", () => {
    const ordered = at(planning(start, [{ factionId: republic, from: madrid, kind: "move", to: castilla, unitId: madridGround[0]! }]), madrid);
    const dug = digIn(scenario, ordered, madridGround);
    expect(planOrders(dug.draft.plan)).toEqual([]);
    expect(dug.draft.feedback).toEqual({ code: "stay-planned", order: "entrench", units: 5 });
    // From the card, Dig in takes the place's units without an order: the one moving keeps its move.
    const tapped = propose(scenario, ordered, "dig-in");
    expect(tapped.draft.feedback).toEqual({ code: "stay-planned", order: "entrench", units: 4 });
    expect(kinds(tapped)).toEqual(["move"]);
    expect(digIn(scenario, at(planning(), asturias), [unit("rep-asturian-militia")]).draft.feedback).toEqual({ code: "refused", refusals: [{ code: "move-in-contested-ground" }] });
    expect(digIn(scenario, planning(), madridGround)).toEqual(planning());
  });

  it("replenishes at once the units the money pays for, and says why not", () => {
    expect(replenishHere(scenario, at(planning(), madrid)).draft.feedback).toMatchObject({ code: "refused" });
    expect(replenishHere(scenario, planning())).toEqual(planning());
    const weak: GameState = { ...start, units: { ...start.units, [madridGround[0]!]: { ...start.units[madridGround[0]!]!, strength: 100 } } };
    const done = propose(scenario, at(planning(weak), madrid), "replenish");
    expect(kinds(done)).toEqual(["replenish"]);
    expect(done.draft.feedback).toEqual({ code: "replenish-planned", units: 1 });
  });

  it("disbands through a forecast, and sacks a general from his own card", () => {
    const disbanding = propose(scenario, at(planning(), madrid), "disband");
    expect(disbanding.draft.cursor.proposal?.action).toBe("disband");
    expect(planOrders(disbanding.draft.plan)).toEqual([]);
    const disbanded = giveOrder(scenario, disbanding);
    expect(kinds(disbanded).every((kind) => kind === "disband")).toBe(true);
    expect(disbanded.draft.feedback?.code).toBe("disband-planned");
    expect(disbanded.draft.cursor).toEqual({ subject: { kind: "place", territoryId: madrid } });
    const sacking = propose(scenario, openSubject(planning(), { kind: "unit", unitId: miaja }), "sack");
    const sacked = giveOrder(scenario, sacking);
    expect(planOrders(sacked.draft.plan)).toEqual([{ factionId: republic, kind: "sack", unitId: miaja }]);
    expect(sacked.draft.cursor).toEqual({ subject: { kind: "unit", unitId: miaja } });
  });

  it("opens the Recruit and Build lists as proposals", () => {
    expect(propose(scenario, at(planning(), madrid), "recruit").draft.cursor.proposal?.action).toBe("recruit");
    expect(propose(scenario, at(planning(), madrid), "build").draft.cursor.proposal?.action).toBe("build");
    expect(proposalOrders(scenario, propose(scenario, at(planning(), madrid), "recruit"))).toEqual([]);
  });
});

describe("Fly (U2-U4)", () => {
  it("chooses a mission, then a target, then gives the order", () => {
    const flying = propose(scenario, openSubject(planning(), { kind: "unit", unitId: fighters }), "fly");
    expect(proposalTargets(scenario, flying)).toEqual([]);
    const patrol = chooseMission(flying, "patrol");
    expect(proposalTargets(scenario, patrol).length).toBeGreaterThan(0);
    const chosen = chooseTarget(scenario, patrol, { kind: "territory", territoryId: madrid });
    const given = giveOrder(scenario, chosen);
    expect(planOrders(given.draft.plan)).toEqual([{ factionId: republic, kind: "air-mission", mission: { kind: "patrol", territoryId: madrid }, unitId: fighters }]);
    expect(given.draft.feedback).toMatchObject({ code: "order-given", order: "air-mission", territoryId: madrid });
    expect(backOut(patrol).draft.cursor.proposal?.mission).toBeUndefined();
    expect(chooseMission(at(planning(), madrid), "patrol")).toEqual(at(planning(), madrid));
  });

  it("asks a raid for its district when its territory has more than one (U-14)", () => {
    const raiding = chooseMission(propose(scenario, openSubject(planning(), { kind: "unit", unitId: bombers }), "fly"), "raid");
    const byTerritory = tapTerritory(scenario, raiding, castilla);
    expect(byTerritory.draft.cursor.proposal?.target).toEqual({ kind: "territory", territoryId: castilla });
    expect(proposalOrders(scenario, byTerritory)).toEqual([]);
    expect(giveOrder(scenario, byTerritory)).toBe(byTerritory);
    const burgos = "burgos" as SubTerritoryId;
    const chosen = chooseTarget(scenario, byTerritory, { kind: "district", subTerritoryId: burgos });
    expect(targetTerritory(scenario, chosen.draft.cursor.proposal!.target!)).toBe(castilla);
    expect(planOrders(giveOrder(scenario, chosen).draft.plan)).toEqual([{ factionId: republic, kind: "air-mission", mission: { kind: "raid", subTerritoryId: burgos }, unitId: bombers }]);
    // A tap on the territory again keeps the district chosen.
    expect(tapTerritory(scenario, chosen, castilla)).toBe(chosen);
    // A territory no raid reaches is no target.
    expect(chooseTarget(scenario, raiding, { kind: "territory", territoryId: territory("nowhere") })).toBe(raiding);
    expect(chooseTarget(scenario, chooseMission(raiding, "patrol"), { kind: "territory", territoryId: territory("nowhere") }).draft.cursor.proposal?.target).toBeUndefined();
  });

  it("gives nothing the engine refuses, and says why", () => {
    const flying = chooseMission(propose(scenario, openSubject(planning(), { kind: "unit", unitId: fighters }), "fly"), "patrol");
    const far = withCursor(flying, { ...flying.draft.cursor, proposal: { ...flying.draft.cursor.proposal!, target: { kind: "territory", territoryId: territory("nowhere") } } });
    const refused = giveOrder(scenario, far);
    expect(refused.draft.plan).toBe(far.draft.plan);
    expect(refused.draft.feedback?.code).toBe("refused");
    expect(targetTerritory(scenario, { kind: "district", subTerritoryId: "nowhere" as SubTerritoryId })).toBeUndefined();
  });
});

describe("the open subject's place", () => {
  it("follows an aircraft to where it stands, and has none for a unit no longer there", () => {
    const gone: GameState = { ...start, units: Object.fromEntries(Object.entries(start.units).filter(([id]) => id !== fighters)) };
    const session = withCursor(planning(gone), { subject: { kind: "unit", unitId: fighters } });
    expect(placeOf(session)).toBeUndefined();
    expect(proposalOrders(scenario, session)).toEqual([]);
    expect(proposalTargets(scenario, session)).toEqual([]);
  });
});
