import { capitalOf } from "../../../main/engine/lookup";
import { describe, expect, it } from "vitest";
import { legalMoves, planMoves, withRoutes } from "../../../main/ai/orders/move";
import { unitRoutes } from "../../../main/ai/reach";
import { createTrains, strongestAboard } from "../../../main/ai/trains";
import { railCapacity, railPlaces } from "../../../main/engine/movement/network";
import {
  boardingRefusal,
  moveRoutes,
  plannedRoutes,
  railPlacesLeft,
  railFullRefusal,
  routeOffers,
  usageOf
} from "../../../main/engine/movement/routes";
import { reachFor } from "../../../main/engine/network/reach";
import { seededRandom } from "../../../main/engine/random";
import { raisedUnitId } from "../../../main/engine/recruitment/unitIds";
import { initialGameState } from "../../../main/engine/resolution";
import type {
  GameState,
  MoveOrder,
  RaisedUnitDefinition,
  SubTerritoryId,
  SubTerritoryState,
  TerritoryId,
  UnitId,
  UnitState,
  UnitTypeId
} from "../../../main/engine/types";
import { refusalText } from "../../../main/presentation/words/refusals";
import {
  chooseTarget,
  giveOrder,
  type PlanningSession,
  proposalForces,
  propose,
  toggleUnit
} from "../../../main/state/planning";
import { faction, play, said, spainWithAir, territory, testGame, unit, told } from "../../support/support";
import { draftOf, type DraftShape, shapeOf } from "../../support/drafts";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/refusals";
import "../../../main/i18n/en/online";

/** A station's trains take a number of units a turn, and an army whole or not at all. */

const scenario = spainWithAir();
const opening = initialGameState(scenario);
const republic = faction("republic");
const madrid = territory("madrid");
const valencia = territory("valencia");
const station = (territoryId: TerritoryId): SubTerritoryId => capitalOf(scenario, territoryId) as SubTerritoryId;

function withStations(state: GameState, levels: Readonly<Record<string, number>>): GameState {
  const subTerritories: Record<string, SubTerritoryState> = { ...state.subTerritories };
  for (const [id, rail] of Object.entries(levels)) {
    const capital = station(territory(id));
    subTerritories[capital] = { ...(subTerritories[capital] as SubTerritoryState), buildings: [], rail };
  }
  return { ...state, subTerritories };
}

/** The ids of units of a type raised in play. */
function raisedIds(type: string, count: number): readonly UnitId[] {
  return Array.from({ length: count }, (_, index) => raisedUnitId(republic, type as UnitTypeId, index + 1));
}

/** Units of a type raised in play in Madrid. */
function withRaised(state: GameState, type: string, count: number): GameState {
  const template = state.units[unit("rep-wad-ras-1")] as UnitState;
  const raised: Record<string, RaisedUnitDefinition> = { ...state.raised };
  const units: Record<string, UnitState> = { ...state.units };
  for (const id of raisedIds(type, count)) {
    raised[id] = {
      factionId: republic,
      formationKind: "regiment",
      fullStrength: 900,
      historicalNote: "Raised for the test.",
      homeTerritoryId: madrid,
      id,
      name: `Raised ${id}`,
      type: type as UnitTypeId
    } as unknown as RaisedUnitDefinition;
    units[id] = { ...template, id };
  }
  return { ...state, raised, units };
}

// Two places at Madrid and two at the station a step away, so three units can't ride together.
const start = withStations(opening, { "castilla-la-mancha": 1, madrid: 1 });
const regiments = [unit("rep-wad-ras-1"), unit("rep-covadonga-4"), unit("rep-madrid-security")] as const;
const pair = regiments.slice(0, 2);
const lastOne = regiments[2];
const trucks = raisedIds("truck-column", 3);
const truck = trucks[0] as UnitId;
const trucked = withRaised(start, "truck-column", 3);
const crowded = withRaised(start, "infantry-regiment", 2);
// Every way to Valencia by rail boards at Madrid or a step away, and these fill both.
const near = (unitId: UnitId): MoveOrder => ({
  factionId: republic,
  from: madrid,
  kind: "move",
  legs: [
    { kind: "land", to: territory("castilla-la-mancha") },
    { kind: "rail", to: valencia }
  ],
  to: valencia,
  unitId
});
const full = [
  ...pair.map((id): MoveOrder => ({
    factionId: republic,
    from: madrid,
    kind: "move",
    legs: [{ kind: "rail", to: valencia }],
    to: valencia,
    unitId: id
  })),
  ...raisedIds("infantry-regiment", 2).map(near)
];
const ride = (unitId: UnitId, to: TerritoryId = valencia): MoveOrder => ({
  factionId: republic,
  from: madrid,
  kind: "move",
  legs: [{ kind: "rail", to }],
  to,
  unitId
});

