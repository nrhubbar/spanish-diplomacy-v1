// Card air-ground: aircraft never hold or contest ground. A place whose only enemy units are aircraft
// is taken by a ground move as if empty, and the aircraft based on taken ground rebase or are lost.
import { describe, expect, it } from "vitest";
import { hostileIn, threatened } from "../../main/ai/orders/air-mission";
import { planWithdrawals } from "../../main/ai/orders/withdraw";
import type { PlanningContext } from "../../main/ai/orders/planner";
import { destinations } from "../../main/engine/actions/routes";
import { commandChanges } from "../../main/engine/generals/changes";
import { startDraft } from "../../main/engine/phases/draft";
import { seededBattleDice, seededRollStreams } from "../../main/engine/dice";
import { pathSurrenders, withdraw } from "../../main/engine/partition/steps";
import { digIn } from "../../main/engine/works";
import { retreatDestination } from "../../main/engine/retreat";
import { exitGround } from "../../main/engine/partition/paths";
import { withdrawRoutes } from "../../main/engine/partition/paths";
import { heldBy } from "../../main/engine/partition/holders";
import { armiesIn, type Armies } from "../../main/engine/board";
import { resolveFront } from "../../main/engine/d20/front";
import { settleStandingRoles, standingRoleAt } from "../../main/engine/d20/roles";
import { resolveStanding } from "../../main/engine/d20/standing";
import { enemyArmyIn, isFriendlyGround } from "../../main/engine/movement/network";
import { isContested } from "../../main/engine/partition/holders";
import { seededRandom } from "../../main/engine/random";
import { initialGameState } from "../../main/engine/resolution";
import type { GameState, RaisedUnitDefinition, TerritoryId, UnitState, UnitTypeId } from "../../main/engine/types";
import { validateMoveOrder } from "../../main/engine/validation";
import { battlesOf, loadedDice, faction, move, play, spainWithAir, territory, unit } from "../support/support";
import { holdWhole } from "./holdWhole";

const scenario = spainWithAir();
const andalucia = territory("andalucia");
const southGround = ["south-granada-6", "south-lepanto-5", "south-cadiz-33", "south-africa-vanguard"];

/** Andalucia's real start, minus every ground army of both sides there: only the South's Ju52 stays. */
function onlyAircraft(): GameState {
  const start = initialGameState(scenario);
  const gone = [...southGround, "rep-vitoria-8"];
  return { ...start, units: Object.fromEntries(Object.entries(start.units).filter(([id]) => !gone.includes(id))) };
}

function demoralize(state: GameState, id: string): GameState {
  const army = state.units[unit(id)] as UnitState;
  return { ...state, units: { ...state.units, [id]: { ...army, morale: { demoralized: true, quietTurns: 0 } } } };
}

const kinds = (result: ReturnType<typeof play>): readonly string[] => result.outcomes.map((outcome) => outcome.kind);
const battlesInAndalucia = (result: ReturnType<typeof play>) =>
  battlesOf(result).filter((battle) => battle.attacker.armies.some((army) => army.unitId === unit("rep-sevilla-34")));

describe("a place held only by enemy aircraft is taken by a ground move", () => {
  it("is taken by a demoralized army too: aircraft are no one to attack (Andalucia, 1936)", () => {
    const state = demoralize(onlyAircraft(), "rep-sevilla-34");
    expect(state.units[unit("south-ju52-bombers")]?.territoryId).toBe(andalucia);
    expect(isContested(scenario, state, andalucia)).toBe(true);
    const order = move("republic", "rep-sevilla-34", "murcia", "andalucia");
    expect(validateMoveOrder(scenario, state, order)).toEqual({ ok: true });
    const result = play(scenario, state, [order]);
    expect(kinds(result)).toContain("successful-move");
    expect(battlesInAndalucia(result)).toEqual([]);
    expect(result.finalState.control[andalucia]).toEqual({ factionId: faction("republic"), kind: "controlled" });
    expect(isContested(scenario, result.finalState, andalucia)).toBe(false);
  });

  it("is taken whole when the South held all of it", () => {
    const state = holdWhole(scenario, onlyAircraft(), andalucia, faction("south"));
    const result = play(scenario, state, [move("republic", "rep-sevilla-34", "murcia", "andalucia")]);
    expect(battlesInAndalucia(result)).toEqual([]);
    expect(result.finalState.control[andalucia]).toEqual({ factionId: faction("republic"), kind: "controlled" });
  });

  it("an enemy aircraft does not make ground unfriendly, and is no enemy army", () => {
    const state = holdWhole(scenario, onlyAircraft(), andalucia, faction("republic"));
    expect(enemyArmyIn(scenario, state, faction("republic"), andalucia)).toBe(false);
    expect(isFriendlyGround(scenario, state, faction("republic"), andalucia)).toBe(true);
    expect(enemyArmyIn(scenario, initialGameState(scenario), faction("republic"), andalucia)).toBe(true);
  });
});

