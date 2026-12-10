// Aircraft rebase with Move to another base of their side, a data rule (a unit type's
// `moveRequires`), and the computer player rebases idle aircraft toward the war.
import { describe, expect, it } from "vitest";
import { generateComputerSubmission } from "../../main/ai/computerPlayer";
import type { PlanningContext } from "../../main/ai/orders/planner";
import { planRebases } from "../../main/ai/orders/rebase";
import { actionsFor, isMissionAction, targetsFor } from "../../main/engine/actions";
import { destinations } from "../../main/engine/actions/routes";
import { heldWholeByAnother, territoriesWithin } from "../../main/engine/air/pieces";
import { holdsBuildingIn, holdsGroundIn, moveRequirementProblem } from "../../main/engine/movement/requirements";
import { judgePlannedMoves } from "../../main/engine/movement/transit";
import { isContested } from "../../main/engine/partition/holders";
import { seededRandom } from "../../main/engine/random";
import { initialGameState, resolveTurn } from "../../main/engine/resolution";
import type {
  BuildingId,
  GameState,
  MoveOrder,
  Order,
  Scenario,
  SubTerritoryId,
  TerritoryId,
  UnitTypeDefinition,
  WeatherId,
  WeatherZoneId
} from "../../main/engine/types";
import { validateOrder, validateSubmission } from "../../main/engine/validation";
import { describeOutcome } from "../../main/presentation/report/describe";
import { choosingTarget, forecastOf } from "../../main/screens/cards/proposalViews";
import {
  chooseTarget,
  giveOrder,
  openSubject,
  type PlanningSession,
  planOrders,
  propose,
  proposalTargets,
  withCursor
} from "../../main/state/planning";
import { emptyDraft } from "../../main/state/session";
import { faction, move, spainId, spainWithAir, territory, testGame, unit } from "../support/support";

const scenario = spainWithAir();
const start = initialGameState(scenario);
const republic = faction("republic");
const madrid = territory("madrid");
const valencia = territory("valencia");
const bombers = unit("rep-breguet-bombers");
const fighters = unit("rep-ni52-fighters");
const airfield = "airfield" as BuildingId;

/** A unit type without the building rule. */
function omitMoveRequires(type: UnitTypeDefinition): UnitTypeDefinition {
  return Object.fromEntries(
    Object.entries(type).filter(([key]) => key !== "moveRequires")
  ) as unknown as UnitTypeDefinition;
}

/** Spain with every unit type changed by `change`. */
function retyped(change: (type: UnitTypeDefinition) => UnitTypeDefinition): Scenario {
  return {
    ...scenario,
    index: {
      ...scenario.index,
      unitTypes: new Map([...scenario.index.unitTypes].map(([id, type]) => [id, change(type)]))
    },
    unitTypes: scenario.unitTypes.map(change)
  };
}

function rebase(unitId: string, to: string, from = "madrid"): MoveOrder {
  return move("republic", unitId, from, to);
}

function withWeather(state: GameState, zone: string, outcome: string): GameState {
  return {
    ...state,
    weather: { outcomes: { ...state.weather?.outcomes, [zone as WeatherZoneId]: outcome as WeatherId }, roll: 10 }
  };
}

