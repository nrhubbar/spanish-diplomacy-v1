import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { builtInSources } from "../../../main/scenarios/builtInSources";
import { createScenarioRegistry } from "../../../main/scenarios/registry";
import { europeScenario, spainScenario } from "./support";

const key = "/src/scenarios/spanish-civil-war-1936/scenario.json";
type Document = {
  ai: {
    diplomacy: { factions: Record<string, Record<string, unknown>>; leader: Record<string, number>; note?: string };
  };
} & Record<string, unknown>;
const authored = (): Document => JSON.parse(readFileSync(`.${key}`, "utf8")) as Document;
const load = (change: (document: Document) => void) => {
  const document = authored();
  change(document);
  return createScenarioRegistry({ ...builtInSources, scenarios: { ...builtInSources.scenarios, [key]: document } });
};

describe("the computer players' motives, as data", () => {
  it.each([
    ["Spain", spainScenario(), 3],
    ["Europe", europeScenario(), 22]
  ] as const)("%s: every faction has a set, in range, with a plain outlook and no ids", (_name, scenario, count) => {
    const rules = scenario.ai.diplomacy;
    expect(rules).toBeDefined();
    const motives = rules?.factions ?? {};
    expect(Object.keys(motives)).toHaveLength(count);
    const ids = [
      ...scenario.factions.map((faction) => faction.id as string),
      ...scenario.territories.map((territory) => territory.id as string)
    ].filter((id) => id.includes("-"));
    for (const faction of scenario.factions) {
      const set = motives[faction.id];
      expect(set, faction.id).toBeDefined();
      if (set === undefined) continue;
      expect(set.outlook.length, faction.id).toBeGreaterThan(10);
      expect(set.outlook.length, faction.id).toBeLessThan(110);
      for (const id of ids) expect(set.outlook, `${faction.id} shows ${id}`).not.toContain(id);
      expect(set.outlook).not.toMatch(/[a-z]+-[a-z]+/u);
      for (const value of [
        set.opposeLeader,
        set.treasuryNeed,
        set.temperament.deception,
        set.temperament.candour,
        ...set.fears.map((fear) => fear.weight)
      ]) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1);
      }
      expect(set.temperament.promises).toBeGreaterThanOrEqual(0.25);
      expect(set.temperament.promises).toBeLessThanOrEqual(2);
      for (const want of set.wants)
        expect(scenario.index.territories.has(want.territory), `${faction.id} wants ${want.territory}`).toBe(true);
      // A want is ground someone else holds, or one it holds and means to keep, never something it has no stake in; a fear is of someone else.
      expect(set.fears.every((fear) => fear.faction !== faction.id)).toBe(true);
      if (set.patron !== undefined) expect(scenario.index.factions.has(set.patron)).toBe(true);
    }
    const file = scenario.id === "spanish-civil-war-1936" ? "spanish-civil-war-1936" : "third-coalition-1805";
    const document = JSON.parse(readFileSync(`./src/scenarios/${file}/scenario.json`, "utf8")) as Document;
    expect(document.ai.diplomacy.note).toMatch(/PROPOSED/u);
  });

  it("every faction that fears no one is a small court that leans on a patron, or the scenario's leader", () => {
    const rules = europeScenario().ai.diplomacy;
    for (const [id, set] of Object.entries(rules?.factions ?? {}))
      if (set.fears.length === 0) expect(set.patron === undefined && id !== "france", id).toBe(false);
  });
});

describe("the loader checks them", () => {
  it("loads the shipped data", () => {
    expect(load(() => undefined).problems).toEqual([]);
  });

  it("refuses a missing faction, an unknown one, an unknown territory, a faction that fears or leans on itself, and a brake that never reaches full strength", () => {
    expect(
      load((document) => {
        Reflect.deleteProperty(document.ai.diplomacy.factions, "south");
      }).problems.join(" ")
    ).toMatch(/missing motives for "south"/u);
    expect(
      load((document) => {
        document.ai.diplomacy.factions["nobody"] = document.ai.diplomacy.factions["south"] as never;
      }).problems.join(" ")
    ).toMatch(/unknown faction "nobody"/u);
    expect(
      load((document) => {
        document.ai.diplomacy.factions["south"] = {
          ...document.ai.diplomacy.factions["south"],
          wants: [{ territory: "atlantis", value: 3 }]
        };
      }).problems.join(" ")
    ).toMatch(/unknown territory "atlantis"/u);
    expect(
      load((document) => {
        document.ai.diplomacy.factions["south"] = {
          ...document.ai.diplomacy.factions["south"],
          fears: [{ faction: "south", weight: 0.5 }]
        };
      }).problems.join(" ")
    ).toMatch(/cannot fear itself/u);
    expect(
      load((document) => {
        document.ai.diplomacy.factions["south"] = {
          ...document.ai.diplomacy.factions["south"],
          fears: [{ faction: "nobody", weight: 0.5 }]
        };
      }).problems.join(" ")
    ).toMatch(/unknown faction "nobody"/u);
    expect(
      load((document) => {
        document.ai.diplomacy.factions["south"] = { ...document.ai.diplomacy.factions["south"], patron: "south" };
      }).problems.join(" ")
    ).toMatch(/own patron/u);
    expect(
      load((document) => {
        document.ai.diplomacy.factions["south"] = { ...document.ai.diplomacy.factions["south"], patron: "nobody" };
      }).problems.join(" ")
    ).toMatch(/unknown faction "nobody"/u);
    expect(
      load((document) => {
        document.ai.diplomacy.leader = { ...document.ai.diplomacy.leader, margin: 0.5, full: 0.2 };
      }).problems.join(" ")
    ).toMatch(/must begin/u);
  });

  it("refuses a number out of range or a field it does not know", () => {
    expect(
      load((document) => {
        document.ai.diplomacy.factions["south"] = { ...document.ai.diplomacy.factions["south"], opposeLeader: 2 };
      }).problems.length
    ).toBeGreaterThan(0);
    expect(
      load((document) => {
        document.ai.diplomacy.factions["south"] = { ...document.ai.diplomacy.factions["south"], mood: "cross" };
      }).problems.length
    ).toBeGreaterThan(0);
  });

  it("loads a scenario with computer player data and no diplomacy block, which then plays as before", () => {
    const registry = load((document) => {
      Reflect.deleteProperty(document, "diplomacy");
    });
    expect(registry.problems).toEqual([]);
    const scenario = registry.require("spanish-civil-war-1936" as never).scenario;
    expect(scenario.diplomacy).toBeUndefined();
    expect(scenario.ai.diplomacy).toBeDefined();
  });
});