describe("aircraft make no standing battle and no roles", () => {
  const start = onlyAircraft();
  const here = (extra: readonly string[]): Armies =>
    Object.fromEntries(
      Object.values(start.units)
        .filter((army) => army.territoryId === andalucia || extra.includes(army.id))
        .map((army) => [army.id, { ...army, territoryId: andalucia }])
    );

  it("gives a territory with ground on one side and aircraft on the other no roles", () => {
    const armies = here(["rep-sevilla-34"]);
    expect(
      armiesIn(armies, andalucia)
        .map((army) => army.id)
        .sort()
    ).toEqual(["rep-sevilla-34", "south-ju52-bombers"]);
    expect(settleStandingRoles(scenario, start, armies, undefined, [])).toEqual({});
    expect(standingRoleAt(scenario, { ...start, units: armies }, andalucia)).toBeUndefined();
  });

  it("fights no standing battle when the stored roles name an aircraft's side", () => {
    const armies = here(["rep-sevilla-34"]);
    const roles = { [andalucia]: { attacker: faction("republic"), defender: faction("south") } };
    const input = { scratch: {}, start, weather: undefined };
    const standing = resolveStanding(scenario, input, armies, loadedDice([10]), 0, new Set<TerritoryId>(), roles);
    expect(standing.battles).toEqual([]);
  });

  it("lets a ground entrant walk in past aircraft at the front", () => {
    const armies = { ...here([]), "rep-sevilla-34": { ...(start.units[unit("rep-sevilla-34")] as UnitState) } };
    const order = move("republic", "rep-sevilla-34", "murcia", "andalucia");
    const front = resolveFront(scenario, {
      armies,
      continuing: [order],
      dice: loadedDice([10]),
      firstIndex: 0,
      origins: new Map([[unit("rep-sevilla-34"), territory("murcia")]]),
      scratch: {},
      start,
      weather: undefined
    });
    expect(front.battles).toEqual([]);
    expect(front.arrivals).toEqual([{ kind: "successful-move", order }]);
  });
});

describe("aircraft based on ground that is taken", () => {
  it("fly to the nearest airfield their side holds in range, and say so", () => {
    const state = onlyAircraft();
    const result = play(scenario, state, [move("republic", "rep-sevilla-34", "murcia", "andalucia")]);
    const flew = result.outcomes.filter((outcome) => outcome.kind === "aircraft-rebased");
    expect(flew).toHaveLength(1);
    expect(flew[0]).toMatchObject({ factionId: "south", from: "andalucia", unitId: "south-ju52-bombers" });
    expect(result.finalState.units[unit("south-ju52-bombers")]?.territoryId).toBe((flew[0] as { to: string }).to);
    expect((flew[0] as { to: string }).to).not.toBe("andalucia");
  });

  it("are destroyed on the ground when no airfield of their side is in range", () => {
    const start = onlyAircraft();
    // No other airfield stands anywhere: only the one under Andalucia's Seville.
    const subs = { ...start.subTerritories };
    for (const sub of scenario.subTerritories) {
      if (sub.territoryId !== andalucia && subs[sub.id] !== undefined)
        subs[sub.id] = { ...subs[sub.id]!, buildings: [] };
    }
    const state: GameState = { ...start, subTerritories: subs };
    const result = play(scenario, state, [move("republic", "rep-sevilla-34", "murcia", "andalucia")]);
    expect(result.outcomes).toContainEqual({
      factionId: "south",
      from: "andalucia",
      kind: "aircraft-lost",
      unitId: "south-ju52-bombers"
    });
    expect(result.finalState.units[unit("south-ju52-bombers")]).toBeUndefined();
  });
});

