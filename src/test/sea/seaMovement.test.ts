import { describe, expect, it } from "vitest";
import { destinations } from "../../main/engine/actions";
import { estimateBattle } from "../../main/engine/d20/estimate";
import { amphibiousModifiers } from "../../main/engine/movement/hooks";
import { departurePort } from "../../main/engine/movement/network";
import { describeRoute, moveRoutes } from "../../main/engine/movement/routes";
import { initialGameState } from "../../main/engine/resolution";
import { validateMoveOrder } from "../../main/engine/validation";
import type { GameState, MoveLeg, MoveOrder, Scenario, UnitId } from "../../main/engine/types";
import { play, shippedRegistry, spainId } from "../support/support";
import { type Piece, seaBoard, seaWorld, side, zone } from "../support/seaFixture";

const scenario = seaWorld();
const sea = (...places: string[]): MoveLeg[] => places.map((to) => ({ kind: "sea", to: zone(to) }));

function order(unitId: string, faction: string, from: string, legs: readonly MoveLeg[]): MoveOrder {
  return {
    factionId: side(faction),
    from: zone(from),
    kind: "move",
    legs,
    to: legs[legs.length - 1]?.to ?? zone(from),
    unitId: unitId as UnitId
  };
}

const refusalOf = (world: Scenario, state: GameState, move: MoveOrder): string | undefined => {
  const result = validateMoveOrder(world, state, move);
  return result.ok ? undefined : result.refusal.code;
};

const where = (state: GameState, id: string): string | undefined => state.units[id as UnitId]?.territoryId;

describe("ships", () => {
  it("sail out of their own port and from zone to zone, as far as their type's sea moves", () => {
    const state = seaBoard(scenario, [
      ["frigate-1", "blue", "harbor", "frigate"],
      ["gunboat-1", "blue", "harbor", "gunboat"]
    ]);
    const frigate = moveRoutes(scenario, state, side("blue"), zone("harbor"), ["frigate-1" as UnitId]);
    expect([...frigate.keys()]).toEqual(expect.arrayContaining(["east-sea", "mid-sea", "west-sea", "north-sea"]));
    expect(frigate.get(zone("west-sea"))?.shape).toBe("voyage");
    // Three legs reach the west sea; red's port beyond it is closed to blue ships.
    expect(frigate.has(zone("westfold"))).toBe(false);
    const gunboat = moveRoutes(scenario, state, side("blue"), zone("harbor"), ["gunboat-1" as UnitId]);
    expect([...gunboat.keys()]).toEqual(["east-sea"]);
    // An order beyond its sea moves is held back, as an army's is.
    const beyond = play(scenario, state, [order("gunboat-1", "blue", "harbor", sea("east-sea", "mid-sea"))]);
    expect(where(beyond.finalState, "gunboat-1")).toBe("harbor");
    const result = play(scenario, state, [
      order("frigate-1", "blue", "harbor", sea("east-sea", "mid-sea", "west-sea"))
    ]);
    expect(where(result.finalState, "frigate-1")).toBe("west-sea");
  });

  it("keep to the sea: no march ashore, and into a port only of their side or one granting them access", () => {
    const state = seaBoard(scenario, [
      ["frigate-1", "blue", "harbor", "frigate"],
      ["frigate-2", "red", "east-sea", "frigate"]
    ]);
    expect(
      refusalOf(scenario, state, {
        ...order("frigate-1", "blue", "harbor", [{ kind: "land", to: zone("lowlands") }])
      })
    ).toBe("ships-keep-to-the-sea");
    expect(refusalOf(scenario, state, order("frigate-2", "red", "east-sea", sea("harbor")))).toBe("ship-needs-port");
    expect(refusalOf(scenario, state, order("frigate-2", "red", "east-sea", sea("isle")))).toBe("ship-needs-port");
    const allied = {
      ...state,
      diplomacy: {
        treaties: [
          {
            clauses: [{ from: side("blue"), to: side("red"), type: "passage" }],
            endTurn: 10,
            id: "t1",
            parties: [side("blue"), side("red")],
            signedTurn: 1
          }
        ]
      }
    } as unknown as GameState;
    expect(refusalOf(scenario, allied, order("frigate-2", "red", "east-sea", sea("harbor")))).toBeUndefined();
    const home = play(scenario, state, [order("frigate-1", "blue", "harbor", sea("east-sea"))]);
    expect(
      play(scenario, home.finalState, [order("frigate-1", "blue", "east-sea", sea("harbor"))]).finalState.units[
        "frigate-1" as UnitId
      ]?.territoryId
    ).toBe("harbor");
  });

  it("are blocked by a hostile fleet on the way, and sail in to fight one where it stands", () => {
    const state = seaBoard(scenario, [
      ["frigate-1", "blue", "harbor", "frigate"],
      ["gunboat-9", "red", "east-sea", "gunboat"]
    ]);
    expect(refusalOf(scenario, state, order("frigate-1", "blue", "harbor", sea("east-sea", "mid-sea")))).toBe(
      "hostile-fleet-on-the-way"
    );
    expect(refusalOf(scenario, state, order("frigate-1", "blue", "harbor", sea("east-sea")))).toBeUndefined();
  });
});

