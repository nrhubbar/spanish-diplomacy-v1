// The cursor's proposals, from a tap to Give the order.
import { describe, expect, it } from "vitest";
import { moveOrdersAlong, type TargetOffer } from "../../main/engine/actions";
import { initialGameState } from "../../main/engine/resolution";
import type {
  FactionId,
  GameState,
  MoveOrder,
  Order,
  SubTerritoryId,
  TerritoryId,
  UnitId
} from "../../main/engine/types";
import {
  backOut,
  chooseAllUnits,
  chooseRoute,
  chooseTarget,
  chosenRoute,
  digIn,
  forceRoute,
  giveOrder,
  offerFor,
  joinOffers,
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
  placeForces,
  replenishHere,
  selectedAircraftOf,
  selectedUnitIdsOf,
  tapTerritory,
  targetTerritory,
  toggleForce,
  toggleUnit,
  removeEntries,
  unitKey,
  withCursor
} from "../../main/state/planning";
import { canUndoDrop, undoDrop } from "../../main/state/planning/dropUndo";
import { emptyDraft } from "../../main/state/session";
import { spainMidGame } from "../actions/sweep";
import { faction, spainId, spainWithAir, territory, testGame, unit } from "../support/support";

const scenario = spainWithAir();
const start = initialGameState(scenario);
const republic = faction("republic");
const madrid = territory("madrid");
const castilla = territory("castilla-y-leon");
const cantabria = territory("cantabria");
const asturias = territory("asturias");
const madridGround = [
  "rep-wad-ras-1",
  "rep-covadonga-4",
  "rep-madrid-security",
  "rep-madrid-sierra-column",
  "rep-general-miaja"
].map(unit);
const fighters = unit("rep-ni52-fighters");
const bombers = unit("rep-breguet-bombers");
const miaja = unit("rep-general-miaja");

function planning(
  state: GameState = start,
  orders: readonly Order[] = [],
  factionId: FactionId = republic
): PlanningSession {
  return {
    draft: orders.length === 0 ? emptyDraft : { cursor: {}, plan: planFromOrders(orders) },
    factionId,
    game: { assignments: {}, gameId: testGame, history: [], ready: [], scenarioId: spainId, state },
    phase: "planning"
  };
}

/** A place opened with Tick all pressed (opening a place ticks nothing). */
const at = (session: PlanningSession, territoryId: TerritoryId): PlanningSession =>
  chooseAllUnits(scenario, openSubject(session, { kind: "place", territoryId }), true);
const kinds = (session: PlanningSession): readonly string[] =>
  planOrders(session.draft.plan).map((order) => order.kind);