describe("the computer player", () => {
  function context(state: GameState, factionId: string): PlanningContext {
    return { factionId: faction(factionId), memory: {}, planned: [], random: seededRandom(1), scenario, state };
  }

  it("does not withdraw from contested ground whose only enemy units are aircraft", () => {
    // Two Republic armies in Andalucia, one shaken: with enemy troops there it would pull the shaken one out.
    const start = initialGameState(scenario);
    const sevilla = unit("rep-sevilla-34");
    const kept = Object.fromEntries(
      Object.entries(start.units).filter(([id]) => !southGround.includes(id))
    ) as GameState["units"];
    const state = demoralize(
      { ...start, units: { ...kept, [sevilla]: { ...(start.units[sevilla] as UnitState), territoryId: andalucia } } },
      "rep-vitoria-8"
    );
    expect(isContested(scenario, state, andalucia)).toBe(true);
    expect(planWithdrawals(context(state, "republic"))).toEqual([]);
    const withTroops = {
      ...state,
      units: { ...state.units, "south-granada-6": start.units[unit("south-granada-6")] as UnitState }
    } as GameState;
    expect(planWithdrawals(context(withTroops, "republic")).length).toBeGreaterThan(0);
  });
});

/** The South's ground armies in Andalucia are gone; one of its units that can never attack stays, with the Ju52. */
function stranded(kind: "general" | "truck" | "anti-air"): GameState {
  const state = onlyAircraft();
  const republicArmy = initialGameState(scenario).units[unit("rep-vitoria-8")] as UnitState;
  const withRepublic: GameState = { ...state, units: { ...state.units, [unit("rep-vitoria-8")]: republicArmy } };
  if (kind === "general") {
    const yague = unit("south-general-yague");
    return {
      ...withRepublic,
      units: { ...withRepublic.units, [yague]: { ...(withRepublic.units[yague] as UnitState), territoryId: andalucia } }
    };
  }
  const id = unit(`south-${kind}-stray`);
  const definition: RaisedUnitDefinition = {
    factionId: faction("south"),
    fullStrength: 100,
    id,
    type: (kind === "truck" ? "truck-column" : "anti-air-battery") as UnitTypeId
  };
  return {
    ...withRepublic,
    raised: { ...withRepublic.raised, [id]: definition },
    units: {
      ...withRepublic.units,
      [id]: {
        factionId: faction("south"),
        fatigue: 0,
        id,
        morale: { demoralized: false, quietTurns: 0 },
        strength: 100,
        territoryId: andalucia
      }
    }
  };
}

describe("an attacker side that can never attack gives up the role (Andalucia, 1936)", () => {
  for (const kind of ["general", "truck", "anti-air"] as const) {
    it(`ends the contest in two turns when the South keeps only its ${kind}`, () => {
      const state = stranded(kind);
      expect(state.standingRoles?.[andalucia]).toEqual({ attacker: "south", defender: "republic" });
      expect(isContested(scenario, state, andalucia)).toBe(true);
      expect(standingRoleAt(scenario, state, andalucia)).toEqual({ attacker: "republic", defender: "south" });
      const second = play(scenario, play(scenario, state, []).finalState, []).finalState;
      expect(isContested(scenario, second, andalucia)).toBe(false);
      expect(second.control[andalucia]).toEqual({ factionId: faction("republic"), kind: "controlled" });
    });
  }

  it("keeps the role of an attacker whose fighting units are all demoralized (it only fights no battle)", () => {
    let state = initialGameState(scenario);
    for (const id of southGround) state = demoralize(state, id);
    expect(standingRoleAt(scenario, state, andalucia)).toEqual({ attacker: "south", defender: "republic" });
  });

  it("promotes a further attacker that can attack before swapping with the defender", () => {
    const state = stranded("general");
    const roles = {
      [andalucia]: { attacker: faction("south"), defender: faction("republic"), extraAttackers: [faction("north")] }
    };
    const north = {
      ...(state.units[unit("rep-vitoria-8")] as UnitState),
      factionId: faction("north"),
      id: unit("north-argel-27"),
      territoryId: andalucia
    };
    const armies: Armies = { ...state.units, [north.id]: north };
    const settled = settleStandingRoles(scenario, state, armies, roles, []);
    expect(settled[andalucia]).toMatchObject({ attacker: "north", defender: "republic" });
  });

  it("leaves the roles alone when neither side can attack", () => {
    const state = stranded("general");
    const yague = unit("republic-none");
    const republicGeneral = unit("rep-general-miaja");
    const armies: Armies = {
      [unit("south-general-yague")]: state.units[unit("south-general-yague")] as UnitState,
      [republicGeneral]: { ...(initialGameState(scenario).units[republicGeneral] as UnitState), territoryId: andalucia }
    };
    expect(yague).toBeDefined();
    expect(settleStandingRoles(scenario, state, armies, state.standingRoles, [])[andalucia]).toEqual({
      attacker: "south",
      defender: "republic"
    });
  });
});

