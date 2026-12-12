import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { priceConstantsOf } from "../../main/engine/economy/pricing";
import { loadRules } from "../../main/scenarios/loader";

describe("a scenario's pricing block", () => {
  const path = "src/scenarios/spanish-civil-war-1936/scenario.json";
  const document = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;

  it("reaches the loaded scenario, and is absent when the file has none", () => {
    expect(loadRules({ scenarioDocument: document, scenarioPath: path }).scenario.pricing).toBeUndefined();
    const { scenario } = loadRules({
      scenarioDocument: { ...document, pricing: { groundTurns: 9 } },
      scenarioPath: path
    });
    expect(scenario.pricing).toEqual({ groundTurns: 9 });
    expect(priceConstantsOf(scenario).groundTurns).toBe(9);
  });
});
