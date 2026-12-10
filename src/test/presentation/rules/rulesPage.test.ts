import { describe, expect, it } from "vitest";
import type { ScenarioId } from "../../../main/engine/types";
import { rulesLines, rulesTitle } from "../../../main/presentation/rules/rulesPage";
import { shippedRegistry, spain } from "../../support/support";

describe("the Rules page (U-27)", () => {
  it("says the six rules once, with the scenario's own numbers", () => {
    expect(rulesTitle()).toBe("Rules");
    expect(rulesLines(spain())).toEqual([
      "Attack against defence gives the odds. One roll of the die decides.",
      "Units attacking one territory fight together.",
      "Digging in adds +2 to the defence roll each turn, up to +6. A unit that moves loses it.",
      "Each attack tires a unit. At fatigue 2 it rolls −2, and at fatigue 3 it is demoralized.",
      "A demoralized unit fights at 50% strength and cannot attack. One turn's rest restores it.",
      "A unit with no order digs in."
    ]);
  });

  it("reads right for an era without aircraft, lorries or railways", () => {
    const europe = shippedRegistry().require("third-coalition-1805" as ScenarioId).scenario;
    const lines = rulesLines(europe);
    expect(lines).toHaveLength(6);
    for (const line of lines) {
      expect(line).not.toMatch(/[{}]|aircraft|\bair\b|truck|lorr|motor|rail|train|trench/iu);
      expect(line.split(/\s+/u).length, line).toBeLessThanOrEqual(20);
    }
  });
});