describe("a general never arrives in contested ground", () => {
  it("a replacement for the South stands in ground it holds whole, not in its contested seat", () => {
    // Andalucia stays contested: a South truck against a lone Republic general, neither able to attack or to take it.
    const base = stranded("truck");
    const miaja = unit("rep-general-miaja");
    const units = Object.fromEntries(Object.entries(base.units).filter(([id]) => id !== "rep-vitoria-8"));
    const state: GameState = {
      ...base,
      generals: {
        ...base.generals,
        [faction("south")]: {
          nextIndex: 2,
          pending: [{ arrivesOnTurn: 1, factionId: faction("south"), generalId: "jose-varela" as never }]
        }
      },
      units: {
        ...units,
        [miaja]: { ...(initialGameState(scenario).units[miaja] as UnitState), territoryId: andalucia }
      }
    };
    const result = play(scenario, state, []);
    expect(isContested(scenario, result.finalState, andalucia)).toBe(true);
    const arrived = result.outcomes.find((outcome) => outcome.kind === "replacement-arrived");
    expect(arrived).toBeDefined();
    const where = (arrived as { territoryId: TerritoryId }).territoryId;
    expect(where).not.toBe(andalucia);
    expect(isContested(scenario, result.finalState, where)).toBe(false);
  });
});

describe("every presence check ignores aircraft", () => {
  it("own aircraft alone are no unit standing there for a lone general marching in", () => {
    // The Republic holds all of Andalucia; the South's general in Murcia has only the South's Ju52 there as "its own".
    const state = holdWhole(scenario, onlyAircraft(), andalucia, faction("republic"));
    const yague = unit("south-general-yague");
    const board: GameState = {
      ...state,
      units: { ...state.units, [yague]: { ...(state.units[yague] as UnitState), territoryId: territory("murcia") } }
    };
    expect(
      destinations(scenario, board, faction("south"), territory("murcia"), [yague], []).map((offer) => offer.to)
    ).not.toContain(andalucia);
  });

  it("works are lost where the holder has only aircraft left", () => {
    const state = holdWhole(scenario, onlyAircraft(), andalucia, faction("south"));
    const flown = state.units[unit("south-ju52-bombers")] as UnitState;
    const held: GameState = { ...state, fortification: { [andalucia]: { factionId: faction("south"), level: 2 } } };
    const works = digIn(scenario, held, { armies: { [flown.id]: flown }, control: held.control }, new Set(), new Set());
    expect(works[andalucia]).toBeUndefined();
  });

  it("a retreat ignores enemy aircraft in the neighbouring ground and does not count own aircraft as friends", () => {
    const state = initialGameState(scenario);
    const ju52 = state.units[unit("south-ju52-bombers")] as UnitState;
    const [neighbour] = withdrawRoutes(scenario, state, faction("republic"), andalucia).map((route) => route.to);
    expect(neighbour).toBeDefined();
    const base = retreatDestination(scenario, state, [], faction("republic"), andalucia);
    const around = retreatDestination(
      scenario,
      state,
      [{ ...ju52, territoryId: base as TerritoryId }],
      faction("republic"),
      andalucia
    );
    expect(around).toBe(base);
  });

  it("the ground a side may leave through is the pockets of its armies, not of its aircraft", () => {
    const state = initialGameState(scenario);
    const flier = { ...(state.units[unit("rep-ni52-fighters")] as UnitState), territoryId: andalucia };
    const without = exitGround(scenario, state, faction("republic"), andalucia);
    const only: GameState = {
      ...state,
      units: {
        ...Object.fromEntries(
          Object.entries(state.units).filter(
            ([, army]) => army.territoryId !== andalucia || army.factionId !== faction("republic")
          )
        ),
        [flier.id]: flier
      }
    };
    expect(exitGround(scenario, only, faction("republic"), andalucia)).toEqual(
      heldBy(scenario, only.subTerritories, andalucia, faction("republic"))
    );
    expect(without.length).toBeGreaterThan(0);
  });
});

