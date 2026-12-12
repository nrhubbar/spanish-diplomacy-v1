import { describe, expect, it } from "vitest";
import type { ScenarioId } from "../../main/engine/types";
import { seaLanes } from "../../main/map/routes";
import { shippedRegistry, spainId } from "../support/support";

const scenarioOf = (id: string) => shippedRegistry().require(id as ScenarioId).scenario;

describe("sea lanes on the map", () => {
  it("draws no lane to or between sea zones, whose shared borders show the link", () => {
    const europe = scenarioOf("third-coalition-1805");
    expect(europe.connections.some((connection) => connection.kind === "sea")).toBe(true);
    expect(seaLanes(europe)).toEqual([]);
  });

  it("keeps the direct crossings of a map with no sea zones", () => {
    const spain = scenarioOf(spainId);
    const crossings = spain.connections.filter((connection) => connection.kind === "sea");
    expect(crossings.length).toBeGreaterThan(0);
    expect(seaLanes(spain)).toEqual(crossings);
  });
});