describe("the data rule: a type may need buildings where it moves", () => {
  it("is the shipped aircraft's: they take Move orders, to an airfield of their side", () => {
    const types = scenario.unitTypes.filter((type) => type.kind === "air");
    expect(types.length).toBeGreaterThan(0);
    for (const type of types) {
      expect(type.orders).toContain("move");
      expect(type.moveRequires).toEqual({ buildingIds: [airfield] });
    }
  });

  it("counts a building in a district the side holds, or an upgrade of it", () => {
    expect(holdsBuildingIn(scenario, start, republic, madrid, airfield)).toBe(true);
    expect(holdsBuildingIn(scenario, start, faction("north"), madrid, airfield)).toBe(false);
    expect(holdsBuildingIn(scenario, start, republic, territory("extremadura"), airfield)).toBe(false);
    const paved = "paved-airfield" as BuildingId;
    const [first] = scenario.index.subTerritoriesByTerritory.get(territory("extremadura")) ?? [];
    const site = first === undefined ? undefined : start.subTerritories[first.id];
    if (first === undefined || site === undefined) throw new Error("Extremadura has no district.");
    const upgraded: GameState = {
      ...start,
      subTerritories: { ...start.subTerritories, [first.id]: { ...site, buildings: [paved], holder: republic } }
    };
    expect(holdsBuildingIn(scenario, upgraded, republic, territory("extremadura"), airfield)).toBe(true);
    expect(moveRequirementProblem(scenario, upgraded, republic, [bombers], territory("extremadura"))).toBeUndefined();
    expect(moveRequirementProblem(scenario, start, republic, [bombers], territory("extremadura"))).toEqual({
      buildingId: airfield,
      code: "move-needs-building"
    });
    // A type without the rule needs nothing.
    expect(
      moveRequirementProblem(scenario, start, republic, [unit("rep-wad-ras-1")], territory("extremadura"))
    ).toBeUndefined();
  });

  it("refuses a ground type's destinations that lack the building, on either movement module", () => {
    const needy = retyped((type) =>
      type.kind === "ground" ? { ...type, moveRequires: { buildingIds: [airfield] } } : type
    );
    const ground = [unit("rep-wad-ras-1")];
    const offers = destinations(needy, start, republic, madrid, ground, []);
    expect(offers.length).toBeGreaterThan(0);
    for (const offer of offers) {
      const lacking = moveRequirementProblem(needy, start, republic, ground, offer.to);
      if (lacking !== undefined) expect(offer.availability).toEqual({ ok: false, refusal: lacking });
    }
    expect(
      offers.some((offer) => !offer.availability.ok && offer.availability.refusal.code === "move-needs-building")
    ).toBe(true);
    const single: Scenario = { ...needy, rules: { ...needy.rules, movement: "single-step" } };
    const steps = destinations(single, start, republic, madrid, ground, []);
    // Single steps list only the legal destinations: none without the building.
    expect(
      steps.every((offer) => moveRequirementProblem(single, start, republic, ground, offer.to) === undefined)
    ).toBe(true);
    expect(validateOrder(needy, start, move("republic", "rep-wad-ras-1", "madrid", "extremadura"))).toEqual({
      ok: false,
      refusal: { buildingId: airfield, code: "move-needs-building" }
    });
  });
});

