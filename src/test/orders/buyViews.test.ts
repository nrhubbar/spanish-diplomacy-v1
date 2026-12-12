// The view models of the place card's Recruit and Build sections. Every type and
// project is a row that keeps its place whatever is ordered. What is
// ordered, in training and being built is a queue (`placeQueue`, `sideQueues`), each item with
// the turn it is ready, the turns left and its progress.
import { describe, expect, it } from "vitest";
import { finishTurn, queueFinishTurns } from "../../main/engine/actions/production";
import { initialGameState } from "../../main/engine/resolution";
import {
  type BuildOrder,
  type BuildProject,
  buildingIcons,
  type GameState,
  type Order,
  type QueueItem,
  type RecruitOrder,
  type Scenario,
  type ScenarioId,
  type SubTerritoryId,
  type TerritoryId,
  type UnitTypeId
} from "../../main/engine/types";
import { buildDistricts, projectIcon, recruitView } from "../../main/presentation/economy/production";
import { placeQueue, sideQueues } from "../../main/presentation/economy/queues";
import { buildingIconSchema } from "../../main/scenarios/schema/modularSchema";
import { faction, shippedRegistry, spainWithAir, territory, tiny, unit } from "../support/support";
import { t } from "../../main/i18n";
import "../../main/i18n/en/buy";
import "../../main/i18n/en/refusals";
import "../../main/i18n/en/manifest";

const scenario = spainWithAir();
const start = initialGameState(scenario);
const republic = faction("republic");
const north = faction("north");
const madrid = territory("madrid");
const castilla = territory("castilla-y-leon");
const asturias = territory("asturias");
const cantabria = territory("cantabria");
const capital = "madrid" as SubTerritoryId;
const infantry = "infantry-regiment" as UnitTypeId;
const farms: BuildProject = { developmentId: "farms" as never, kind: "development" };
const mines: BuildProject = { developmentId: "mines" as never, kind: "development" };
const depot: BuildProject = { buildingId: "depot" as never, kind: "building" };
const fortifications: BuildProject = { buildingId: "fortifications" as never, kind: "building" };
const unknownLink = { a: "x", b: "y", kind: "link", work: "nothing" } as unknown as BuildProject;

const recruit = (territoryId: TerritoryId, unitTypeId: UnitTypeId = infantry): RecruitOrder => ({
  factionId: republic,
  kind: "recruit",
  territoryId,
  unitTypeId
});
const build = (project: BuildProject, subTerritoryId: SubTerritoryId = capital): BuildOrder => ({
  factionId: republic,
  kind: "build",
  project,
  subTerritoryId
});
const keyed = (orders: readonly Order[]) => orders.map((order, at) => ({ key: `k${String(at)}`, order }));
const queued = (project: BuildProject, progress = 0): QueueItem => ({
  factionId: republic,
  paid: {},
  progress,
  project
});
const withQueue = (state: GameState, subTerritoryId: SubTerritoryId, queue: readonly QueueItem[]): GameState => ({
  ...state,
  subTerritories: { ...state.subTerritories, [subTerritoryId]: { ...state.subTerritories[subTerritoryId]!, queue } }
});

/** A copy of an object without one of its fields. */
const without = <T extends object>(object: T, field: keyof T): T =>
  Object.fromEntries(Object.entries(object).filter(([key]) => key !== field)) as T;

/** The scenario with its unit types changed, its index to match. */
function withTypes(base: Scenario, types: Scenario["unitTypes"]): Scenario {
  return {
    ...base,
    index: { ...base.index, unitTypes: new Map(types.map((type) => [type.id, type])) },
    unitTypes: types
  };
}

describe("a build queue's finish turns", () => {
  it("counts each project behind those ahead of it, the head's progress taken off, as finishTurn does", () => {
    const queue = [queued(farms, 1), queued(depot)];
    const turns = queueFinishTurns<{
      readonly key?: string;
      readonly progress: number;
      readonly project: BuildProject;
    }>(scenario, 5, [...queue, { key: "mine", progress: 0, project: unknownLink }]);
    expect(turns.map((item) => item.finishesOnTurn)).toEqual([5, 6, 7]);
    expect(turns.map((item) => item.key)).toEqual([undefined, undefined, "mine"]);
    expect(queueFinishTurns(scenario, 5, [...queue, queued(mines)]).at(-1)?.finishesOnTurn).toBe(
      finishTurn(scenario, 5, queue, mines)
    );
    expect(queueFinishTurns(scenario, 5, [])).toEqual([]);
  });
});