describe("opening a card (U-10)", () => {
  it("opens a place, or an aircraft of the player's own, and closes on nothing; nothing planned changes", () => {
    const moved = planning(start, [
      { factionId: republic, from: madrid, kind: "move", to: castilla, unitId: madridGround[0]! }
    ]);
    const open = openSubject(moved, { kind: "place", territoryId: madrid });
    expect(open.draft.cursor).toEqual({ subject: { kind: "place", territoryId: madrid } });
    expect(open.draft.plan).toBe(moved.draft.plan);
    expect(placeOf(open)).toBe(madrid);
    expect(openSubject(open, { kind: "unit", unitId: fighters }).draft.cursor.subject).toEqual({
      kind: "unit",
      unitId: fighters
    });
    expect(placeOf(openSubject(open, { kind: "unit", unitId: fighters }))).toBe(madrid);
    // Another side's unit opens too, to read its details; a unit not there opens nothing.
    const theirs = Object.values(start.units).find((each) => each.factionId !== republic)!.id;
    expect(openSubject(open, { kind: "unit", unitId: theirs }).draft.cursor.subject).toEqual({
      kind: "unit",
      unitId: theirs
    });
    expect(openSubject(open, { kind: "unit", unitId: unit("nobody") })).toBe(open);
    expect(openSubject(open, undefined).draft.cursor).toEqual({});
    expect(placeOf(openSubject(open, undefined))).toBeUndefined();
  });

  it("ticks nothing on opening, every ground unit with Tick all, none with it off, or those chosen (U-20, Revision 3)", () => {
    expect(placeUnitIds(openSubject(planning(), { kind: "place", territoryId: madrid }))).toEqual([]);
    const open = at(planning(), madrid);
    expect(placeUnitIds(open)).toEqual(madridGround);
    // Tick all is No order yet's: a unit with an order stays unticked.
    const one = at(
      planning(start, [{ factionId: republic, from: madrid, kind: "move", to: castilla, unitId: madridGround[0]! }]),
      madrid
    );
    expect(placeUnitIds(one)).toEqual(madridGround.slice(1));
    expect(placeUnitIds(chooseAllUnits(scenario, open, false))).toEqual([]);
    expect(chooseAllUnits(scenario, propose(scenario, open, "move"), true).draft.cursor.proposal).toBeUndefined();
    const chosen = toggleUnit(scenario, open, madridGround[1]!);
    expect(placeUnitIds(chosen)).toEqual([madridGround[0], ...madridGround.slice(2)]);
    expect(selectedUnitIdsOf(chosen)).toEqual(placeUnitIds(chosen));
    expect(placeUnitIds(toggleUnit(scenario, chosen, madridGround[1]!))).toEqual(madridGround);
    expect(placeUnitIds(chooseAllUnits(scenario, chosen, true))).toEqual(madridGround);
    // Aircraft are units too: one ticked joins the next order, and brings Fly; Fly's aircraft is the map's.
    const flying = toggleUnit(scenario, open, fighters);
    expect(placeUnitIds(flying)).toEqual(expect.arrayContaining([...madridGround, fighters]));
    expect(placeUnitIds(flying)).toHaveLength(madridGround.length + 1);
    expect(offersHere(scenario, flying).map((offer) => offer.kind)).toContain("patrol");
    expect(selectedAircraftOf(propose(scenario, flying, "patrol").draft)).toBe(fighters);
    expect(selectedAircraftOf(propose(scenario, flying, "move").draft)).toBeUndefined();
    // Every ticked aircraft that flies the mission flies it.
    const both = withCursor(planning(), {
      chosenUnitIds: [fighters, bombers],
      subject: { kind: "place", territoryId: madrid }
    });
    const flight = propose(scenario, both, "support");
    expect(flight.draft.cursor.proposal?.unitIds).toEqual([fighters, bombers]);
    expect(selectedUnitIdsOf(flight)).toEqual(flight.draft.cursor.proposal?.unitIds);
    // A tick while a target list is open closes it: its units have changed.
    expect(
      toggleUnit(scenario, propose(scenario, open, "move"), madridGround[0]!).draft.cursor.proposal
    ).toBeUndefined();
    // A unit elsewhere is no choice here, and a unit's card has no place units.
    expect(toggleUnit(scenario, open, unit("rep-santander-column"))).toBe(open);
    expect(placeUnitIds(openSubject(open, { kind: "unit", unitId: fighters }))).toEqual([]);
  });

  it("disbands a ticked aircraft from its place's card, alone or with the ground units ticked", () => {
    const disbandOf = (session: PlanningSession) =>
      offersHere(scenario, session).find((offer) => offer.kind === "disband");
    const alone = withCursor(planning(), {
      chosenUnitIds: [fighters],
      subject: { kind: "place", territoryId: madrid }
    });
    expect(disbandOf(alone)).toMatchObject({ availability: { ok: true }, unitIds: [fighters] });
    const mixed = toggleUnit(scenario, at(planning(), madrid), fighters);
    const ground = disbandOf(at(planning(), madrid))!.unitIds;
    expect(disbandOf(mixed)?.unitIds).toEqual([...ground, fighters]);
    const proposal = propose(scenario, mixed, "disband").draft.cursor.proposal;
    expect(proposal).toMatchObject({ action: "disband", unitIds: [...ground, fighters] });
    expect(kinds(giveOrder(scenario, propose(scenario, alone, "disband")))).toEqual(["disband"]);
    // Two offers of a kind as one: every unit either is available for, else the first reason.
    const ok = (unitId: UnitId) => ({ availability: { ok: true }, kind: "disband", unitIds: [unitId] }) as const;
    const no = (unitId: UnitId, code: "unit-cannot-move" | "full-strength") =>
      ({ availability: { ok: false, refusal: { code } }, kind: "disband", unitIds: [unitId] }) as const;
    expect(joinOffers(ok(fighters), ok(bombers)).unitIds).toEqual([fighters, bombers]);
    expect(joinOffers(ok(fighters), no(bombers, "full-strength"))).toEqual(ok(fighters));
    expect(joinOffers(no(fighters, "unit-cannot-move"), ok(bombers))).toEqual(ok(bombers));
    expect(joinOffers(no(fighters, "unit-cannot-move"), no(bombers, "full-strength"))).toEqual(
      no(fighters, "unit-cannot-move")
    );
  });

  it("asks the engine what the open card offers", () => {
    expect(offersHere(scenario, planning())).toEqual([]);
    expect(offersHere(scenario, at(planning(), madrid)).map((offer) => offer.kind)).toContain("move");
    expect(
      offersHere(scenario, openSubject(planning(), { kind: "unit", unitId: fighters })).map((offer) => offer.kind)
    ).toEqual(["move", "support", "patrol", "disband"]);
  });
});