describe("an aircraft's Move: a rebase", () => {
  it("is offered on its card and when only aircraft are chosen, never beside ground units", () => {
    expect(
      actionsFor(scenario, start, republic, { kind: "unit", unitId: bombers }, []).map((offer) => offer.kind)
    ).toEqual(["move", "support", "raid", "disband"]);
    const aircraftOnly = actionsFor(
      scenario,
      start,
      republic,
      { kind: "place", territoryId: madrid, unitIds: [bombers, fighters] },
      []
    );
    expect(aircraftOnly.find((offer) => offer.kind === "move")?.unitIds).toEqual([fighters, bombers]);
    expect(aircraftOnly.find((offer) => offer.kind === "disband")?.unitIds).toEqual([fighters, bombers]);
    const mixed = actionsFor(
      scenario,
      start,
      republic,
      { kind: "place", territoryId: madrid, unitIds: [bombers, unit("rep-wad-ras-1")] },
      []
    );
    expect(mixed.find((offer) => offer.kind === "move")?.unitIds).toEqual(["rep-wad-ras-1"]);
    // A type whose data takes no Move orders is offered none.
    const fixed = retyped((type) =>
      type.kind === "air" ? { ...type, orders: type.orders.filter((kind) => kind !== "move") } : type
    );
    expect(
      actionsFor(fixed, start, republic, { kind: "unit", unitId: bombers }, []).map((offer) => offer.kind)
    ).toEqual(["support", "raid", "disband"]);
    // Grounded, it is refused with the reason.
    const rain = withWeather(start, "meseta", "rain");
    expect(
      actionsFor(scenario, rain, republic, { kind: "unit", unitId: bombers }, []).find((offer) => offer.kind === "move")
        ?.availability
    ).toEqual({ ok: false, refusal: { code: "grounded-by-weather" } });
  });

  it("goes to the side's ground in range: an airfield is available, elsewhere is refused, with no route", () => {
    const offers = targetsFor(scenario, start, republic, { from: madrid, kind: "move", unitIds: [bombers] }, []);
    const reach = territoriesWithin(scenario, madrid, 4);
    expect(offers.length).toBeGreaterThan(0);
    for (const offer of offers) {
      expect(offer.relation).toBe("rebase");
      expect(offer.routes).toEqual([]);
      const to = offer.target.kind === "territory" ? offer.target.territoryId : ("" as TerritoryId);
      expect(to).not.toBe(madrid);
      expect(reach.has(to)).toBe(true);
      expect(offer.availability.ok).toBe(holdsBuildingIn(scenario, start, republic, to, airfield));
    }
    expect(
      offers.find((offer) => offer.target.kind === "territory" && offer.target.territoryId === valencia)?.availability
    ).toEqual({ ok: true });
    expect(
      offers.some((offer) => !offer.availability.ok && offer.availability.refusal.code === "move-needs-building")
    ).toBe(true);
    // The enemy's airfields are no base of theirs.
    expect(
      offers.some(
        (offer) => offer.target.kind === "territory" && offer.target.territoryId === territory("castilla-y-leon")
      )
    ).toBe(false);
    // Aircraft with ground units, or units not standing there, go nowhere together.
    expect(
      targetsFor(
        scenario,
        start,
        republic,
        { from: madrid, kind: "move", unitIds: [bombers, unit("rep-wad-ras-1")] },
        []
      )
    ).toEqual([]);
    expect(destinations(scenario, start, republic, madrid, [bombers], [], valencia).map((offer) => offer.to)).toEqual([
      valencia
    ]);
    // Grounded, every base is refused.
    const rain = withWeather(start, "meseta", "rain");
    expect(
      targetsFor(scenario, rain, republic, { from: madrid, kind: "move", unitIds: [bombers] }, []).every(
        (offer) => !offer.availability.ok
      )
    ).toBe(true);
  });

  it("is checked by the engine: in range, straight there, an airfield, and able to fly", () => {
    expect(validateOrder(scenario, start, rebase("rep-breguet-bombers", "valencia"))).toEqual({ ok: true });
    expect(validateOrder(scenario, start, rebase("rep-breguet-bombers", "extremadura"))).toEqual({
      ok: false,
      refusal: { buildingId: airfield, code: "move-needs-building" }
    });
    expect(
      validateOrder(scenario, start, {
        ...rebase("rep-breguet-bombers", "valencia"),
        legs: [{ kind: "land", to: valencia }]
      })
    ).toEqual({ ok: false, refusal: { code: "route-shape" } });
    const shortRange = retyped((type) => (type.air === undefined ? type : { ...type, air: { ...type.air, range: 1 } }));
    const far = scenario.territories
      .map((each) => each.id)
      .find(
        (id) =>
          !territoriesWithin(scenario, madrid, 1).has(id) && holdsBuildingIn(scenario, start, republic, id, airfield)
      );
    expect(far).toBeDefined();
    expect(validateOrder(shortRange, start, rebase("rep-breguet-bombers", far ?? ""))).toEqual({
      ok: false,
      refusal: { code: "target-out-of-range" }
    });
    expect(
      validateOrder(scenario, withWeather(start, "meseta", "snow"), rebase("rep-breguet-bombers", "valencia"))
    ).toEqual({ ok: false, refusal: { code: "grounded-by-weather" } });
  });

  it("goes only where the side holds ground, offer and check alike, even for a type that needs no building", () => {
    const anywhere = retyped((type) => (type.kind === "air" ? omitMoveRequires(type) : type));
    const enemy = territory("castilla-y-leon");
    expect(holdsGroundIn(anywhere, start, republic, enemy)).toBe(false);
    expect(holdsGroundIn(anywhere, start, republic, territory("extremadura"))).toBe(true);
    expect(validateOrder(anywhere, start, rebase("rep-breguet-bombers", "castilla-y-leon"))).toEqual({
      ok: false,
      refusal: { code: "rebase-needs-own-ground" }
    });
    expect(validateOrder(anywhere, start, rebase("rep-breguet-bombers", "extremadura"))).toEqual({ ok: true });
    // Every territory in range: offered (and then available) exactly when the engine takes the order.
    const offered = new Set(
      targetsFor(anywhere, start, republic, { from: madrid, kind: "move", unitIds: [bombers] }, []).flatMap((offer) =>
        offer.availability.ok && offer.target.kind === "territory" ? [offer.target.territoryId] : []
      )
    );
    for (const to of territoriesWithin(anywhere, madrid, 4).keys()) {
      if (to === madrid) continue;
      expect(validateOrder(anywhere, start, rebase("rep-breguet-bombers", to)).ok, to).toBe(offered.has(to));
    }
  });

  it("takes off from contested ground, where the ground units are held", () => {
    const henares = "henares" as SubTerritoryId;
    const site = start.subTerritories[henares];
    if (site === undefined) throw new Error("No Henares district.");
    const contested: GameState = {
      ...start,
      subTerritories: { ...start.subTerritories, [henares]: { ...site, holder: faction("north") } }
    };
    expect(isContested(scenario, contested, madrid)).toBe(true);
    expect(validateOrder(scenario, contested, rebase("rep-breguet-bombers", "valencia"))).toEqual({ ok: true });
    expect(
      validateOrder(scenario, contested, move("republic", "rep-wad-ras-1", "madrid", "castilla-la-mancha"))
    ).toEqual({ ok: false, refusal: { code: "move-in-contested-ground" } });
  });

  it("flies on its own: the reveal's army checks leave it out, and it lands at its new base", () => {
    const planned = [rebase("rep-breguet-bombers", "valencia"), rebase("rep-ni52-fighters", "valencia")];
    expect(judgePlannedMoves(scenario, start, planned)).toEqual([]);
    const result = resolveTurn(scenario, start, [{ factionId: republic, orders: planned }], 3);
    expect(result.finalState.units[bombers]?.territoryId).toBe(valencia);
    expect(result.finalState.units[fighters]?.territoryId).toBe(valencia);
    const report = result.outcomes.filter((outcome) => outcome.kind === "aircraft-rebased");
    expect(report).toEqual(
      [
        { factionId: republic, from: madrid, kind: "aircraft-rebased", ordered: true, to: valencia, unitId: fighters },
        { factionId: republic, from: madrid, kind: "aircraft-rebased", ordered: true, to: valencia, unitId: bombers }
      ].sort((a, b) => (a.unitId < b.unitId ? -1 : 1))
    );
    expect(describeOutcome(scenario, report[0]!, result.outcomes, { state: result.finalState })).toMatch(
      / flew from Madrid to its new base in Valencia\.$/u
    );
    expect(
      result.outcomes.filter(
        (outcome) =>
          outcome.kind === "invalid-order" || outcome.kind === "rejected-order" || outcome.kind === "move-held-back"
      )
    ).toEqual([]);
  });

  it("takes one order: a rebase given after a mission replaces it, and the engine refuses both sent together", () => {
    const session: PlanningSession = {
      draft: emptyDraft,
      factionId: republic,
      game: { assignments: {}, gameId: testGame, history: [], ready: [], scenarioId: spainId, state: start },
      phase: "planning"
    };
    const card = openSubject(session, { kind: "unit", unitId: fighters });
    const patrolling = giveOrder(
      scenario,
      chooseTarget(scenario, propose(scenario, card, "patrol"), { kind: "territory", territoryId: madrid })
    );
    expect(planOrders(patrolling.draft.plan).map((order) => order.kind)).toEqual(["air-mission"]);
    const moving = propose(scenario, openSubject(patrolling, { kind: "unit", unitId: fighters }), "move");
    const rebased = giveOrder(scenario, chooseTarget(scenario, moving, { kind: "territory", territoryId: valencia }));
    expect(planOrders(rebased.draft.plan)).toEqual([rebase("rep-ni52-fighters", "valencia")]);
    // Both at once, as a hand-made submission: neither is carried out.
    const both: readonly Order[] = [
      { factionId: republic, kind: "air-mission", mission: { kind: "patrol", territoryId: madrid }, unitId: fighters },
      rebase("rep-ni52-fighters", "valencia")
    ];
    expect(validateSubmission(scenario, start, republic, { factionId: republic, orders: both })).toEqual({
      ok: false,
      refusal: { code: "one-order-per-unit" }
    });
    const result = resolveTurn(scenario, start, [{ factionId: republic, orders: both }], 3);
    const refused = result.outcomes.flatMap((outcome) =>
      outcome.kind === "invalid-order" || outcome.kind === "rejected-order"
        ? [[outcome.order.kind, outcome.refusal.code]]
        : []
    );
    expect(refused).toEqual(
      expect.arrayContaining([
        ["air-mission", "one-order-per-unit"],
        ["move", "one-order-per-unit"]
      ])
    );
    expect(result.outcomes.some((outcome) => outcome.kind === "aircraft-rebased")).toBe(false);
    expect(result.finalState.units[fighters]?.territoryId).not.toBe(valencia);
  });

  it("is planned from the aircraft's card like any Move: straight to its bases, then given", () => {
    const session: PlanningSession = {
      draft: emptyDraft,
      factionId: republic,
      game: { assignments: {}, gameId: testGame, history: [], ready: [], scenarioId: spainId, state: start },
      phase: "planning"
    };
    const moving = propose(scenario, openSubject(session, { kind: "unit", unitId: bombers }), "move");
    expect(moving.draft.cursor.proposal).toMatchObject({ action: "move", unitIds: [bombers] });
    expect(proposalTargets(scenario, moving).every((offer) => offer.relation === "rebase")).toBe(true);
    expect(choosingTarget(scenario, moving)).toBe(true);
    // The forecast of a rebase, as a target row's odds read it.
    const chosen = withCursor(moving, {
      ...moving.draft.cursor,
      proposal: { ...moving.draft.cursor.proposal!, target: { kind: "territory", territoryId: valencia } }
    });
    expect(forecastOf(scenario, chosen)?.title).toContain("Valencia");
    // A tap on the base gives the order at once.
    const given = chooseTarget(scenario, moving, { kind: "territory", territoryId: valencia });
    expect(planOrders(given.draft.plan)).toEqual([rebase("rep-breguet-bombers", "valencia")]);
    expect(given.draft.feedback).toMatchObject({ code: "order-given", order: "move", territoryId: valencia });
    // A base the aircraft can't use says why and gives nothing.
    const refused = chooseTarget(scenario, moving, { kind: "territory", territoryId: territory("extremadura") });
    expect(refused.draft.feedback).toMatchObject({ code: "refused" });
    expect(refused.draft.cursor.proposal?.target).toBeUndefined();
  });
});

