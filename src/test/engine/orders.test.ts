import { describe, expect, it } from "vitest";
import { initialGameState, resolveTurn } from "../../main/engine/resolution";
import {
  isMoveOrder,
  isUnitOrder,
  type Order,
  type SystemOutcome,
  type TurnOutcome,
  type UnitTypeId
} from "../../main/engine/types";
import { validateSubmission } from "../../main/engine/validation";
import { describeSystemOutcome, isSystemOutcome } from "../../main/presentation/report/system/describe";
import { describeOutcome } from "../../main/presentation/report/describe";
import { faction, move, territory, tiny, unit } from "../support/support";
import { t } from "../../main/i18n";
import "../../main/i18n/en/report";
import "../../main/i18n/en/refusals";

const recruit: Order = {
  factionId: faction("red"),
  kind: "recruit",
  territoryId: territory("westfold"),
  unitTypeId: "foot" as UnitTypeId
};
const replenish: Order = { factionId: faction("red"), kind: "replenish", unitId: unit("red-guard") };

describe("the flat order union", () => {
  it("tells unit orders and moves apart", () => {
    expect(
      [recruit, replenish, move("red", "red-guard", "westfold", "lowlands")].map((order) => [
        isMoveOrder(order),
        isUnitOrder(order)
      ])
    ).toEqual([
      [false, false],
      [false, true],
      [true, true]
    ]);
  });

  it("rejects orders no module handles yet, without disbanding anything", () => {
    const scenario = tiny();
    const state = initialGameState(scenario);
    const result = resolveTurn(scenario, state, [{ factionId: faction("red"), orders: [recruit, replenish] }], 1);
    const rejected = result.outcomes.filter((outcome) => outcome.kind === "rejected-order");
    expect(rejected).toEqual([
      { kind: "rejected-order", order: recruit, refusal: { code: "order-unavailable" } },
      { kind: "rejected-order", order: replenish, refusal: { code: "order-unavailable" } }
    ]);
    expect(Object.keys(result.finalState.units)).toEqual(Object.keys(state.units));
    expect(describeOutcome(scenario, rejected[0]!)).toBe(
      t("report.notCarriedOut", { reason: t("refusals.orderUnavailable") })
    );
    expect(result.submittedOrders).toEqual([recruit, replenish]);
  });

  it("treats a unit with a move and another order as ordered twice", () => {
    const scenario = tiny();
    const orders = [move("red", "red-guard", "westfold", "lowlands"), replenish];
    const result = resolveTurn(scenario, initialGameState(scenario), [{ factionId: faction("red"), orders }], 1);
    expect(
      result.outcomes
        .filter((outcome) => outcome.kind === "invalid-order" || outcome.kind === "rejected-order")
        .map((outcome) => outcome.kind)
    ).toEqual(["invalid-order", "rejected-order"]);
    expect(
      validateSubmission(scenario, initialGameState(scenario), faction("red"), { factionId: faction("red"), orders })
    ).toEqual({ ok: false, refusal: { code: "one-order-per-unit" } });
  });

  it("accepts a one-leg path along the connection and nothing longer, until movement lands", () => {
    const scenario = tiny();
    const state = initialGameState(scenario);
    const step = {
      ...move("red", "red-guard", "westfold", "lowlands"),
      legs: [{ kind: "land" as const, to: territory("lowlands") }]
    };
    const rail = { ...step, legs: [{ kind: "rail" as const, to: territory("lowlands") }] };
    const result = resolveTurn(scenario, state, [{ factionId: faction("red"), orders: [step] }], 1);
    expect(result.outcomes.some((outcome) => outcome.kind === "successful-move")).toBe(true);
    expect(validateSubmission(scenario, state, faction("red"), { factionId: faction("red"), orders: [rail] })).toEqual({
      ok: false,
      refusal: { code: "order-unavailable" }
    });
    expect(
      validateSubmission(scenario, state, faction("red"), { factionId: faction("red"), orders: [recruit] })
    ).toEqual({ ok: false, refusal: { code: "order-unavailable" } });
  });
});

describe("outcomes of the Milestone 3 systems", () => {
  it("recognises every area's outcomes as system outcomes, each with a report line", () => {
    for (const kind of ["weather-rolled", "build-queued", "raid", "general-died", "withdrew", "income"]) {
      expect(isSystemOutcome({ kind } as unknown as TurnOutcome)).toBe(true);
    }
    const income = {
      cut: {},
      cutSubTerritoryIds: [],
      factionId: faction("red"),
      kind: "income",
      paid: {}
    } as SystemOutcome;
    expect(describeSystemOutcome(income, { scenario: tiny() })).toBe(t("report.income", { amount: "nothing" }));
  });

  it("heads a battle with its grade", () => {
    const d20 = {
      attacker: { armies: [], value: 0 },
      defender: { armies: [], value: 0 },
      grade: "stalemate",
      kind: "battle",
      site: { kind: "assault", occupation: { kind: "held" }, territoryId: territory("harbor") }
    } as unknown as TurnOutcome;
    expect(describeOutcome(tiny(), d20)).toBe(t("report.battleFor", { result: "Stalemate", territory: "Harbor" }));
  });
});