describe("Move or attack (pattern 2, U-15)", () => {
  it("starts a proposal, lists its targets, and gives the order on a tap on one (Revision 3)", () => {
    const moving = propose(scenario, at(planning(), madrid), "move");
    expect(moving.draft.cursor.proposal).toEqual({
      action: "move",
      subject: { kind: "place", territoryId: madrid },
      unitIds: madridGround
    });
    expect(selectedUnitIdsOf(moving)).toEqual(madridGround);
    const targets = proposalTargets(scenario, moving);
    expect(targets.some((offer) => offer.target.kind === "territory" && offer.target.territoryId === castilla)).toBe(
      true
    );
    expect(proposalOrders(scenario, moving)).toEqual([]);
    const given = chooseTarget(scenario, moving, { kind: "territory", territoryId: castilla });
    const orders = planOrders(given.draft.plan) as readonly MoveOrder[];
    expect(orders.map((order) => [order.unitId, order.to])).toEqual(madridGround.map((id) => [id, castilla]));
    // The card returns to the place with every unit unticked, and says what was ordered (with Undo).
    expect(given.draft.cursor).toEqual({ subject: { kind: "place", territoryId: madrid } });
    expect(given.draft.feedback).toEqual({
      code: "order-given",
      order: "move",
      territoryId: castilla,
      undo: { before: [], given: given.draft.plan.entries },
      unitIds: madridGround
    });
  });

  it("says why an action or a target is refused, and ignores what the card does not offer", () => {
    const contested = at(planning(), asturias);
    expect(propose(scenario, contested, "move").draft.feedback).toEqual({
      code: "refused",
      refusals: [{ code: "move-in-contested-ground" }]
    });
    expect(propose(scenario, contested, "patrol")).toBe(contested);
    expect(propose(scenario, planning(), "move").draft.cursor).toEqual({});
    const moving = propose(scenario, at(planning(), madrid), "move");
    // Not a target at all: nothing happens.
    expect(chooseTarget(scenario, moving, { kind: "territory", territoryId: territory("galicia") })).toBe(moving);
    const refused: TargetOffer = {
      availability: { ok: false, refusal: { code: "port-full" } },
      relation: "attack",
      routes: [],
      target: { kind: "territory", territoryId: castilla }
    };
    expect(offerFor([refused], { kind: "territory", territoryId: castilla })).toBe(refused);
    expect(chooseTarget(scenario, planning(), { kind: "territory", territoryId: castilla }).draft.cursor).toEqual({});
  });

  it("picks a numbered target from the map, and leaves the proposal alone on any other tap", () => {
    const moving = propose(scenario, at(planning(), madrid), "move");
    expect(planOrders(tapTerritory(scenario, moving, castilla).draft.plan)).toHaveLength(madridGround.length);
    expect(tapTerritory(scenario, moving, territory("galicia"))).toBe(moving);
    // With no list open, a tap opens the place's card.
    expect(tapTerritory(scenario, planning(), castilla).draft.cursor).toEqual({
      subject: { kind: "place", territoryId: castilla }
    });
  });

  it("goes back one step at a time: forecast, list, card", () => {
    const moving = propose(scenario, at(planning(), madrid), "move");
    const chosen = withCursor(moving, {
      ...moving.draft.cursor,
      proposal: { ...moving.draft.cursor.proposal!, target: { kind: "territory", territoryId: castilla } }
    });
    expect(backOut(chosen).draft.cursor.proposal).toEqual(moving.draft.cursor.proposal);
    expect(backOut(moving).draft.cursor).toEqual({
      chosenUnitIds: madridGround,
      subject: { kind: "place", territoryId: madrid }
    });
    expect(backOut(planning())).toEqual(planning());
  });

  it("changes route only where there is a real choice (U-21), and gives the order along it", () => {
    const state = spainMidGame();
    const north = faction("north");
    const cavalry = unit("r_north_cavalry-regiment_1");
    const from = state.units[cavalry]!.territoryId;
    const open = withCursor(planning(state, [], north), {
      chosenUnitIds: [cavalry],
      subject: { kind: "place", territoryId: from }
    });
    const moving = propose(scenario, open, "move");
    const target = { kind: "territory", territoryId: madrid } as const;
    const offer = offerFor(proposalTargets(scenario, moving), target);
    expect(offer?.routes.length).toBeGreaterThan(1);
    const [best, other] = offer!.routes;
    // A tap gives the order by the best route; Change route's rows give it by theirs.
    expect(planOrders(chooseTarget(scenario, moving, target).draft.plan)).toEqual(
      moveOrdersAlong(north, [cavalry], best!.route)
    );
    expect(planOrders(chooseTarget(scenario, moving, target, 1).draft.plan)).toEqual(
      moveOrdersAlong(north, [cavalry], other!.route)
    );
    const chosen = withCursor(moving, {
      ...moving.draft.cursor,
      proposal: { ...moving.draft.cursor.proposal!, target }
    });
    expect(chosenRoute(chosen.draft.cursor.proposal!, offer)).toBe(best);
    expect(chosenRoute(chooseRoute(chosen, 1).draft.cursor.proposal!, offer)).toBe(other);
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
    const given = chooseTarget(scenario, withdrawing, first!.target);
    const to = targetTerritory(scenario, first!.target)!;
    expect(planOrders(given.draft.plan)).toEqual(
      withdrawing.draft.cursor.proposal!.unitIds.map((unitId) => ({
        factionId: republic,
        from: asturias,
        kind: "withdraw",
        to,
        unitId
      }))
    );
    expect(given.draft.feedback).toMatchObject({ code: "order-given", order: "withdraw" });
  });
});