function context(state: GameState, planned: readonly Order[] = [], world: Scenario = scenario): PlanningContext {
  return { factionId: republic, memory: {}, planned, random: seededRandom(1), scenario: world, state };
}

describe("the computer player's aircraft (H5, Revision 2)", () => {
  it("flies only missions the aircraft's actions offer", () => {
    const submission = generateComputerSubmission(scenario, start, republic, seededRandom(3));
    const flights = submission.orders.flatMap((order) => (order.kind === "air-mission" ? [order] : []));
    expect(flights.length).toBeGreaterThan(0);
    for (const order of flights) {
      const offered = actionsFor(scenario, start, republic, { kind: "unit", unitId: order.unitId }, [])
        .filter((offer) => isMissionAction(offer.kind) && offer.availability.ok)
        .map((offer) => offer.kind);
      expect(offered).toContain(order.mission.kind);
    }
  });

  it("rebases an idle aircraft to the base with the most hostile ground in its range", () => {
    // Bombers of range 2 at Barcelona see less of the war than from Madrid or Valencia.
    const range2 = retyped((type) =>
      type.id === "bomber-squadron" && type.air !== undefined ? { ...type, air: { ...type.air, range: 2 } } : type
    );
    const barcelona = territory("catalunya");
    const there: GameState = {
      ...start,
      units: { ...start.units, [bombers]: { ...start.units[bombers]!, territoryId: barcelona } }
    };
    const worth = (base: TerritoryId): number =>
      [...territoriesWithin(range2, base, 2).keys()].filter(
        (id) => isContested(range2, there, id) || heldWholeByAnother(range2, there, id, republic)
      ).length;
    const bases = targetsFor(
      range2,
      there,
      republic,
      { from: barcelona, kind: "move", unitIds: [bombers] },
      []
    ).flatMap((offer) =>
      offer.availability.ok && offer.target.kind === "territory" ? [offer.target.territoryId] : []
    );
    const best = Math.max(...bases.map(worth));
    expect(best).toBeGreaterThan(worth(barcelona));
    const order = planRebases(context(there, [], range2)).find((each) => each.unitId === bombers);
    expect(order).toBeDefined();
    expect(order?.from).toBe(barcelona);
    expect(worth(order?.to ?? barcelona)).toBe(best);
    expect(validateOrder(range2, there, order!)).toEqual({ ok: true });
  });

  it("leaves aircraft already ordered, and those as near the war as they can be", () => {
    // At Madrid with its full range, the bombers already reach every hostile territory.
    expect(planRebases(context(start)).find((order) => order.unitId === bombers)).toBeUndefined();
    const busy: readonly Order[] = Object.values(start.units)
      .filter((each) => each.factionId === republic)
      .map((each) => ({ factionId: republic, kind: "disband", unitId: each.id }));
    expect(planRebases(context(start, busy))).toEqual([]);
    expect(planRebases(context(start, [], { ...scenario, rules: { ...scenario.rules, air: "none" } }))).toEqual([]);
  });

  it("sends every rebase it plans as a valid order in the whole submission", () => {
    const range2 = retyped((type) => (type.air === undefined ? type : { ...type, air: { ...type.air, range: 2 } }));
    const submission = generateComputerSubmission(range2, start, republic, seededRandom(5));
    for (const order of submission.orders)
      expect(validateOrder(range2, start, order), order.kind).toEqual({ ok: true });
  });
});
