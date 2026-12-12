// The case for war on a side's card: what the viewer may do, and what the other side is doing.
import { describe, expect, it } from "vitest";
import { requestCase } from "../../../main/engine/diplomacy/consent";
import type { ConsentRules, GameState } from "../../../main/engine/types";
import { t } from "../../../main/i18n";
import { warCaseLine } from "../../../main/presentation/screens/diplomacy/warCase";
import { diplomacyOf, funds, north, republic, start, withDiplomacy, world } from "../../diplomacy/fixture";

const consent: ConsentRules = { cost: { [funds]: 2 }, turns: 2 };
const scenario = world({ consent });
const board = start(scenario);
const withCases = (state: GameState, cases: NonNullable<ReturnType<typeof diplomacyOf>["cases"]>): GameState =>
  withDiplomacy(state, { ...diplomacyOf(state), cases });
const queue = (state: GameState, drop: boolean): GameState => {
  const result = requestCase(scenario, state, republic, north, drop, false);
  if (!result.ok) throw new Error(result.refusal.code);
  return result.state;
};

describe("the case for war on a side's card", () => {
  it("is absent without the rule, on one's own card, and for an onlooker", () => {
    expect(warCaseLine(world(), start(world()), republic, north)).toBeUndefined();
    expect(warCaseLine(scenario, board, republic, republic)).toBeUndefined();
    expect(warCaseLine(scenario, board, undefined, north)).toBeUndefined();
  });

  it("offers to begin a case where there is none, with its turns and price", () => {
    const line = warCaseLine(scenario, board, republic, north);
    expect(line?.action?.request).toEqual({ against: north, kind: "war-case" });
    expect(line?.action?.label).toBe(t("diplomacyScreen.case.begin"));
  });

  it("offers to drop a case being made or made, and to take back a queued request", () => {
    const making = warCaseLine(
      scenario,
      withCases(board, [{ against: north, by: republic, made: 1 }]),
      republic,
      north
    );
    expect(making?.action?.request).toEqual({ against: north, drop: true, kind: "war-case" });
    const made = warCaseLine(scenario, withCases(board, [{ against: north, by: republic, made: 2 }]), republic, north);
    expect(made?.action?.request).toEqual({ against: north, drop: true, kind: "war-case" });
    expect(made?.text).not.toBe(making?.text);
    expect(warCaseLine(scenario, queue(board, false), republic, north)?.action?.request).toEqual({
      against: north,
      kind: "war-case",
      undo: true
    });
    expect(warCaseLine(scenario, queue(board, true), republic, north)?.action?.request).toEqual({
      against: north,
      drop: true,
      kind: "war-case",
      undo: true
    });
  });

  it("offers nothing at war, or once the other side has fought the viewer or a partner", () => {
    const atWar = withDiplomacy(board, { ...diplomacyOf(board), wars: [[north, republic]] });
    expect(warCaseLine(scenario, atWar, republic, north)?.action).toBeUndefined();
    expect(warCaseLine(scenario, { ...board, fought: [[republic, north]] }, republic, north)?.action).toBeUndefined();
    const partner = withCases(board, [{ against: north, by: republic, cause: "ally", made: 2 }]);
    expect(warCaseLine(scenario, partner, republic, north)?.action).toBeUndefined();
  });

  it("tells the viewer of a case the other side makes against it", () => {
    const making = withCases(board, [{ against: republic, by: north, made: 1 }]);
    expect(warCaseLine(scenario, making, republic, north)?.theirs).toBeDefined();
    const made = withCases(board, [{ against: republic, by: north, made: 2 }]);
    expect(warCaseLine(scenario, made, republic, north)?.theirs).not.toBe(
      warCaseLine(scenario, making, republic, north)?.theirs
    );
    expect(warCaseLine(scenario, board, republic, north)?.theirs).toBeUndefined();
  });
});
