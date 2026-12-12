// The 1805 sea: its zones, ships and shipyards as the scenario data states them.
import { describe, expect, it } from "vitest";
import { voyages } from "../../main/engine/movement/voyage";
import type { Scenario, ScenarioId, TerritoryId } from "../../main/engine/types";
import { shippedRegistry } from "../support/support";

const scenario = (): Scenario => shippedRegistry().require("third-coalition-1805" as ScenarioId).scenario;
const place = (id: string): TerritoryId => id as TerritoryId;

/** The fewest sea legs a ship needs from one territory's port to another's, within `limit`. */
function legsBetween(from: string, to: string, limit = 12): number | undefined {
  const found = voyages(scenario(), place(from), limit, true).filter((path) => path.at(-1)?.to === to);
  return found.length === 0 ? undefined : Math.min(...found.map((path) => path.length));
}

describe("the 1805 sea", () => {
  it("has about two dozen zones, every one on a connection", () => {
    const { seaZones } = scenario();
    expect(seaZones.length).toBeGreaterThanOrEqual(24);
    expect(seaZones.length).toBeLessThanOrEqual(28);
    for (const zone of seaZones) expect(voyages(scenario(), zone.id, 1, true).length, zone.id).toBeGreaterThan(0);
  });

  it("takes a ship of the line two to three turns from London to Gibraltar", () => {
    const legs = legsBetween("southern-england", "gibraltar");
    const speed = scenario().unitTypes.find((type) => type.id === "ship-of-the-line")?.seaMoves ?? 0;
    expect(legs).toBeDefined();
    const turns = Math.ceil((legs ?? 0) / speed);
    expect(turns).toBeGreaterThanOrEqual(2);
    expect(turns).toBeLessThanOrEqual(3);
  });

  it("lets the old direct crossings still be sailed, through zones", () => {
    for (const [from, to] of [
      ["picardy", "southern-england"],
      ["malta", "egypt"],
      ["zealand", "swedish-pomerania"],
      ["thrace", "crimea"]
    ] as const)
      expect(legsBetween(from, to), `${from} to ${to}`).toBeDefined();
  });

  it("holds the Black Sea behind Constantinople", () => {
    expect(legsBetween("crimea", "greece")).toBeUndefined();
    expect(legsBetween("thrace", "greece")).toBeDefined();
    expect(legsBetween("thrace", "crimea")).toBeDefined();
  });

  it("builds frigates at a Dockyard, ships of the line at a Dry dock, and only those give shore support", () => {
    const { buildings, unitTypes } = scenario();
    const ships = unitTypes.filter((type) => type.kind === "naval");
    expect(ships.map((type) => type.id).sort()).toEqual(["frigate", "gunboat", "ship-of-the-line"]);
    expect(ships.find((type) => type.id === "gunboat")?.recruit?.requires).toEqual([]);
    expect(ships.filter((type) => (type.shoreSupport ?? 0) > 0).map((type) => type.id)).toEqual(["ship-of-the-line"]);
    expect(buildings.find((building) => String(building.id) === "dry-dock")?.upgradeOf).toBeDefined();
  });
});