describe("the Recruit section's view", () => {
  it("makes every type the side raises a row with its NATO symbol, and counts this place's orders of each", () => {
    const view = recruitView(
      scenario,
      start,
      republic,
      madrid,
      keyed([recruit(madrid), recruit(madrid), recruit(castilla), build(depot)])
    );
    expect(view.blocked).toBeUndefined();
    const raised = scenario.unitTypes.filter(
      (type) => type.recruit !== undefined && (type.recruit.factionIds?.includes(republic) ?? true)
    );
    expect(view.rows.map((row) => row.unitTypeId)).toEqual(raised.map((type) => type.id));
    const row = view.rows.find((each) => each.unitTypeId === infantry);
    expect(row).toMatchObject({ name: "Infantry regiment", quantity: 2, symbol: "infantry", values: "4-6" });
    expect(row?.terms).toMatch(/^.+, 700 men · 2 turns$/u);
    expect(view.rows.find((each) => each.unitTypeId !== infantry)?.quantity).toBe(0);
  });

  it("lists this turn's recruits by type, then the side's units training here, each with the turn it is ready", () => {
    const item = {
      factionId: republic,
      paid: {},
      paused: false,
      territoryId: madrid,
      turnsLeft: 2,
      typeId: infantry,
      unitId: unit("r_republic_infantry-regiment_1")
    };
    const state: GameState = {
      ...start,
      training: [
        item,
        { ...item, paused: true, unitId: unit("r2") },
        { ...item, factionId: north },
        { ...item, territoryId: castilla }
      ]
    };
    const coming = placeQueue(
      scenario,
      state,
      republic,
      madrid,
      keyed([recruit(madrid), recruit(castilla), recruit(madrid)])
    ).recruits;
    const turn = start.turnNumber;
    expect(
      coming.map(({ done, icon, id, keys, name, readyTurn, stage, status, total, turnsLeft }) => ({
        done,
        icon,
        id,
        keys,
        name,
        readyTurn,
        stage,
        status,
        total,
        turnsLeft
      }))
    ).toEqual([
      {
        done: 0,
        icon: { kind: "unit", symbol: "infantry" },
        id: "ordered:infantry-regiment",
        keys: ["k0", "k2"],
        name: "Infantry regiment × 2",
        readyTurn: turn + 1,
        stage: "ordered",
        status: `Ordered this turn, ready on turn ${String(turn + 1)}`,
        total: 2,
        turnsLeft: 2
      },
      {
        done: 0,
        icon: { kind: "unit", symbol: "infantry" },
        id: "training:r_republic_infantry-regiment_1",
        keys: [],
        name: "Infantry regiment",
        readyTurn: turn + 1,
        stage: "training",
        status: `In training, ready on turn ${String(turn + 1)}`,
        total: 2,
        turnsLeft: 2
      },
      {
        done: 0,
        icon: { kind: "unit", symbol: "infantry" },
        id: "training:r2",
        keys: [],
        name: "Infantry regiment",
        readyTurn: undefined,
        stage: "paused",
        status: "In training, paused while the place is contested",
        total: 2,
        turnsLeft: 2
      }
    ]);
    expect(placeQueue(scenario, start, republic, madrid).recruits).toEqual([]);
  });

  it("puts the types a place lacks a building for last, greyed with what they need", () => {
    const tanks = scenario.unitTypes.find((type) => type.id === "tank-company")!;
    const reordered = withTypes(scenario, [tanks, ...scenario.unitTypes.filter((type) => type !== tanks)]);
    const rows = recruitView(reordered, start, republic, cantabria, []).rows;
    const greyed = rows.map((row) => row.reason !== undefined);
    expect(greyed).toEqual([...greyed].sort());
    expect(rows.at(-1)?.reason).toMatch(/^Needs .+\.$/u);
    expect(rows.find((row) => row.unitTypeId === tanks.id)?.reason).toBe(
      t("manifest.refusal.locked", { conditions: "Depot in Cantabria" })
    );
    expect(rows.find((row) => row.unitTypeId === infantry)?.reason).toBeUndefined();
  });

  it("says once why a place can raise nothing, while its queue still lists what is coming", () => {
    const view = recruitView(scenario, start, republic, asturias, keyed([recruit(asturias)]));
    expect(view.blocked).toBe(t("refusals.recruitContested", { territory: "Asturias" }));
    expect(view.rows).toEqual([]);
    expect(
      placeQueue(scenario, start, republic, asturias, keyed([recruit(asturias)])).recruits.map((row) => row.name)
    ).toEqual(["Infantry regiment × 1"]);
  });

  it("leaves out a symbol the type has not got, and counts a type without training terms as one turn", () => {
    const bare = withTypes(
      scenario,
      scenario.unitTypes.map((type) => without(type, type.id === infantry ? "symbol" : "recruit"))
    );
    const item = {
      factionId: republic,
      paid: {},
      paused: false,
      territoryId: madrid,
      turnsLeft: 0,
      typeId: infantry,
      unitId: unit("r1")
    };
    const view = recruitView(
      bare,
      { ...start, training: [item] },
      republic,
      madrid,
      keyed([recruit(madrid), recruit(madrid, "general" as UnitTypeId)])
    );
    expect(view.rows.map((row) => row.unitTypeId)).toEqual([infantry]);
    expect(view.rows[0]).not.toHaveProperty("symbol");
    const coming = placeQueue(
      bare,
      { ...start, training: [item] },
      republic,
      madrid,
      keyed([recruit(madrid), recruit(madrid, "general" as UnitTypeId)])
    ).recruits;
    expect(coming[0]?.icon).toEqual({ kind: "unit" });
    expect(coming[1]).toMatchObject({
      done: 0,
      name: "General × 1",
      status: `Ordered this turn, ready on turn ${String(start.turnNumber)}`,
      total: 1,
      turnsLeft: 1
    });
    expect(coming[2]).toMatchObject({
      done: 2,
      status: `In training, ready on turn ${String(start.turnNumber)}`,
      total: 2,
      turnsLeft: 1
    });
  });
});

