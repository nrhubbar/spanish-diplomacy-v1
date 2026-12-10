import { unitKind } from "../../main/engine/units/lookup";
import { describe, expect, it } from "vitest";
import { requireUnitState } from "../../main/engine/lookup";
import type { MoveRoute } from "../../main/engine/movement/routes";
import { initialGameState } from "../../main/engine/resolution";
import type {
  AirMission,
  GameState,
  MoveOrder,
  Scenario,
  SubTerritoryId,
  TurnOutcome,
  WeatherRolledOutcome
} from "../../main/engine/types";
import { flightRange, missionOver } from "../../main/presentation/board/airRange";
import { weatherRules } from "../../main/engine/weather";
import { amountHeld } from "../../main/presentation/economy/amounts";
import { hasSubTerritories } from "../../main/presentation/board/holdings";
import { kindsOnBoard } from "../../main/presentation/board/layers";
import { holdCount } from "../../main/presentation/report/outcomeKeys";
import {
  plannedRides,
  railLines,
  rideableStations,
  ridesFor,
  routeStops,
  selectedArmy
} from "../../main/presentation/board/rail";
import { rolledWeather } from "../../main/presentation/words/weather";
import { faction, shippedRegistry, spainId, territory, unit } from "../support/support";

const scenario = shippedRegistry().require(spainId).scenario;
const start = initialGameState(scenario);
const republic = faction("republic");
const madrid = territory("madrid");
const sub = (id: string) => id as SubTerritoryId;
const madridUnits = [unit("rep-wad-ras-1"), unit("rep-covadonga-4")];
const march: MoveOrder = {
  factionId: republic,
  from: madrid,
  kind: "move",
  to: territory("toledo"),
  unitId: madridUnits[0]!
};

const without = (rules: Partial<Scenario["rules"]>): Scenario => ({
  ...scenario,
  rules: { ...scenario.rules, ...rules }
});
const unitOf = (kind: string) =>
  Object.values(start.units).find((entry) => unitKind(scenario, start.raised, entry.id) === kind)!;

describe("holdings", () => {
  it("knows whether the scenario splits territories into sub-territories", () => {
    expect(hasSubTerritories(scenario)).toBe(true);
  });
});

describe("the rail layer", () => {
  it("finds the army that stands together, and the stations it rides to", () => {
    const army = selectedArmy(start, madridUnits);
    expect(army).toEqual({ factionId: republic, from: madrid });
    const apart = Object.values(start.units).find((entry) => entry.territoryId !== madrid)!;
    expect(selectedArmy(start, [...madridUnits, apart.id])).toBeUndefined();
    expect(selectedArmy(start, [])).toBeUndefined();
    expect(railLines(scenario, start).length).toBeGreaterThan(0);
    expect(rideableStations(scenario, start, army).size).toBeGreaterThan(0);
    expect(rideableStations(scenario, start, undefined).size).toBe(0);
    expect(
      ridesFor(scenario, start, army!, madridUnits, []).every(({ shape }) => shape !== "step" && shape !== "march")
    ).toBe(true);
  });

  it("traces no planned march, nor any move without allowances", () => {
    expect(plannedRides(scenario, start, [march, march])).toEqual([]);
    expect(plannedRides(without({ movement: "adjacent" }), start, [march])).toEqual([]);
  });

  it("stops at capitals, stations and ports", () => {
    const capital = scenario.index.territories.get(madrid)!.capitalSubTerritoryId!;
    const route = (legs: readonly unknown[], rest: object) =>
      ({ from: madrid, legs, to: madrid, ...rest }) as unknown as MoveRoute;
    const home = { stations: [capital], territory: madrid };
    expect(routeStops(scenario, route([{ kind: "march", to: madrid }], {}))).toEqual([home, home]);
    expect(
      routeStops(scenario, route([{ kind: "rail", to: madrid }], { rail: { stations: [sub("a"), sub("b")] } }))
    ).toEqual([home, { stations: ["a"] }, { stations: ["b"] }]);
    expect(
      routeStops(scenario, route([{ kind: "sea", to: madrid }], { sea: { departure: sub("a"), port: sub("b") } }))
    ).toEqual([home, { stations: ["a"] }, { stations: ["b", capital], territory: madrid }]);
    expect(
      routeStops(scenario, route([{ kind: "sea", to: territory("nowhere") }], { sea: { departure: sub("a") } }))
    ).toEqual([
      home,
      { stations: ["a"] },
      { stations: ["a"], territory: "nowhere" },
      { stations: [], territory: "nowhere" }
    ]);
  });
});

describe("aircraft and generals", () => {
  const raid = (id: string): AirMission => ({ kind: "raid", subTerritoryId: sub(id) });

  it("names the territory a raid is flown over", () => {
    expect(missionOver(scenario, raid("madrid"))).toBe(madrid);
  });

  it("reaches an aircraft's range, and none for a unit that doesn't fly", () => {
    const aircraft = unitOf("air");
    expect(flightRange(scenario, start, aircraft)).toContain(aircraft.territoryId);
    const infantry = requireUnitState(start, madridUnits[0]!);
    expect(flightRange(scenario, start, infantry)).toBeUndefined();
  });

  it("knows the kinds on the board, and counts only armies as holding", () => {
    expect(kindsOnBoard(scenario, start)).toEqual(new Set(["ground", "air", "general"]));
    const hold = (unitId?: string) => ({ kind: "no-move", unitId }) as unknown as TurnOutcome;
    expect(
      holdCount(scenario, {
        finalState: start,
        outcomes: [hold(madridUnits[0]), hold(unitOf("air").id), hold(), { kind: "bounced-move" } as never]
      })
    ).toBe(1);
  });
});

describe("weather and amounts", () => {
  const { outcomes, zones } = weatherRules(scenario)!;
  const all = {
    ...start,
    weather: { ...start.weather, outcomes: Object.fromEntries(zones.map(({ id }) => [id, outcomes[0]!.id])) }
  } as GameState;

  it("names this turn's weather in each zone", () => {
    const rolled = { kind: "weather-rolled", weather: all.weather } as unknown as WeatherRolledOutcome;
    expect(rolledWeather(scenario, rolled)[0]).toEqual({
      text: `${zones[0]!.name}: ${outcomes[0]!.name}`,
      weatherId: outcomes[0]!.id,
      zoneId: zones[0]!.id
    });
    expect(rolledWeather(scenario, { ...rolled, weather: { ...rolled.weather, outcomes: {} } })).toEqual([]);
  });

  it("shows one resource of an amount", () => {
    const [resource] = scenario.resources;
    expect(amountHeld(scenario, {}, resource!.id)).toMatch(/^0/);
  });
});
