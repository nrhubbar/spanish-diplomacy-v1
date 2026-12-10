import { describe, expect, it } from "vitest";
import { upkeepProblem } from "../../../main/engine/economy/upkeep";
import { initialGameState } from "../../../main/engine/resolution";
import type { DisbandOrder, GameState, RecruitOrder, Resources, UnitTypeId } from "../../../main/engine/types";
import {
  digIn,
  placeCursor,
  type PlanningSession,
  planOrders,
  removeEntries,
  replenishHere,
  withCursor,
  withOrders,
  withPlan
} from "../../../main/state/planning";
import { emptyDraft } from "../../../main/state/session";
import { faction, spain, spainId, territory, testGame } from "../../support/support";
import { pinned } from "../../support/pinned";

const scenario = pinned(spain());
const republic = faction("republic");
const madrid = territory("madrid");

function planning(state: GameState): PlanningSession {
  return {
    draft: emptyDraft,
    factionId: republic,
    game: { assignments: {}, history: [], ready: [], scenarioId: spainId, gameId: testGame, state },
    phase: "planning"
  };
}

describe("Remove keeps the plan payable (review of the orders workstream)", () => {
  it("drops a Recruit that only a removed Disband's saved upkeep paid for", () => {
    const start = initialGameState(scenario);
    const militia = Object.values(start.units).find(
      (unit) => unit.factionId === republic && scenario.index.units.get(unit.id)?.type === "militia-column"
    )!;
    const disband: DisbandOrder = { factionId: republic, kind: "disband", unitId: militia.id };
    const recruit: RecruitOrder = {
      factionId: republic,
      kind: "recruit",
      territoryId: territory("catalunya"),
      unitTypeId: "infantry-regiment" as UnitTypeId
    };
    // No income, and only as much Manpower as makes the Recruit fit with the Disband and not without it.
    const broke = (manpower: number): GameState => ({
      ...start,
      subTerritories: {},
      treasuries: { ...start.treasuries, [republic]: { funds: 99, manpower } as Resources }
    });
    const tight = Array.from({ length: 400 }, (_, index) => broke(index / 2)).find(
      (state) =>
        upkeepProblem(scenario, state, republic, [recruit]) !== undefined &&
        upkeepProblem(scenario, state, republic, [disband, recruit]) === undefined
    );
    expect(tight).toBeDefined();
    const session = planning(tight!);
    const both = withPlan(session, withOrders(session.draft.plan, [disband, recruit]), session.draft.cursor);
    const keys = both.draft.plan.entries.map((entry) => entry.key);
    expect(planOrders(removeEntries(scenario, both, [keys[0]!]).draft.plan)).toEqual([]);
    // Taking the Recruit back instead leaves the Disband alone.
    expect(planOrders(removeEntries(scenario, both, [keys[1]!]).draft.plan)).toEqual([disband]);
  });

  it("does nothing, and says nothing, for Replenish or Dig in with no units chosen", () => {
    const session = withCursor(planning(initialGameState(scenario)), placeCursor(madrid, []));
    expect(replenishHere(scenario, session)).toBe(session);
    expect(digIn(scenario, session, [])).toBe(session);
  });
});
