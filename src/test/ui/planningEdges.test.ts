import { describe, expect, it } from "vitest";
import { initialGameState } from "../../main/engine/resolution";
import type { GameState, ReplenishOrder, UnitTypeId } from "../../main/engine/types";
import {
  basketCost,
  emptyPlan,
  type PlanningSession,
  planFromOrders,
  planOrders,
  recruitQuantity,
  removeKeys,
  setRecruitQuantity,
  unitKey,
  withOrders
} from "../../main/state/planning";
import { type Draft, emptyDraft } from "../../main/state/session";
import { faction, spain, spainId, territory, unit, testGame, told } from "../support/support";
import { draftOf, type DraftShape, shapeOf, toDraft } from "../support/drafts";
import { t } from "../../main/i18n";
import "../../main/i18n/en/refusals";

const republic = faction("republic");
const type = (id: string): UnitTypeId => id as UnitTypeId;
const catalunya = territory("catalunya");

function planning(state: GameState, shape: DraftShape | Draft = emptyDraft): PlanningSession {
  const draft = toDraft(shape);
  return {
    draft,
    factionId: republic,
    game: { assignments: {}, history: [], ready: [], scenarioId: spainId, gameId: testGame, state },
    phase: "planning"
  };
}

const replenish = (unitId: string): ReplenishOrder => ({
  factionId: republic,
  kind: "replenish",
  unitId: unit(unitId)
});

describe("the Recruit basket's edges", () => {
  const scenario = spain();
  const state = initialGameState(scenario);

  it("ignores an unknown type and floors the quantity at zero", () => {
    const session = planning(state);
    expect(setRecruitQuantity(scenario, session, catalunya, type("no-such-type"), 2)).toBe(session);
    const two = setRecruitQuantity(scenario, session, catalunya, type("militia-column"), 2.7);
    expect(recruitQuantity(two.draft.plan, catalunya, type("militia-column"))).toBe(2);
    const none = setRecruitQuantity(scenario, two, catalunya, type("militia-column"), -3);
    expect(recruitQuantity(none.draft.plan, catalunya, type("militia-column"))).toBe(0);
    expect(shapeOf(none).recruits).toEqual([]);
  });

  it("clears earlier feedback once a quantity is accepted", () => {
    const refused = setRecruitQuantity(scenario, planning(state), catalunya, type("colonial-veterans"), 1);
    expect(told(scenario, refused.draft.feedback)).toMatch(/Not raised/u);
    expect(setRecruitQuantity(scenario, refused, catalunya, type("militia-column"), 1).draft.feedback).toBeUndefined();
  });

  it("refuses a recruit where the scenario has no recruitment", () => {
    const noRecruiting = { ...scenario };
    delete (noRecruiting as { recruitment?: unknown }).recruitment;
    expect(
      told(
        scenario,
        setRecruitQuantity(noRecruiting, planning(state), catalunya, type("militia-column"), 1).draft.feedback
      )
    ).toBe(t("refusals.recruitingUnavailable"));
  });

  it("costs recruits of unknown types and replenishments of missing units as nothing", () => {
    const draft = draftOf({
      recruits: [
        { factionId: republic, kind: "recruit" as const, territoryId: catalunya, unitTypeId: type("no-such-type") }
      ],
      replenishments: [replenish("no-such-unit")]
    });
    expect(basketCost(scenario, planning(state, draft))).toEqual({});
  });

  it("lists every order the plan submits, in the order given", () => {
    const build = { buildingId: "barracks", factionId: republic, kind: "build", subTerritoryId: "lleida" } as never;
    const recruit = {
      factionId: republic,
      kind: "recruit" as const,
      territoryId: catalunya,
      unitTypeId: type("militia-column")
    };
    expect(
      planOrders(withOrders(emptyPlan, [replenish("rep-wad-ras-1"), recruit, build])).map((order) => order.kind)
    ).toEqual(["replenish", "recruit", "build"]);
    expect(
      planOrders(withOrders(emptyPlan, [build, replenish("rep-wad-ras-1"), recruit])).map((order) => order.kind)
    ).toEqual(["build", "replenish", "recruit"]);
    expect(planOrders(emptyPlan)).toEqual([]);
  });

  it("drops only the orders of the units named", () => {
    expect(removeKeys(emptyPlan, [unitKey(unit("rep-wad-ras-1"))])).toBe(emptyPlan);
    const recruits = [
      { factionId: republic, kind: "recruit" as const, territoryId: catalunya, unitTypeId: type("militia-column") }
    ];
    const plan = planFromOrders([replenish("rep-wad-ras-1"), ...recruits, replenish("rep-covadonga-4")]);
    expect(planOrders(removeKeys(plan, [unitKey(unit("rep-wad-ras-1"))]))).toEqual([
      ...recruits,
      replenish("rep-covadonga-4")
    ]);
  });
});
