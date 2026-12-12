import { describe, expect, it } from "vitest";
import { caseTarget } from "../../main/ai/diplomacy/cases";
import { isShip } from "../../main/engine/movement/voyage";
import { isSeaZone, neighborsOf } from "../../main/engine/lookup";
import { initialGameState } from "../../main/engine/resolution";
import { createGame, drawEntropy, resolveReady } from "../../main/game/service";
import type { EntropyPort, GameId, GameRecord } from "../../main/game/types";
import type { FactionId, GameState, Scenario, ScenarioId, TerritoryId } from "../../main/engine/types";
import { seededEntropy } from "../../sim/entropy";
import { shippedRegistry } from "../support/support";

const worldId = "world-war-1938" as ScenarioId;
const world = (): Scenario => shippedRegistry().require(worldId).scenario;
const id = (value: string): TerritoryId => value as TerritoryId;

function newGame(scenario: Scenario, seed: number): { record: GameRecord; entropy: EntropyPort } {
  const entropy = seededEntropy(seed);
  const record = createGame(
    scenario,
    {
      gameId: "world-seas" as GameId,
      scenarioVersion: "test",
      seats: Object.fromEntries(scenario.factions.map((faction) => [faction.id, { kind: "computer" as const }])),
      timerMinutes: 0
    },
    0,
    entropy()
  );
  return { entropy, record };
}

describe("the world's seas", () => {
  it("are zones with weather, joined across the map's cut, and every fleet starts in a port", () => {
    const scenario = world();
    expect(scenario.seaZones.length).toBeGreaterThanOrEqual(45);
    expect(scenario.seaZones.every((zone) => zone.weatherZoneId !== undefined)).toBe(true);
    const zoneIds = (territory: string): TerritoryId[] =>
      neighborsOf(scenario, id(territory))
        .map((neighbor) => neighbor.territoryId)
        .filter((neighbor) => isSeaZone(scenario, neighbor));
    // The two halves of the Pacific meet at 141 W.
    expect(zoneIds("sea-hawaiian-waters")).toContain(id("sea-northeast-pacific"));
    expect(zoneIds("sea-south-pacific")).toContain(id("sea-eastern-pacific"));
    // Canals and straits are ports that touch both seas.
    expect(zoneIds("canal-zone")).toEqual(expect.arrayContaining([id("sea-caribbean"), id("sea-eastern-pacific")]));
    expect(zoneIds("egypt")).toEqual(expect.arrayContaining([id("sea-eastern-mediterranean"), id("sea-red-sea")]));
    // No sea lane is left between two pieces of land.
    expect(
      scenario.connections.filter(
        (connection) =>
          connection.kind === "sea" && !connection.between.some((territory) => isSeaZone(scenario, territory))
      )
    ).toEqual([]);
    const state = initialGameState(scenario);
    const fleets = Object.values(state.units).filter((unit) => isShip(scenario, state.raised, unit.id));
    expect(fleets.length).toBeGreaterThan(40);
    expect(fleets.every((fleet) => !isSeaZone(scenario, fleet.territoryId))).toBe(true);
  });

  it("let a computer make its case against a rival across one sea zone", () => {
    const scenario = world();
    const japan = "japan" as FactionId;
    const usa = "united-states" as FactionId;
    const diplomacy = scenario.diplomacy;
    if (diplomacy === undefined) throw new Error("no diplomacy");
    const pacificOnly: Scenario = {
      ...scenario,
      diplomacy: { ...diplomacy, trust: { ...diplomacy.trust, rivals: [[japan, usa]] } },
      victory: { ...scenario.victory, goals: {} }
    };
    const state = initialGameState(pacificOnly);
    const rich: GameState = {
      ...state,
      treasuries: { ...state.treasuries, [japan]: { ...state.treasuries[japan], funds: 100 } }
    };
    expect(caseTarget(pacificOnly, rich, japan)).toBe(usa);
  });

  it("are sailed and built for by the computer", () => {
    const scenario = world();
    const game = newGame(scenario, 5);
    const { entropy } = game;
    let { record } = game;
    const shipsOf = (state: GameState): number =>
      Object.values(state.units).filter((unit) => isShip(scenario, state.raised, unit.id)).length;
    const startingShips = shipsOf(record.state);
    let recruited = false;
    let sailed = false;
    for (let turn = 0; turn < 3 && !(recruited && sailed); turn += 1) {
      const next = resolveReady(scenario, record, 0, drawEntropy(entropy));
      if (!next.ok) throw new Error(next.refusal.code);
      record = next.record;
      const { state } = record;
      sailed ||= Object.values(state.units).some(
        (unit) => isShip(scenario, state.raised, unit.id) && isSeaZone(scenario, unit.territoryId)
      );
      recruited ||=
        shipsOf(state) > startingShips ||
        state.training.some((item) => scenario.unitTypes.find((type) => type.id === item.typeId)?.kind === "naval");
    }
    expect({ recruited, sailed }).toEqual({ recruited: true, sailed: true });
  }, 300_000);
});
