import { describe, expect, it } from "vitest";
import { generateComputerSubmission } from "../../main/ai/computerPlayer";
import type { PlanningContext } from "../../main/ai/orders/planner";
import { planSeaMoves, planShips } from "../../main/ai/orders/sea";
import { seededRandom } from "../../main/engine/random";
import { resolveTurn } from "../../main/engine/resolution";
import type { GameState, MoveOrder, Scenario, UnitId } from "../../main/engine/types";
import { validateSubmission } from "../../main/engine/validation";
import { viewFor } from "../../main/engine/visibility";
import { seaBoard, seaWorld, side, type Piece, zone } from "../support/seaFixture";
import { shippedRegistry, spainId } from "../support/support";

const scenario = seaWorld();

/** A tie-break source that fails the test if a sea planner draws from it. */
const noDraws = {
  next: (): number => {
    throw new Error("The sea planners must not draw from the tie-break source.");
  }
} as unknown as PlanningContext["random"];

function contextFor(world: Scenario, state: GameState, faction: string): PlanningContext {
  const factionId = side(faction);
  return {
    factionId,
    memory: {},
    planned: [],
    random: noDraws,
    scenario: world,
    state: viewFor(world, state, factionId)
  };
}

/** Where each unit the plan moves goes. */
function destinations(orders: readonly MoveOrder[]): Readonly<Record<string, string>> {
  return Object.fromEntries(orders.map((order) => [order.unitId, order.to]));
}

const moves = (pieces: readonly Piece[], faction: string): Readonly<Record<string, string>> =>
  destinations(planSeaMoves(contextFor(scenario, seaBoard(scenario, pieces), faction)));