describe("a project's picture", () => {
  it("is the one its building or track names in the scenario, else its kind's", () => {
    expect(projectIcon(scenario, depot)).toBe("depot");
    expect(projectIcon(scenario, farms)).toBe("farms");
    const plain = {
      ...scenario,
      index: {
        ...scenario.index,
        buildings: new Map([...scenario.index.buildings].map(([id, building]) => [id, without(building, "icon")])),
        development: new Map([...scenario.index.development].map(([id, track]) => [id, without(track, "icon")]))
      }
    };
    expect(projectIcon(plain, depot)).toBe("building");
    expect(projectIcon(plain, farms)).toBe("development");
    expect(projectIcon(scenario, { improvement: "port", kind: "improvement" })).toBe("port");
    expect(projectIcon(scenario, unknownLink)).toBe("rail");
  });

  it("names the same pictures in the schema as in the engine, and every building and track in the shipped scenarios has one", () => {
    expect(buildingIconSchema.options).toEqual([...buildingIcons]);
    const europe = shippedRegistry().require("third-coalition-1805" as ScenarioId).scenario;
    for (const each of [scenario, europe])
      expect([...each.buildings, ...each.development].filter((item) => item.icon === undefined)).toEqual([]);
    expect(europe.buildings.find((building) => building.id === "arsenal")?.icon).toBe("foundry");
  });
});