describe("Invade and Reinforce (U-5, U6)", () => {
  it("adds and removes forces, by row or by a tap on where they stand, and sends them all", () => {
    const invading = propose(scenario, at(planning(), castilla), "invade");
    expect(invading.draft.cursor.proposal).toEqual({
      action: "invade",
      subject: { kind: "place", territoryId: castilla },
      unitIds: []
    });
    expect(proposalForces(scenario, invading).map((force) => force.from)).toEqual([
      cantabria,
      madrid,
      territory("catalunya"),
      territory("valencia"),
      territory("murcia")
    ]);
    const one = toggleForce(scenario, invading, cantabria);
    expect(one.draft.cursor.proposal?.unitIds).toEqual([unit("rep-santander-column")]);
    const two = tapTerritory(scenario, one, madrid);
    expect(two.draft.cursor.proposal?.unitIds.length).toBe(6);
    // An invasion is assembled in its place's card: a tap on a place that sends nothing opens that place.
    expect(tapTerritory(scenario, two, territory("galicia")).draft.cursor).toEqual({
      subject: { kind: "place", territoryId: territory("galicia") }
    });
    expect(tapTerritory(scenario, two, castilla)).toBe(two);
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

  it("starts an invasion in an enemy place's card with the first unit ticked, and ends it with the last one off (Revision 2)", () => {
    const enemy = openSubject(planning(), { kind: "place", territoryId: castilla });
    const santander = unit("rep-santander-column");
    const started = toggleUnit(scenario, enemy, santander);
    expect(started.draft.cursor.proposal).toEqual({
      action: "invade",
      subject: { kind: "place", territoryId: castilla },
      unitIds: [santander]
    });
    expect(selectedUnitIdsOf(started)).toEqual([santander]);
    expect(toggleUnit(scenario, started, santander).draft.cursor).toEqual({
      subject: { kind: "place", territoryId: castilla }
    });
    // A force's whole by its row, the same row again ends it.
    const whole = toggleForce(scenario, enemy, cantabria);
    expect(whole.draft.cursor.proposal?.unitIds).toEqual([santander]);
    expect(toggleForce(scenario, whole, cantabria).draft.cursor.proposal).toBeUndefined();
    // A unit no force has, a place of the player's own with nothing open, and a unit's card start nothing.
    expect(toggleUnit(scenario, enemy, unit("rep-asturian-militia"))).toBe(enemy);
    const own = at(planning(), madrid);
    expect(toggleForce(scenario, own, cantabria)).toBe(own);
    expect(toggleUnit(scenario, own, santander)).toBe(own);
    const card = openSubject(planning(), { kind: "unit", unitId: fighters });
    expect(toggleUnit(scenario, card, madridGround[0]!)).toBe(card);
    // Reinforce left with no units stays open: its forces are a card of their own.
    const reinforcing = propose(scenario, own, "reinforce");
    const [first] = placeForces(scenario, own, madrid).filter((force) => force.availability.ok);
    const sent = toggleForce(scenario, reinforcing, first!.from);
    expect(toggleForce(scenario, sent, first!.from).draft.cursor.proposal).toMatchObject({
      action: "reinforce",
      unitIds: []
    });
    // Reinforce has a card of its own with a way back: a stray tap loses no work there.
    expect(tapTerritory(scenario, sent, territory("galicia"))).toBe(sent);
  });

  it("keeps a contested place's invasion open while its own units are ticked, and glows both", () => {
    const contested = at(planning(), asturias);
    const [force] = placeForces(scenario, contested, asturias).filter((each) => each.availability.ok);
    const sending = toggleForce(scenario, contested, force!.from);
    expect(sending.draft.cursor.proposal?.action).toBe("invade");
    const own = placeUnitIds(sending);
    expect(own.length).toBeGreaterThan(0);
    expect(selectedUnitIdsOf(sending)).toEqual([...own, ...force!.unitIds]);
    const fewer = toggleUnit(scenario, sending, own[0]!);
    expect(fewer.draft.cursor.proposal).toEqual(sending.draft.cursor.proposal);
    expect(placeUnitIds(fewer)).toEqual(own.slice(1));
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
    const ordered = at(
      planning(start, [{ factionId: republic, from: madrid, kind: "move", to: castilla, unitId: madridGround[0]! }]),
      madrid
    );
    const dug = digIn(scenario, ordered, madridGround);
    expect(planOrders(dug.draft.plan)).toEqual([]);
    expect(dug.draft.feedback).toEqual({ code: "stay-planned", order: "entrench", units: 5 });
    // From the card, Dig in takes the place's units without an order: the one moving keeps its move.
    const tapped = propose(
      scenario,
      withCursor(ordered, { ...ordered.draft.cursor, chosenUnitIds: madridGround.slice(1) }),
      "dig-in"
    );
    expect(tapped.draft.feedback).toEqual({ code: "stay-planned", order: "entrench", units: 4 });
    expect(kinds(tapped)).toEqual(["move"]);
    expect(digIn(scenario, at(planning(), asturias), [unit("rep-asturian-militia")]).draft.feedback).toEqual({
      code: "refused",
      refusals: [{ code: "move-in-contested-ground" }]
    });
    expect(digIn(scenario, planning(), madridGround)).toEqual(planning());
  });

  it("replenishes at once the units the money pays for, and says why not", () => {
    expect(replenishHere(scenario, at(planning(), madrid)).draft.feedback).toMatchObject({ code: "refused" });
    expect(replenishHere(scenario, planning())).toEqual(planning());
    const weak: GameState = {
      ...start,
      units: { ...start.units, [madridGround[0]!]: { ...start.units[madridGround[0]!]!, strength: 100 } }
    };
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

describe("missions (U2-U4)", () => {
  it("goes straight from a mission to its targets, then gives the order", () => {
    const patrol = propose(scenario, openSubject(planning(), { kind: "unit", unitId: fighters }), "patrol");
    expect(patrol.draft.cursor.proposal).toMatchObject({ action: "patrol", unitIds: [fighters] });
    expect(proposalTargets(scenario, patrol).length).toBeGreaterThan(0);
    const given = chooseTarget(scenario, patrol, { kind: "territory", territoryId: madrid });
    expect(planOrders(given.draft.plan)).toEqual([
      { factionId: republic, kind: "air-mission", mission: { kind: "patrol", territoryId: madrid }, unitId: fighters }
    ]);
    expect(given.draft.feedback).toMatchObject({ code: "order-given", order: "air-mission", territoryId: madrid });
    expect(given.draft.cursor).toEqual({ subject: { kind: "unit", unitId: fighters } });
    // Back from the target list closes the mission.
    expect(backOut(patrol).draft.cursor.proposal).toBeUndefined();
    // A mission the aircraft's type does not fly is not offered.
    const fighterCard = openSubject(planning(), { kind: "unit", unitId: fighters });
    expect(propose(scenario, fighterCard, "raid")).toBe(fighterCard);
  });

  it("commits a mission or a rebase on a map tap, as Move does (Revision 4, item 1)", () => {
    const flights = [
      [fighters, "patrol"],
      [bombers, "support"],
      [fighters, "recon"],
      [fighters, "move"]
    ] as const;
    for (const [aircraft, action] of flights) {
      const choosing = propose(scenario, openSubject(planning(), { kind: "unit", unitId: aircraft }), action);
      const offer = proposalTargets(scenario, choosing).find(
        (each) => each.availability.ok && targetTerritory(scenario, each.target) !== madrid
      );
      if (action === "recon" && offer === undefined) continue;
      const tapped = tapTerritory(scenario, choosing, targetTerritory(scenario, offer!.target)!);
      expect(planOrders(tapped.draft.plan).map((order) => ("unitId" in order ? order.unitId : undefined))).toEqual([
        aircraft
      ]);
      expect(tapped.draft.cursor.proposal).toBeUndefined();
    }
  });

  it("asks a raid for its district when its territory has more than one (U-14)", () => {
    const raiding = propose(scenario, openSubject(planning(), { kind: "unit", unitId: bombers }), "raid");
    const byTerritory = tapTerritory(scenario, raiding, castilla);
    expect(byTerritory.draft.cursor.proposal?.target).toEqual({ kind: "territory", territoryId: castilla });
    expect(proposalOrders(scenario, byTerritory)).toEqual([]);
    expect(giveOrder(scenario, byTerritory)).toBe(byTerritory);
    const burgos = "burgos" as SubTerritoryId;
    const district = { kind: "district", subTerritoryId: burgos } as const;
    expect(planOrders(chooseTarget(scenario, byTerritory, district).draft.plan)).toEqual([
      { factionId: republic, kind: "air-mission", mission: { kind: "raid", subTerritoryId: burgos }, unitId: bombers }
    ]);
    // A tap on the territory again keeps a district chosen.
    const chosen = withCursor(byTerritory, {
      ...byTerritory.draft.cursor,
      proposal: { ...byTerritory.draft.cursor.proposal!, target: district }
    });
    expect(targetTerritory(scenario, district)).toBe(castilla);
    expect(tapTerritory(scenario, chosen, castilla)).toBe(chosen);
    // A territory no raid reaches is no target.
    expect(chooseTarget(scenario, raiding, { kind: "territory", territoryId: territory("nowhere") })).toBe(raiding);
    const supporting = propose(scenario, openSubject(planning(), { kind: "unit", unitId: bombers }), "support");
    expect(
      chooseTarget(scenario, supporting, { kind: "territory", territoryId: territory("nowhere") }).draft.cursor.proposal
        ?.target
    ).toBeUndefined();
  });

  it("gives nothing the engine refuses, and says why", () => {
    const flying = propose(scenario, openSubject(planning(), { kind: "unit", unitId: fighters }), "patrol");
    const far = withCursor(flying, {
      ...flying.draft.cursor,
      proposal: { ...flying.draft.cursor.proposal!, target: { kind: "territory", territoryId: territory("nowhere") } }
    });
    const refused = giveOrder(scenario, far);
    expect(refused.draft.plan).toBe(far.draft.plan);
    expect(refused.draft.feedback?.code).toBe("refused");
    // A move with no target yet gives nothing and says nothing.
    const moving = propose(scenario, at(planning(), madrid), "move");
    expect(giveOrder(scenario, moving)).toBe(moving);
    expect(
      targetTerritory(scenario, { kind: "district", subTerritoryId: "nowhere" as SubTerritoryId })
    ).toBeUndefined();
  });
});

describe("several aircraft on one mission (Revision 3, item 27)", () => {
  const both = withCursor(planning(), {
    chosenUnitIds: [fighters, bombers],
    subject: { kind: "place", territoryId: madrid }
  });

  it("flies every ticked aircraft that can, one order each", () => {
    const flight = propose(scenario, both, "support");
    const target = proposalTargets(scenario, flight).find((offer) => offer.availability.ok)!.target;
    const given = chooseTarget(scenario, flight, target);
    expect(
      planOrders(given.draft.plan).map((order) => (order.kind === "air-mission" ? order.unitId : undefined))
    ).toEqual([fighters, bombers]);
    expect(given.draft.feedback).toMatchObject({
      code: "order-given",
      order: "air-mission",
      unitIds: [fighters, bombers]
    });
    expect(given.draft.feedback).not.toHaveProperty("capped");
  });

  it("says why when the cap is already reached for every ticked aircraft", () => {
    const none = { ...scenario, air: { ...scenario.air!, supportMax: 0 } };
    const flight = propose(none, both, "support");
    const target = { kind: "territory", territoryId: castilla } as const;
    const full = withCursor(flight, { ...flight.draft.cursor, proposal: { ...flight.draft.cursor.proposal!, target } });
    expect(giveOrder(none, full).draft.feedback).toEqual({
      code: "refused",
      refusals: [{ code: "support-full", max: 0 }]
    });
  });

  it("flies no more than count on Air Support, and says so", () => {
    const one = { ...scenario, air: { ...scenario.air!, supportMax: 1 } };
    const flight = propose(one, both, "support");
    const target = proposalTargets(one, flight).find((offer) => offer.availability.ok)!.target;
    const given = chooseTarget(one, flight, target);
    expect(planOrders(given.draft.plan)).toHaveLength(1);
    expect(given.draft.feedback).toMatchObject({ capped: 1, code: "order-given" });
  });
});

describe("Undo of an order given on a tap (Revision 3, item 13)", () => {
  it("puts back exactly what the units had before, and only while the plan still holds what it gave", () => {
    const dug = { factionId: republic, kind: "replenish", unitId: madridGround[0]! } as const;
    const opened = at(planning(start, [dug]), madrid);
    // Tick all leaves the replenishing unit out; tick it by hand.
    const before = toggleUnit(scenario, opened, madridGround[0]!);
    const given = chooseTarget(scenario, propose(scenario, before, "move"), {
      kind: "territory",
      territoryId: castilla
    });
    const feedback = given.draft.feedback;
    if (feedback?.code !== "order-given" || feedback.undo === undefined)
      throw new Error("Expected an order given with Undo.");
    expect(feedback.undo.before).toEqual(before.draft.plan.entries);
    const undone = undoDrop(given, feedback.undo);
    expect(planOrders(undone.draft.plan)).toEqual([dug]);
    // Once a unit is ordered again, Undo changes nothing.
    const changed = removeEntries(scenario, given, [unitKey(madridGround[1]!)]);
    expect(canUndoDrop(changed.draft.plan, feedback.undo)).toBe(false);
    expect(undoDrop(changed, feedback.undo)).toBe(changed);
  });
});

describe("Tick all (Revision 3, item 11)", () => {
  it("ticks the units on the ground, and keeps aircraft ticked by hand either way", () => {
    const flying = toggleUnit(scenario, openSubject(planning(), { kind: "place", territoryId: madrid }), fighters);
    const all = placeUnitIds(chooseAllUnits(scenario, flying, true));
    expect([...all].sort()).toEqual([...madridGround, fighters].sort());
    expect(placeUnitIds(chooseAllUnits(scenario, flying, false))).toEqual([fighters]);
  });
});

describe("the open subject's place", () => {
  it("follows an aircraft to where it stands, and has none for a unit no longer there", () => {
    const gone: GameState = {
      ...start,
      units: Object.fromEntries(Object.entries(start.units).filter(([id]) => id !== fighters))
    };
    const session = withCursor(planning(gone), { subject: { kind: "unit", unitId: fighters } });
    expect(placeOf(session)).toBeUndefined();
    expect(proposalOrders(scenario, session)).toEqual([]);
    expect(proposalTargets(scenario, session)).toEqual([]);
  });
});