describe("the computer at sea", () => {
  it("raises ships where it holds a shipyard", () => {
    const state = seaBoard(scenario, [["gunboat-r", "red", "east-sea", "gunboat"]]);
    const orders = planShips(contextFor(scenario, state, "blue"));
    expect(orders.length).toBeGreaterThan(0);
    expect(orders.every((order) => order.territoryId === "harbor")).toBe(true);
    expect(orders.every((order) => scenario.index.unitTypes.get(order.unitTypeId)?.kind === "naval")).toBe(true);
    // Red's only port has no Dockyard: it raises Gunboats or nothing.
    const red = planShips(contextFor(scenario, state, "red"));
    expect(red.every((order) => order.unitTypeId === "gunboat")).toBe(true);
  });

  it("sails out to fight a weaker fleet it sees, and leaves a stronger one alone", () => {
    expect(
      moves(
        [
          ["line-b", "blue", "harbor", "ship-of-the-line"],
          ["gunboat-r", "red", "east-sea", "gunboat"]
        ],
        "blue"
      )
    ).toEqual({ "line-b": "east-sea" });
    expect(
      moves(
        [
          ["gunboat-b", "blue", "harbor", "gunboat"],
          ["line-r", "red", "east-sea", "ship-of-the-line"]
        ],
        "blue"
      )
    ).toEqual({});
  });

  it("attacks armies at sea, and escorts its own", () => {
    expect(
      moves(
        [
          ["frigate-b", "blue", "harbor", "frigate"],
          ["foot-r", "red", "east-sea", "foot"]
        ],
        "blue"
      )
    ).toEqual({ "frigate-b": "east-sea" });
    expect(
      moves(
        [
          ["frigate-r", "red", "westfold", "frigate"],
          ["foot-r", "red", "mid-sea", "foot"]
        ],
        "red"
      )
      // The army, with nothing to land on, heads home; the frigate meets it where it will be.
    ).toEqual({ "foot-r": "west-sea", "frigate-r": "west-sea" });
  });

  it("blocks a rival coast, and puts an idle army to sea beside the fleet", () => {
    expect(
      moves(
        [
          ["frigate-r", "red", "westfold", "frigate"],
          ["foot-1", "red", "westfold", "foot"],
          ["foot-2", "red", "westfold", "foot"]
        ],
        "red"
      )
    ).toEqual({ "foot-1": "west-sea", "frigate-r": "west-sea" });
    // Never the last army of a place.
    expect(
      moves(
        [
          ["frigate-r", "red", "westfold", "frigate"],
          ["foot-1", "red", "westfold", "foot"]
        ],
        "red"
      )
    ).toEqual({ "frigate-r": "west-sea" });
  });

  it("gives no second order to a ship another planner already moves", () => {
    const state = seaBoard(scenario, [
      ["frigate-b", "blue", "harbor", "frigate"],
      ["foot-r", "red", "east-sea", "foot"]
    ]);
    const held: MoveOrder = {
      factionId: side("blue"),
      from: zone("harbor"),
      kind: "move",
      to: zone("harbor"),
      unitId: "frigate-b" as UnitId
    };
    expect(destinations(planSeaMoves({ ...contextFor(scenario, state, "blue"), planned: [held] }))).toEqual({});
  });

  it("brings an army at sea with nothing to do home over a few turns, never leaving it adrift", () => {
    let state = seaBoard(scenario, [["foot-r", "red", "mid-sea", "foot"]]);
    const trail: string[] = [];
    for (let turn = 1; turn <= 3; turn++) {
      const orders = planSeaMoves(contextFor(scenario, state, "red"));
      const submission = { factionId: side("red"), orders };
      expect(validateSubmission(scenario, state, side("red"), submission)).toEqual({ ok: true });
      state = resolveTurn(scenario, state, [submission], turn).finalState;
      trail.push(state.units["foot-r" as UnitId]?.territoryId ?? "gone");
    }
    // Off its own coast first, then ashore at home, where it stays.
    expect(trail).toEqual(["west-sea", "westfold", "westfold"]);
  });

  it("lands an army at sea on a rival coast through the move planner, and every order it gives is valid", () => {
    const state = seaBoard(scenario, [
      ["foot-1", "red", "west-sea", "foot"],
      ["frigate-r", "red", "west-sea", "frigate"],
      ["foot-9", "red", "westfold", "foot"]
    ]);
    const submission = generateComputerSubmission(scenario, state, side("red"), seededRandom(1));
    const landing = submission.orders.find((order) => order.kind === "move" && order.unitId === "foot-1");
    expect(landing?.kind === "move" ? landing.to : undefined).toBe("lowlands");
    expect(validateSubmission(scenario, state, side("red"), submission)).toEqual({ ok: true });
    // The frigate stays to cover the landing's zone: nothing scores better.
    expect(submission.orders.some((order) => order.kind === "move" && order.unitId === "frigate-r")).toBe(false);
  });

  it("plans nothing at sea, and draws nothing, in a scenario without sea zones", () => {
    const spain = shippedRegistry().require(spainId).scenario;
    const start = seaBoard(spain, []);
    expect(planSeaMoves(contextFor(spain, start, spain.factions[0]?.id ?? ""))).toEqual([]);
    expect(planShips(contextFor(spain, start, spain.factions[0]?.id ?? ""))).toEqual([]);
  });

  it("plays a few turns of a war at sea, both sides computer players, every order valid", () => {
    let state = seaBoard(scenario, [
      ["frigate-r", "red", "westfold", "frigate"],
      ["foot-r1", "red", "westfold", "foot"],
      ["foot-r2", "red", "westfold", "foot"],
      ["foot-r3", "red", "highlands", "foot"],
      ["line-b", "blue", "harbor", "ship-of-the-line"],
      ["foot-b1", "blue", "harbor", "foot"],
      ["foot-b2", "blue", "lowlands", "foot"]
    ]);
    const kinds = new Set<string>();
    for (let turn = 1; turn <= 6; turn++) {
      const submissions = ["red", "blue"].map((faction) =>
        generateComputerSubmission(scenario, state, side(faction), seededRandom(turn))
      );
      for (const submission of submissions)
        expect(validateSubmission(scenario, state, submission.factionId, submission)).toEqual({ ok: true });
      const result = resolveTurn(scenario, state, submissions, turn);
      for (const outcome of result.outcomes) kinds.add(outcome.kind);
      state = result.finalState;
    }
    expect(kinds).not.toContain("invalid-order");
  });
});