describe("a fleet out of sight", () => {
  it("holds back the moves it blocks when the turn resolves, and nobody is lost", () => {
    const state = seaBoard(scenario, [
      ["frigate-r", "red", "westfold", "frigate"],
      ["foot-r", "red", "west-sea", "foot"],
      ["gunboat-b", "blue", "mid-sea", "gunboat"]
    ]);
    const through = order("frigate-r", "red", "westfold", sea("west-sea", "mid-sea", "east-sea"));
    const into = order("foot-r", "red", "west-sea", sea("mid-sea"));
    // Red sees the west sea, off its own coast; the middle sea is out of its sight, so both orders stand.
    expect(refusalOf(scenario, state, through)).toBeUndefined();
    expect(refusalOf(scenario, state, into)).toBeUndefined();
    const result = play(scenario, state, [through, into]);
    expect(where(result.finalState, "frigate-r")).toBe("westfold");
    expect(where(result.finalState, "foot-r")).toBe("west-sea");
    const held = result.outcomes.flatMap((outcome) => (outcome.kind === "move-held-back" ? [outcome.reason] : []));
    expect(held).toEqual(["fleet-in-the-way", "fleet-in-the-way"]);
    expect(result.outcomes.some((outcome) => outcome.kind === "invalid-order")).toBe(false);
  });
});

