import { describe, expect, it } from "vitest";
import { ordersFor, outcomesFor, viewFor } from "../../main/engine/visibility";
import type { MoveOrder, TurnOutcome, UnitId } from "../../main/engine/types";
import { play } from "../support/support";
import { seaBoard, seaWorld, side, zone } from "../support/seaFixture";

const scenario = seaWorld();

describe("sight at sea", () => {
  const state = seaBoard(scenario, [
    ["frigate-r", "red", "north-sea", "frigate"],
    ["gunboat-r", "red", "east-sea", "gunboat"],
    ["frigate-b", "blue", "mid-sea", "frigate"]
  ]);
  const unitsSeenBy = (viewer: string | undefined): readonly string[] =>
    Object.keys(viewFor(scenario, state, viewer === undefined ? undefined : side(viewer)).units).sort();

  it("shows a side its own ships, and others' only in a zone it stands in or whose coast it holds", () => {
    // Blue holds Harbor, on the east sea; the north sea touches no blue coast and holds no blue ship.
    expect(unitsSeenBy("blue")).toEqual(["frigate-b", "gunboat-r"]);
    // Red holds Westfold, on the west sea only: blue's frigate in the middle sea is out of its sight.
    expect(unitsSeenBy("red")).toEqual(["frigate-r", "gunboat-r"]);
    // A board several local players share shows the whole sea, as it shows every army on land.
    expect(unitsSeenBy(undefined)).toEqual(["frigate-b", "frigate-r", "gunboat-r"]);
  });

  it("hides another side's moves and battles in zones the viewer does not see", () => {
    const voyage: MoveOrder = {
      factionId: side("red"),
      from: zone("north-sea"),
      kind: "move",
      legs: [{ kind: "sea", to: zone("mid-sea") }],
      to: zone("mid-sea"),
      unitId: "frigate-r" as UnitId
    };
    const away = seaBoard(scenario, [
      ["frigate-r", "red", "north-sea", "frigate"],
      ["frigate-b", "blue", "east-sea", "frigate"]
    ]);
    const result = play(scenario, away, [voyage]);
    const told = (viewer: string): readonly string[] =>
      outcomesFor(scenario, result.finalState, result.outcomes, side(viewer)).map((outcome) => outcome.kind);
    expect(told("red")).toContain("reinforcement-arrived");
    expect(told("blue")).not.toContain("reinforcement-arrived");
    expect(ordersFor(scenario, result.finalState, [voyage], side("blue"))).toEqual([]);
    expect(ordersFor(scenario, result.finalState, [voyage], side("red"))).toEqual([voyage]);
  });

  it("never tells where a ship went beyond the viewer's sight, though it sailed from a zone in sight", () => {
    // Blue sees the east sea from Harbor, but not the middle sea the gunboat sails on to.
    const leaving: MoveOrder = {
      factionId: side("red"),
      from: zone("east-sea"),
      kind: "move",
      legs: [{ kind: "sea", to: zone("mid-sea") }],
      to: zone("mid-sea"),
      unitId: "gunboat-r" as UnitId
    };
    const start = seaBoard(scenario, [["gunboat-r", "red", "east-sea", "gunboat"]]);
    const result = play(scenario, start, [leaving]);
    const blue = side("blue");
    expect(
      outcomesFor(scenario, result.finalState, result.outcomes, blue).map((outcome) => outcome.kind)
    ).not.toContain("reinforcement-arrived");
    expect(ordersFor(scenario, result.finalState, [leaving], blue)).toEqual([]);
    expect(Object.keys(viewFor(scenario, result.finalState, blue).units)).not.toContain("gunboat-r");
  });

  it("shows a battle at sea to the sides in it, and to a board the local players share", () => {
    const fleets = seaBoard(scenario, [
      ["frigate-r", "red", "north-sea", "frigate"],
      ["frigate-b", "blue", "mid-sea", "frigate"]
    ]);
    const attack: MoveOrder = {
      factionId: side("red"),
      from: zone("north-sea"),
      kind: "move",
      legs: [{ kind: "sea", to: zone("mid-sea") }],
      to: zone("mid-sea"),
      unitId: "frigate-r" as UnitId
    };
    const result = play(scenario, fleets, [attack]);
    const battles = (viewer: string | undefined): number =>
      outcomesFor(scenario, result.finalState, result.outcomes, viewer === undefined ? undefined : side(viewer)).filter(
        (outcome) => outcome.kind === "battle"
      ).length;
    expect(battles("blue")).toBe(1);
    expect(battles("red")).toBe(1);
    expect(battles(undefined)).toBe(1);
  });

  it("hides what befalls a unit in a zone out of sight, as well as where it went", () => {
    const fatigue: TurnOutcome = {
      demoralized: false,
      factionId: side("red"),
      fatigue: 1,
      kind: "fatigue",
      unitId: "frigate-r" as UnitId
    };
    const seen = (viewer: string): number => outcomesFor(scenario, state, [fatigue], side(viewer)).length;
    expect(seen("red")).toBe(1);
    expect(seen("blue")).toBe(0);
  });
});