describe("the computer player ignores aircraft as presence", () => {
  function context(state: GameState, factionId: string): PlanningContext {
    return { factionId: faction(factionId), memory: {}, planned: [], random: seededRandom(1), scenario, state };
  }

  it("withdraws toward the neighbour with the most own ground, whatever own aircraft stand elsewhere", () => {
    const start = initialGameState(scenario);
    const north = faction("north");
    const aragon = territory("aragon");
    const [near, middle] = [territory("navarra"), territory("la-rioja")];
    // North's armies in Aragon, one of them shaken; its three exits are emptied of North units.
    const exits = new Set<TerritoryId>([near, middle, territory("castilla-y-leon")]);
    const kept = Object.values(start.units).filter(
      (army) => !(army.factionId === north && exits.has(army.territoryId))
    );
    const inAragon = kept.filter((army) => army.factionId === north && army.territoryId === aragon);
    expect(inAragon.length).toBeGreaterThan(1);
    const shaken = inAragon[0] as UnitState;
    const own = Object.values(start.units).find(
      (army) => army.factionId === north && army.territoryId !== aragon && !exits.has(army.territoryId)
    ) as UnitState;
    const air = ["north-fly-1", "north-fly-2"].map((id): UnitState => ({
      factionId: north,
      fatigue: 0,
      id: unit(id),
      morale: { demoralized: false, quietTurns: 0 },
      strength: 100,
      territoryId: near
    }));
    const raised = Object.fromEntries(
      air.map((army) => [
        army.id,
        {
          factionId: north,
          fullStrength: 100,
          id: army.id,
          type: "fighter-squadron" as UnitTypeId
        } satisfies RaisedUnitDefinition
      ])
    );
    const state: GameState = {
      ...start,
      raised: { ...start.raised, ...raised },
      units: {
        ...Object.fromEntries(
          kept.map((army) => [
            army.id,
            army.id === shaken.id ? { ...army, morale: { demoralized: true, quietTurns: 0 } } : army
          ])
        ),
        ...Object.fromEntries(air.map((army) => [army.id, army])),
        [own.id]: { ...own, territoryId: middle }
      }
    };
    const orders = planWithdrawals(context(state, "north"));
    expect(orders.length).toBeGreaterThan(0);
    expect(new Set(orders.map((order) => order.to))).toEqual(new Set([middle]));
  });

  it("does not count own aircraft as a garrison that is threatened", () => {
    const state = initialGameState(scenario);
    const lonely = territory("madrid");
    const neighbour = territory("castilla-y-leon");
    const fliers = ["rep-ni52-fighters", "rep-breguet-bombers"].map((id) => state.units[unit(id)] as UnitState);
    const hostile = { ...(state.units[unit("south-granada-6")] as UnitState), territoryId: neighbour };
    const board: GameState = {
      ...state,
      units: Object.fromEntries([...fliers, hostile].map((army) => [army.id, army]))
    };
    expect(hostileIn(scenario, board, neighbour, faction("republic"))).toBe(1);
    expect(threatened(context(board, "republic"), lonely)).toBe(false);
    const garrisoned: GameState = {
      ...board,
      units: {
        ...board.units,
        [unit("rep-wad-ras-1")]: { ...(state.units[unit("rep-wad-ras-1")] as UnitState), territoryId: lonely }
      }
    };
    expect(threatened(context(garrisoned, "republic"), lonely)).toBe(true);
  });

  it("counts no enemy where only aircraft stand", () => {
    const state = onlyAircraft();
    expect(hostileIn(scenario, state, andalucia, faction("republic"))).toBe(0);
  });
});

