import { describe, expect, it } from "vitest";
import { battleStreamTag, rollStream, rollStreamTags, seededRollStreams } from "../../../main/engine/dice";
import { builtInModuleRegistry, createModuleRegistry, type RuleModule, turnSteps } from "../../../main/engine/modules";
import type { Phase } from "../../../main/engine/phases/draft";
import { deriveSeed, seededRandom } from "../../../main/engine/random";
import { initialGameState, resolveTurn } from "../../../main/engine/resolution";
import { builtInModules, ruleAreas, type SystemOutcome } from "../../../main/engine/types";
import { loadPackage, PackageValidationError } from "../../../main/scenarios/loader";
import { createScenarioRegistry } from "../../../main/scenarios/registry";
import { modularMap, modularScenario } from "../../support/modularFixture";
import { faction, move, tiny } from "../../support/support";

const assetPaths = new Set([
  "src/test/fixtures/scenarios/tiny-front/geometry.svg",
  "src/test/fixtures/scenarios/tiny-front/foot.svg"
]);

/** A plugin air module that takes part in every step and records the order it ran in. */
function recordingModule(log: string[]): RuleModule {
  const steps = Object.fromEntries(
    turnSteps.map((step) => [
      step,
      (draft: Parameters<Phase>[0]) => {
        log.push(step);
        const event = { factionId: faction("red"), heldUnitCount: log.length, kind: "time-ran-out" } as SystemOutcome;
        return step === "income" ? { ...draft, events: [...draft.events, event] } : draft;
      }
    ])
  );
  return { area: "air", blocks: [], id: "test-air", steps };
}

function modularWith(air: string, plugins: readonly { readonly modules: readonly RuleModule[] }[]) {
  const document = modularScenario();
  (document["rules"] as Record<string, string>)["air"] = air;
  return loadPackage({
    assetPaths,
    mapDocument: modularMap(),
    mapPath: "m",
    modules: createModuleRegistry(plugins),
    scenarioDocument: document,
    scenarioPath: "s"
  }).scenario;
}

describe("the turn pipeline", () => {
  it("runs every step in order, each selected module's part after the engine's own", () => {
    const log: string[] = [];
    const scenario = modularWith("test-air", [{ modules: [recordingModule(log)] }]);
    const result = resolveTurn(scenario, initialGameState(scenario), [], 1);
    expect(log).toEqual([...turnSteps]);
    expect(result.outcomes.at(-1)).toMatchObject({ heldUnitCount: 12, kind: "time-ran-out" });
  });

  it("ends the game with no winner when the scenario's last turn comes and nobody's goal holds", () => {
    const scenario = tiny();
    const lastTurn = { ...scenario, victory: { ...scenario.victory, endTurn: 1 } };
    const start = initialGameState(lastTurn);
    const early = resolveTurn(scenario, start, [], 1);
    expect(early.victory?.ended).not.toBe("end-turn");
    const result = resolveTurn(lastTurn, start, [], 1);
    expect(result.victory).toMatchObject({ ended: "end-turn" });
  });

  it("plays a modular package exactly like its preset while the new modules are skeletons", () => {
    // The air module ("missions") has landed; a no-op plugin stands in for a skeleton here.
    const preset = modularWith("none", []);
    const skeleton = modularWith("test-air", [
      { modules: [{ area: "air", blocks: [], id: "test-air", steps: { air: (draft) => draft } }] }
    ]);
    const orders = [{ factionId: faction("red"), orders: [move("red", "red-guard", "westfold", "lowlands")] }];
    expect(resolveTurn(skeleton, initialGameState(skeleton), orders, 7)).toEqual(
      resolveTurn(preset, initialGameState(preset), orders, 7)
    );
  });
});

describe("the module registry and plugins", () => {
  it("knows the engine's own modules, the presets first", () => {
    for (const area of ruleAreas) expect([...builtInModuleRegistry.known(area)]).toEqual([...builtInModules[area]]);
    expect(() => builtInModuleRegistry.require("air", "zeppelins")).toThrow("unknown air module");
  });

  it("accepts a plugin's module by name, and rejects the name without the plugin", () => {
    expect(modularWith("test-air", [{ modules: [recordingModule([])] }]).modules.map((module) => module.id)).toContain(
      "test-air"
    );
    expect(() => modularWith("test-air", [])).toThrow(PackageValidationError);
  });

  it("refuses a module registered twice, as a package problem", () => {
    const clash = { modules: [{ area: "air", blocks: [], id: "missions", steps: {} } satisfies RuleModule] };
    expect(() => createModuleRegistry([clash])).toThrow("registered twice");
    const registry = createScenarioRegistry({
      maps: { "/x/map.json": modularMap() },
      plugins: { "/x/plugin.ts": clash },
      rawAssets: {},
      scenarios: { "/x/scenario.json": modularScenario() },
      urlAssets: {}
    });
    expect(registry.problems.map((problem) => problem.message).join("")).toContain(
      'plugin: The air module "missions" is registered twice.' // wording-ok: author or tool message, fixture or id, not player wording
    );
  });
});

describe("seeded streams per roll kind", () => {
  it("leaves the battle streams exactly where Milestone 2 had them", () => {
    expect(rollStreamTags.battle).toBe(battleStreamTag);
    expect(rollStream(42, "battle", 3, 2)()).toBe(seededRandom(deriveSeed(42, battleStreamTag, 3, 2))());
  });

  it("gives every kind its own stream", () => {
    const first = Object.keys(rollStreamTags).map((kind) =>
      rollStream(42, kind as keyof typeof rollStreamTags, 3, 0)()
    );
    expect(new Set(first).size).toBe(first.length);
    expect(seededRollStreams(42, 3)("weather", 1)()).toBe(rollStream(42, "weather", 3, 1)());
  });
});