function session(draft: DraftShape = {}, state: GameState = start): PlanningSession {
  return {
    draft: draftOf({ selectedUnitIds: [], ...draft }),
    factionId: republic,
    game: { assignments: {}, history: [], ready: [], scenarioId: scenario.id, gameId: testGame, state },
    phase: "planning"
  };
}

describe("the trains' places", () => {
  it("counts two places a station level and two more for a rail yard", () => {
    expect(railCapacity(scenario, start, station(madrid))).toBe(2);
    expect(railCapacity(scenario, opening, station(madrid))).toBe(6);
  });

  it("gives every ground unit a place, trucks included, and generals and aircraft none", () => {
    expect(railPlaces(scenario, trucked, [...pair, truck])).toBe(3);
    expect(railPlaces(scenario, start, [unit("rep-general-miaja"), unit("rep-ni52-fighters")])).toBe(0);
  });

  it("adds up planned units, whatever armies they make, and never leaves fewer than none", () => {
    const usage = usageOf(
      plannedRoutes(
        scenario,
        start,
        regiments.map((id) => ride(id))
      )
    );
    expect(usage.departures.get(station(madrid))).toBe(3);
    expect(railPlacesLeft(scenario, start, station(madrid), usage)).toBe(0);
  });

  it("names the places left", () => {
    expect(said(scenario, railFullRefusal({ boarding: station(madrid), left: 0, places: 2 }))).toBe(
      t("refusals.railFull", { station: "Madrid" })
    );
    expect(said(scenario, railFullRefusal({ boarding: station(madrid), left: 1, places: 2 }))).toBe(
      t("refusals.railShort", { left: 1, places: "2", station: "Madrid" })
    );
    expect(said(scenario, railFullRefusal({ boarding: station(madrid), left: 2, places: 3 }))).toBe(
      t("refusals.railShort", { left: 2, places: "3", station: "Madrid" })
    );
    expect(() =>
      said(scenario, railFullRefusal({ boarding: "nowhere" as SubTerritoryId, left: 2, places: 3 }))
    ).toThrow(/unknown sub-territory/u);
  });

  it("refuses moves that don't board together beside the others planned", () => {
    expect(
      boardingRefusal(
        scenario,
        start,
        pair.map((id) => ride(id)),
        []
      )
    ).toBeUndefined();
    expect(
      said(
        scenario,
        boardingRefusal(
          scenario,
          start,
          regiments.map((id) => ride(id)),
          []
        )
      )
    ).toContain(t("refusals.railShort", { left: 2, places: 3, station: "Madrid" }));
    expect(
      said(
        scenario,
        boardingRefusal(
          scenario,
          start,
          [ride(lastOne)],
          pair.map((id) => ride(id))
        )
      )
    ).toContain(t("refusals.railFull", { station: "Madrid" }));
    const { legs, ...step } = ride(lastOne);
    expect(legs).toHaveLength(1);
    expect(
      boardingRefusal(
        scenario,
        start,
        [{ ...step, to: territory("castilla-la-mancha") }],
        pair.map((id) => ride(id))
      )
    ).toBeUndefined();
  });

  it("refuses the whole army at the turn's start, with the places left", () => {
    const result = play(
      scenario,
      start,
      regiments.map((id) => ride(id))
    );
    expect(result.outcomes.filter((outcome) => outcome.kind === "move-held-back")).toMatchObject([
      { rail: { boarding: station(madrid), left: 2, places: 3 }, reason: "rail-full", unitIds: regiments }
    ]);
  });
});