describe("armies at sea", () => {
  it("put to sea from a port their side holds and move one zone a turn", () => {
    const state = seaBoard(scenario, [
      ["foot-1", "red", "westfold", "foot"],
      ["foot-2", "red", "highlands", "foot"]
    ]);
    const offers = moveRoutes(scenario, state, side("red"), zone("westfold"), ["foot-1" as UnitId]);
    expect(offers.get(zone("west-sea"))?.shape).toBe("voyage");
    expect(offers.has(zone("mid-sea"))).toBe(false);
    // Highlands has no sea connection at all; Lowlands touches the west sea but blue holds it and it has no port.
    expect(refusalOf(scenario, state, order("foot-1", "red", "westfold", sea("west-sea", "lowlands")))).toBe(
      "route-shape"
    );
    const out = play(scenario, state, [order("foot-1", "red", "westfold", sea("west-sea"))]);
    expect(where(out.finalState, "foot-1")).toBe("west-sea");
    expect(out.finalState.control[zone("west-sea")]).toBeUndefined();
    // Two zones in one turn is beyond an army's sea moves: it stays put.
    const far = play(scenario, out.finalState, [order("foot-1", "red", "west-sea", sea("mid-sea", "east-sea"))]);
    expect(where(far.finalState, "foot-1")).toBe("west-sea");
  });

  it("need a port to sail from", () => {
    const state = seaBoard(scenario, [["foot-1", "blue", "lowlands", "foot"]]);
    expect(refusalOf(scenario, state, order("foot-1", "blue", "lowlands", sea("west-sea")))).toBe("lane-port-not-held");
  });

  it("may not enter a zone holding a fleet of a side at war with them", () => {
    const state = seaBoard(scenario, [
      ["foot-1", "red", "westfold", "foot"],
      ["gunboat-1", "blue", "west-sea", "gunboat"]
    ]);
    expect(refusalOf(scenario, state, order("foot-1", "red", "westfold", sea("west-sea")))).toBe(
      "hostile-fleet-in-zone"
    );
  });

  it("land from their zone on a coast without a port as an amphibious assault, which their ships there support", () => {
    const state = seaBoard(scenario, [
      ["foot-1", "red", "west-sea", "foot"],
      ["line-1", "red", "west-sea", "ship-of-the-line"],
      ["foot-9", "blue", "lowlands", "foot"]
    ]);
    const landing = moveRoutes(scenario, state, side("red"), zone("west-sea"), ["foot-1" as UnitId]).get(
      zone("lowlands")
    );
    expect(landing).toMatchObject({ sea: { kind: "amphibious" }, shape: "sea", staging: "west-sea" });
    expect(landing?.sea?.departure).toBeUndefined();
    const context = {
      attackerFactionId: side("red"),
      attackerUnitIds: ["foot-1" as UnitId],
      scenario,
      state,
      territoryId: zone("lowlands")
    } as unknown as Parameters<typeof amphibiousModifiers>[0];
    // The fixture's amphibious penalty is -4; a ship of the line cancels 1 of it.
    expect(amphibiousModifiers(context)).toEqual([{ kind: "amphibious", roll: -3 }]);
    const unsupported = seaBoard(scenario, [
      ["foot-1", "red", "west-sea", "foot"],
      ["foot-9", "blue", "lowlands", "foot"]
    ]);
    expect(amphibiousModifiers({ ...context, state: unsupported })).toEqual([{ kind: "amphibious", roll: -4 }]);
    const strong: Scenario = {
      ...scenario,
      unitTypes: scenario.unitTypes.map((type) => (type.kind === "naval" ? { ...type, shoreSupport: 9 } : type))
    };
    const index = { ...scenario.index, unitTypes: new Map(strong.unitTypes.map((type) => [type.id, type])) };
    expect(amphibiousModifiers({ ...context, scenario: { ...strong, index } })).toEqual([]);
    const result = play(scenario, state, [order("foot-1", "red", "west-sea", sea("lowlands"))]);
    expect(result.outcomes.some((outcome) => outcome.kind === "battle")).toBe(true);
  });

  it("count shore support from ships in any zone next to the landing, never from ships in a port", () => {
    // An old port-to-port lane: from Harbor across the narrows to the Isle, with the east sea beside it.
    const context = (pieces: readonly Piece[]): Parameters<typeof amphibiousModifiers>[0] =>
      ({
        attackerFactionId: side("red"),
        attackerUnitIds: ["foot-1" as UnitId],
        scenario,
        state: seaBoard(scenario, [["foot-1", "red", "harbor", "foot"], ["foot-9", "blue", "isle", "foot"], ...pieces]),
        territoryId: zone("isle")
      }) as unknown as Parameters<typeof amphibiousModifiers>[0];
    expect(amphibiousModifiers(context([["line-1", "red", "east-sea", "ship-of-the-line"]]))).toEqual([
      { kind: "amphibious", roll: -3 }
    ]);
    expect(amphibiousModifiers(context([["line-1", "red", "harbor", "ship-of-the-line"]]))).toEqual([
      { kind: "amphibious", roll: -4 }
    ]);
  });

  it("land in a port their side holds", () => {
    const state = seaBoard(scenario, [["foot-1", "red", "west-sea", "foot"]]);
    const result = play(scenario, state, [order("foot-1", "red", "west-sea", sea("westfold"))]);
    expect(where(result.finalState, "foot-1")).toBe("westfold");
  });

  it("are offered to a player like any move, and a ship in port is no defender of its coast", () => {
    const state = seaBoard(scenario, [
      ["frigate-1", "blue", "harbor", "frigate"],
      ["foot-1", "red", "west-sea", "foot"],
      ["foot-2", "red", "lowlands", "foot"],
      ["gunboat-1", "blue", "east-sea", "gunboat"]
    ]);
    const ship = destinations(scenario, state, side("blue"), zone("harbor"), ["frigate-1" as UnitId], []);
    expect(ship.map((destination) => destination.to)).toEqual(expect.arrayContaining(["east-sea", "mid-sea"]));
    const army = destinations(scenario, state, side("red"), zone("west-sea"), ["foot-1" as UnitId], []);
    expect(army.map((destination) => destination.to)).toEqual(expect.arrayContaining(["westfold", "lowlands"]));
    const onShore = estimateBattle(scenario, state, side("red"), ["foot-2" as UnitId], zone("harbor"));
    expect(onShore.defender.armies).toEqual([]);
    const afloat = estimateBattle(scenario, state, side("red"), ["foot-1" as UnitId], zone("east-sea"));
    expect(afloat.defender.armies.map((army) => army.unitId)).toEqual(["gunboat-1"]);
  });
});

describe("a scenario without sea zones", () => {
  it("keeps its direct sea links: a landing from a held port is a one-leg sea route, as before", () => {
    const spain = shippedRegistry().require(spainId).scenario;
    const start = initialGameState(spain);
    const landings = spain.connections
      .filter((connection) => connection.kind === "sea")
      .flatMap(({ between: [a, b] }) =>
        spain.factions.flatMap(({ id }) =>
          departurePort(spain, start, id, a, b) === undefined
            ? []
            : [describeRoute(spain, start, id, a, [{ kind: "sea", to: b }])]
        )
      );
    expect(spain.seaZones).toEqual([]);
    expect(landings.length).toBeGreaterThan(0);
    expect(landings.every((check) => check.ok && check.route.shape === "sea")).toBe(true);
  });
});