describe("the Build section's view", () => {
  it("gives a part to each district the side holds here, the capital's first, each project with its picture and terms", () => {
    const districts = buildDistricts(scenario, start, republic, madrid, []);
    expect(districts.map((district) => [district.subTerritoryId, district.capital])).toEqual([
      ["madrid", true],
      ["guadarrama", false],
      ["henares", false]
    ]);
    expect(districts[0]?.name).toBe("Madrid");
    expect(placeQueue(scenario, start, republic, madrid).builds).toEqual([]);
    const rows = districts[0]!.rows;
    expect(rows.find((row) => row.name === "Fortifications")).toMatchObject({
      id: "madrid:building:fortifications",
      picture: { icon: "fortifications", label: "Fortifications" },
      subTerritoryId: "madrid"
    });
    expect(rows.find((row) => row.name === "Farms 1 → 2")?.terms).toBe(
      `2 Funds · ready on turn ${String(start.turnNumber + 1)}`
    );
    expect(
      rows.find((row) => row.project.kind === "development" && row.project.developmentId === "factory")?.effect
    ).toBeDefined();
    const plain = {
      ...scenario,
      index: {
        ...scenario.index,
        buildings: new Map([...scenario.index.buildings].map(([id, building]) => [id, { ...building, effects: [] }]))
      }
    };
    expect(
      buildDistricts(plain, start, republic, madrid, [])[0]?.rows.find((row) => row.name === "Fortifications")
    ).not.toHaveProperty("effect");
    expect(
      buildDistricts(tiny(), initialGameState(tiny()), tiny().factions[0]!.id, tiny().territories[0]!.id, [])
    ).toEqual([]);
  });

  it("keeps every row where it was as projects are ordered, greyed or named at its next level, and lists the builds under them", () => {
    const ids = (state: readonly Order[]) =>
      buildDistricts(scenario, start, republic, madrid, keyed(state))[0]!.rows.map((row) => row.id);
    const before = ids([]);
    expect(ids([build(fortifications), build(farms), build(farms)])).toEqual(before);
    const [once] = buildDistricts(scenario, start, republic, madrid, keyed([build(farms)]));
    expect(once?.rows.find((row) => row.id === "madrid:development:farms")?.name).toBe("Farms 2 → 3");
    expect(once?.rows.find((row) => row.id === "madrid:development:farms")?.reason).toBeUndefined();
    const [full] = buildDistricts(
      scenario,
      start,
      republic,
      madrid,
      keyed([build(fortifications), build(farms), build(farms)])
    );
    expect(full?.rows.find((row) => row.id === "madrid:development:farms")).toMatchObject({
      name: "Farms 2 → 3",
      reason: "Max level is 3."
    });
    expect(full?.rows.find((row) => row.id === "madrid:building:fortifications")).toMatchObject({
      name: "Fortifications",
      reason: "Already being built."
    });
    const turn = start.turnNumber;
    const builds = placeQueue(
      scenario,
      start,
      republic,
      madrid,
      keyed([build(fortifications), build(farms), build(farms)])
    ).builds;
    expect(
      builds.map(({ district, done, icon, id, keys, name, stage, status, total, turnsLeft }) => ({
        district,
        done,
        icon,
        id,
        keys,
        name,
        stage,
        status,
        total,
        turnsLeft
      }))
    ).toEqual([
      {
        district: "Madrid",
        done: 0,
        icon: { kind: "project", picture: { icon: "fortifications", label: "Fortifications" } },
        id: "k0",
        keys: ["k0"],
        name: "Fortifications",
        stage: "ordered",
        status: `Ordered this turn, ready on turn ${String(turn + 1)}`,
        total: 2,
        turnsLeft: 2
      },
      {
        district: "Madrid",
        done: 0,
        icon: { kind: "project", picture: { icon: "farms", label: "Farms" } },
        id: "k1",
        keys: ["k1"],
        name: "Farms 1 → 2",
        stage: "ordered",
        status: `Ordered this turn, ready on turn ${String(turn + 3)}`,
        total: 2,
        turnsLeft: 4
      },
      {
        district: "Madrid",
        done: 0,
        icon: { kind: "project", picture: { icon: "farms", label: "Farms" } },
        id: "k2",
        keys: ["k2"],
        name: "Farms 2 → 3",
        stage: "ordered",
        status: `Ordered this turn, ready on turn ${String(turn + 5)}`,
        total: 2,
        turnsLeft: 6
      }
    ]);
  });

  it("shows earlier turns' builds, the head under way and the rest waiting, before this turn's", () => {
    const state = withQueue(start, capital, [queued(farms, 1), queued(mines)]);
    const [district] = buildDistricts(scenario, state, republic, madrid, keyed([build(fortifications)]));
    const builds = placeQueue(scenario, state, republic, madrid, keyed([build(fortifications)])).builds;
    expect(
      builds.map(({ done, id, keys, name, readyTurn, stage, status, turnsLeft }) => ({
        done,
        id,
        keys,
        name,
        readyTurn,
        stage,
        status,
        turnsLeft
      }))
    ).toEqual([
      {
        done: 1,
        id: "madrid:0",
        keys: [],
        name: "Farms 1 → 2",
        readyTurn: start.turnNumber,
        stage: "building",
        status: `Under way, ready on turn ${String(start.turnNumber)}`,
        turnsLeft: 1
      },
      {
        done: 0,
        id: "madrid:1",
        keys: [],
        name: "Mines 0 → 1",
        readyTurn: start.turnNumber + 2,
        stage: "waiting",
        status: `Waiting, ready on turn ${String(start.turnNumber + 2)}`,
        turnsLeft: 3
      },
      {
        done: 0,
        id: "k0",
        keys: ["k0"],
        name: "Fortifications",
        readyTurn: start.turnNumber + 4,
        stage: "ordered",
        status: `Ordered this turn, ready on turn ${String(start.turnNumber + 4)}`,
        turnsLeft: 5
      }
    ]);
    expect(district?.rows.find((row) => row.id === "madrid:development:farms")?.name).toBe("Farms 2 → 3");
  });

  it("says a contested place's builds are paused", () => {
    const site = buildDistricts(scenario, start, republic, asturias, [])[0]!.subTerritoryId;
    const [district] = buildDistricts(scenario, withQueue(start, site, [queued(depot, 1)]), republic, asturias, []);
    const builds = placeQueue(scenario, withQueue(start, site, [queued(depot, 1)]), republic, asturias).builds;
    expect(builds.map((line) => [line.stage, line.status, line.readyTurn, line.done, line.turnsLeft])).toEqual([
      ["paused", t("buy.buildPaused"), undefined, 1, 1]
    ]);
    expect(district?.capital).toBe(false);
  });

  it("leaves out a district the state does not know", () => {
    const sites = without(start.subTerritories, "henares" as SubTerritoryId);
    expect(
      buildDistricts(scenario, { ...start, subTerritories: sites }, republic, madrid, []).map(
        (district) => district.subTerritoryId
      )
    ).toEqual(["madrid", "guadarrama"]);
  });
});