describe("the ground steps' own presence checks, called on a board that still has aircraft", () => {
  const murcia = territory("murcia");
  const jaen = "jaen" as never;

  it("a withdrawal into ground where only an enemy aircraft stands goes where it was ordered", () => {
    const base = initialGameState(scenario);
    const army = { ...(base.units[unit("rep-sevilla-34")] as UnitState), territoryId: andalucia };
    const start: GameState = { ...base, units: { ...base.units, [army.id]: army } };
    const ju52 = { ...(start.units[unit("south-ju52-bombers")] as UnitState), territoryId: murcia };
    // A friend in Castilla-La Mancha would make it the fall-back if Murcia were thought blocked.
    const friend = {
      ...(start.units[unit("rep-castilla-3")] as UnitState),
      territoryId: territory("castilla-la-mancha")
    };
    const armies: Armies = { [army.id]: army, [ju52.id]: ju52, [friend.id]: friend };
    const order = {
      factionId: faction("republic"),
      from: andalucia,
      kind: "withdraw" as const,
      to: murcia,
      unitId: army.id
    };
    const result = withdraw(scenario, start, armies, [order]);
    expect(result.armies[army.id]?.territoryId).toBe(murcia);
    expect(result.events).toEqual([{ kind: "withdrew", order }]);
  });

  it("a surrender with no path out is reported although an enemy aircraft stands in the only exit", () => {
    const start = initialGameState(scenario);
    // The Republic holds only Jaen in Andalucia, which has a way to Castilla-La Mancha but none to Murcia.
    const subs = { ...start.subTerritories };
    for (const id of ["malaga", "jaen", "almeria"])
      subs[id as never] = { ...subs[id as never]!, holder: faction(id === "jaen" ? "republic" : "south") };
    const board: GameState = {
      ...start,
      control: {
        ...start.control,
        [territory("castilla-la-mancha")]: { factionId: faction("south"), kind: "controlled" }
      },
      subTerritories: subs
    };
    const army = board.units[unit("rep-vitoria-8")] as UnitState;
    const ju52 = { ...(board.units[unit("south-ju52-bombers")] as UnitState), territoryId: murcia };
    expect(jaen).toBeDefined();
    const settled = [
      {
        kind: "surrendered" as const,
        leaving: { from: andalucia, kind: "retreat" as const, report: { battleIndex: 0 }, unitId: army.id },
        men: army.strength
      }
    ];
    const events = pathSurrenders(scenario, board, { [army.id]: army, [ju52.id]: ju52 }, settled);
    expect(events).toEqual([
      { factionId: faction("republic"), from: andalucia, kind: "path-surrender", men: army.strength, unitId: army.id }
    ]);
  });

  it("a general is not alone for an enemy aircraft standing with him", () => {
    const start = initialGameState(scenario);
    const madrid = territory("madrid");
    const miaja = unit("rep-general-miaja");
    const units = Object.fromEntries(
      Object.entries(start.units).filter(
        ([id, army]) => !(army.territoryId === madrid && army.factionId === faction("republic") && id !== miaja)
      )
    );
    const ju52 = { ...(start.units[unit("south-ju52-bombers")] as UnitState), territoryId: madrid };
    const board: GameState = { ...start, units: { ...units, [ju52.id]: ju52 } };
    const deadly = {
      ...scenario,
      generalRules: { ...(scenario.generalRules as NonNullable<typeof scenario.generalRules>), deathRoll: 20 }
    };
    const draft = startDraft({
      dice: seededBattleDice(1, 1),
      scenario: deadly,
      start: board,
      streams: seededRollStreams(1, 1),
      submissions: []
    });
    const after = commandChanges(draft);
    expect(after.armies[miaja]?.territoryId).toBe(madrid);
    expect(after.events.filter((event) => event.kind === "general-died")).toEqual([]);
  });
});
