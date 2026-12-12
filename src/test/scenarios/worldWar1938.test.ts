import { describe, expect, it } from "vitest";
import { createGame, drawEntropy, resolveReady } from "../../main/game/service";
import type { GameId, GameRecord } from "../../main/game/types";
import type { FactionId, ScenarioId, TurnOutcome } from "../../main/engine/types";
import { seededEntropy } from "../../sim/entropy";
import { shippedRegistry } from "../support/support";

const worldId = "world-war-1938" as ScenarioId;
const germany = "germany" as FactionId;

describe("the world war 1938 package", () => {
  it("loads", () => {
    const registry = shippedRegistry();
    expect(
      registry.problems
        .flatMap((problem) => problem.issues)
        .map((issue) => issue.replace(/\[\d+\]|\.\d+\./g, "#"))
        .filter((issue, index, all) => all.indexOf(issue) === index)
        .slice(0, 80)
    ).toEqual([]);
    const { scenario } = registry.require(worldId);
    expect(scenario.factions.length).toBeGreaterThan(20);
    expect(scenario.diplomacy?.consent?.turnsByFaction?.[germany]).toBe(1);
  });

  it("plays its first turn with every side a computer: cases are made, and no order is refused for want of one", () => {
    const { scenario } = shippedRegistry().require(worldId);
    const entropy = seededEntropy(11);
    let record: GameRecord = createGame(
      scenario,
      {
        gameId: "world-test" as GameId,
        scenarioVersion: "test",
        seats: Object.fromEntries(scenario.factions.map((faction) => [faction.id, { kind: "computer" as const }])),
        timerMinutes: 0
      },
      0,
      entropy()
    );
    const outcomes: TurnOutcome[] = [];
    for (let turn = 0; turn < 1; turn += 1) {
      const next = resolveReady(scenario, record, 0, drawEntropy(entropy));
      if (!next.ok) throw new Error(next.refusal.code);
      record = next.record;
      outcomes.push(...(record.turns.at(-1)?.outcomes ?? []));
    }
    expect(record.state.turnNumber).toBe(2);
    const refused = record.turns.flatMap((turn) =>
      Object.values(turn.dropped ?? {}).flatMap((dropped) => dropped ?? [])
    );
    expect(refused.filter((entry) => entry.refusal.code === "no-case-for-war")).toEqual([]);
    expect(outcomes).toContainEqual(expect.objectContaining({ by: germany, kind: "war-case", step: "made" }));
    // The whole saved game stays under the store's plain cap.
    expect(JSON.stringify(record).length).toBeLessThan(3 * 1024 * 1024);
  }, 120_000);
});