describe("the side's queues", () => {
  it("lists every place with something training or being built, in the scenario's order, this turn's orders among them", () => {
    const item = {
      factionId: republic,
      paid: {},
      paused: false,
      territoryId: castilla,
      turnsLeft: 1,
      typeId: infantry,
      unitId: unit("r1")
    };
    const state = withQueue(
      { ...start, training: [item, { ...item, factionId: north, territoryId: cantabria }] },
      capital,
      [queued(farms, 1)]
    );
    const places = sideQueues(
      scenario,
      state,
      republic,
      keyed([recruit(madrid), build(depot, "guadarrama" as SubTerritoryId)])
    );
    const order = scenario.territories.map((each) => each.id);
    expect(places.map((place) => place.territoryId)).toEqual(
      [madrid, castilla].sort((a, b) => order.indexOf(a) - order.indexOf(b))
    );
    const capitalPlace = places.find((place) => place.territoryId === madrid)!;
    expect(capitalPlace.name).toBe("Madrid");
    expect(capitalPlace.recruits.map((row) => row.name)).toEqual(["Infantry regiment × 1"]);
    expect(capitalPlace.builds.map((row) => [row.district, row.name, row.stage, row.keys])).toEqual([
      ["Madrid", "Farms 1 → 2", "building", []],
      ["Sierra de Guadarrama", "Depot", "ordered", ["k1"]] // wording-ok: name from the scenario or the app, not catalog wording
    ]);
    expect(
      places.find((place) => place.territoryId === castilla)?.recruits.map((row) => [row.stage, row.done, row.total])
    ).toEqual([["training", 1, 2]]);
    expect(sideQueues(scenario, start, republic)).toEqual([]);
  });

  it("leaves out the districts another side holds", () => {
    const state = withQueue(start, capital, [queued(farms)]);
    expect(sideQueues(scenario, state, north).flatMap((place) => place.builds)).toEqual([]);
  });
});
