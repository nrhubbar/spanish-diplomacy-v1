// The units told to dig in this turn, kept out of Still to do, forgotten with the turn.
import { describe, expect, it } from "vitest";
import type { UnitId } from "../../main/engine/types";
import {
  beginPlanning,
  digInUnits,
  endTurn,
  exitGame,
  removeFromPlan,
  startGame,
  startNextTurn
} from "../../main/state/gameActions";
import { standingSlice } from "../../main/state/standingSlice";
import { timeRanOut } from "../../main/state/timeout";

const reduce = standingSlice.reducer;
const a = "a" as UnitId;
const b = "b" as UnitId;

describe("the units told to dig in", () => {
  it("adds each unit once, and starts empty with every turn, player and game", () => {
    const once = reduce(undefined, digInUnits({ unitIds: [a, b] }));
    expect(reduce(once, digInUnits({ unitIds: [b] })).dugIn).toEqual([a, b]);
    for (const action of [beginPlanning(), endTurn(), exitGame(), startGame(), startNextTurn(), timeRanOut()]) {
      expect(reduce(once, action).dugIn).toEqual([]);
    }
  });

  it("forgets a unit whose later order is removed, so it is still to do again", () => {
    const once = reduce(undefined, digInUnits({ unitIds: [a, b] }));
    expect(reduce(once, removeFromPlan(["unit:a", "recruit:madrid:0"])).dugIn).toEqual([b]);
    expect(reduce(once, removeFromPlan(["recruit:madrid:0"]))).toBe(once);
  });
});