describe("giving a rail order", () => {
  it("offers no ride to units that don't fit together, and says how many places are left", () => {
    expect(moveRoutes(scenario, start, republic, madrid, pair).get(valencia)?.mode).toBe("rail");
    const offers = routeOffers(scenario, start, republic, madrid, regiments, []);
    expect(offers.routes.has(valencia)).toBe(false);
    expect(offers.full.get(valencia)).toEqual({ boarding: station(madrid), left: 2, places: 3 });
    // A destination with another way there is not refused.
    expect([...offers.full.keys()].some((to) => offers.routes.has(to))).toBe(false);
    expect(refusalText(scenario, railFullRefusal(offers.full.get(valencia)!))).toBe(
      t("refusals.railShort", { left: 2, places: "3", station: "Madrid" })
    );
  });

  it("counts the orders already planned in the reasons", () => {
    const reach = (planned: readonly MoveOrder[]) => reachFor(scenario, crowded, republic, [lastOne], planned);
    const riding = [...reach([])].flatMap(([to, each]) => (each.ok && each.mode === "rail" ? [to] : []));
    expect(riding).toContain(valencia);
    const reached = reach(full);
    for (const to of riding) {
      expect(reached.get(to)).toMatchObject({
        ok: false,
        reasons: expect.arrayContaining([expect.objectContaining({ code: "rail-full" })]) as unknown
      });
    }
  });

  it("refuses the chosen destination with the places left", () => {
    const choosing = propose(scenario, session({ selectedTerritoryId: madrid, selectedUnitIds: regiments }), "move");
    const refused = chooseTarget(scenario, choosing, { kind: "territory", territoryId: valencia });
    expect(shapeOf(giveOrder(scenario, refused)).orders).toEqual([]);
    expect(told(scenario, refused.draft.feedback)).toBe(
      t("refusals.railShort", { left: 2, places: "3", station: "Madrid" })
    );
    const pairChoosing = propose(scenario, session({ selectedTerritoryId: madrid, selectedUnitIds: pair }), "move");
    const sent = giveOrder(
      scenario,
      chooseTarget(scenario, pairChoosing, { kind: "territory", territoryId: valencia })
    );
    expect(shapeOf(sent).orders).toHaveLength(2);
  });
});

describe("the Invade and Reinforce panes", () => {
  /** Valencia's Reinforce with these units of Madrid's added one by one. */
  const reinforce = (ids: readonly UnitId[], given = session()): PlanningSession =>
    ids.reduce(
      (current, id) => toggleUnit(scenario, current, id),
      propose(
        scenario,
        { ...given, draft: { ...given.draft, cursor: { subject: { kind: "place", territoryId: valencia } } } },
        "reinforce"
      )
    );

  it("offers from a place only the units its trains take, and orders those added", () => {
    const fromMadrid = proposalForces(scenario, reinforce([])).find((force) => force.from === madrid);
    expect(fromMadrid?.unitIds).toEqual(expect.arrayContaining([...pair]));
    expect(fromMadrid?.unitIds).not.toContain(lastOne);
    const two = reinforce(pair);
    expect(two.draft.feedback).toBeUndefined();
    expect(shapeOf(giveOrder(scenario, two)).orders.map((order) => order.unitId)).toEqual(pair);
    // The regiment the trains leave behind is not among the forces, so adding it changes nothing.
    expect(reinforce(regiments).draft.cursor.proposal?.unitIds).toEqual(pair);
  });
});

describe("the computer player's trains", () => {
  it("sends the strongest units that fit of an army too big for its trains", () => {
    const all = [...regiments, unit("rep-madrid-sierra-column")].map((id) => start.units[id] as UnitState);
    const aboard = strongestAboard(scenario, start, all, 2);
    expect(aboard).toHaveLength(2);
    expect(strongestAboard(scenario, start, [...all].reverse(), 2)).toEqual(aboard);
    const routed = withRoutes(
      scenario,
      start,
      republic,
      all.map((each) => ride(each.id))
    );
    expect(routed.map((each) => each.unitId).sort()).toEqual([...aboard].sort());
    expect(play(scenario, start, routed).outcomes.some((outcome) => outcome.kind === "move-held-back")).toBe(false);
  });

  it("never lets trucks take a fighting unit's place", () => {
    const routed = withRoutes(
      scenario,
      trucked,
      republic,
      pair.map((id) => ride(id))
    );
    expect(routed.map((each) => each.unitId).sort()).toEqual([...pair].sort());
    // Even with a place to spare: trucks only go with a Motor march.
    expect(withRoutes(scenario, trucked, republic, [ride(pair[0] as UnitId)]).map((each) => each.unitId)).toEqual([
      pair[0]
    ]);
  });

  it("keeps the ride its transport would crowd off the train", () => {
    const one = trucked.units[pair[0] as UnitId] as UnitState;
    expect(moveRoutes(scenario, trucked, republic, madrid, [one.id, ...trucks]).get(valencia)?.mode).not.toBe("rail");
    expect(unitRoutes(scenario, trucked, one).get(valencia)?.shape).toBe("rail");
    expect(legalMoves(scenario, trucked, one).find((each) => each.to === valencia)?.legs).toEqual([
      { kind: "rail", to: valencia }
    ]);
  });

  it("counts places as its plan fills them, and keeps units that take no train", () => {
    const trains = createTrains(scenario, start);
    const all = [...regiments].map((id) => start.units[id] as UnitState);
    const [first, second] = all as [UnitState, UnitState];
    expect(trains.boarding(first, valencia)).toBe(station(madrid));
    expect(trains.fitting(all, valencia)).toHaveLength(2);
    trains.take(first, valencia);
    expect(trains.fitting([second], valencia)).toEqual([second]);
    trains.take(second, valencia);
    expect(trains.fitting(all.slice(2), valencia)).toEqual([]);
    const near = territory("castilla-la-mancha");
    trains.take(all[2] as UnitState, near);
    expect(trains.boarding(first, near)).toBeUndefined();
    expect(trains.fitting(all, near)).toEqual(all);
    // Single steps take no trains.
    const steps = createTrains({ ...scenario, rules: { ...scenario.rules, movement: "single-step" } }, start);
    expect(steps.boarding(first, valencia)).toBeUndefined();
  });

  it("still sends one army a port level and keeps the rest home", () => {
    const isles = territory("islas-baleares");
    const port = start.subTerritories["mallorca" as SubTerritoryId] as SubTerritoryState;
    const open: GameState = {
      ...start,
      control: { ...start.control, [isles]: { factionId: republic, kind: "controlled" } },
      subTerritories: {
        ...start.subTerritories,
        ["mallorca" as SubTerritoryId]: { ...port, holder: republic, port: 1 }
      },
      units: Object.fromEntries(
        Object.entries(start.units).filter(([, each]) => each.territoryId !== isles || each.factionId === republic)
      )
    };
    const sailor = (from: string): MoveOrder => {
      const [one] = Object.values(open.units).filter(
        (each) =>
          each.territoryId === territory(from) &&
          each.factionId === republic &&
          railPlaces(scenario, open, [each.id]) === 1
      );
      return {
        factionId: republic,
        from: territory(from),
        kind: "move",
        legs: [{ kind: "sea", to: isles }],
        to: isles,
        unitId: (one as UnitState).id
      };
    };
    const sailing = withRoutes(scenario, open, republic, [sailor("valencia"), sailor("catalunya")]);
    expect(sailing.map((each) => each.from)).toEqual([valencia]);
  });

  it("plans no turn its trains refuse", () => {
    const tight = withStations(withRaised(opening, "infantry-regiment", 5), { madrid: 1 });
    const orders = planMoves({
      factionId: republic,
      memory: {},
      planned: [],
      random: seededRandom(3),
      scenario,
      state: tight
    });
    expect(boardingRefusal(scenario, tight, orders, [])).toBeUndefined();
    expect(
      play(scenario, tight, orders).outcomes.some(
        (outcome) => outcome.kind === "move-held-back" && outcome.reason === "rail-full"
      )
    ).toBe(false);
  });
});
