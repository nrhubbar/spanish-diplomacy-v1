import { describe, expect, it } from "vitest";
import { initialGameState } from "../main/engine/resolution";
import type { BuildingId, DevelopmentId, SiteProject, UnitTypeId } from "../main/engine/types";
import { projectStats, projectTitle, unitTypeStats } from "../main/presentation/typeInfo";
import { faction, spainWithAir } from "./support";

/** Milestone 5 (rail-reasons): the rows of the info pane of a unit type and of a building, read from the scenario. */

const scenario = spainWithAir();
const state = initialGameState(scenario);
const republic = faction("republic");
const building = (id: string): SiteProject => ({ buildingId: id as BuildingId, kind: "building" });
const rows = (project: SiteProject) => projectStats(scenario, state, republic, project);
const valueOf = (list: readonly { readonly label: string; readonly value: string }[], label: string): string | undefined => list.find((row) => row.label === label)?.value;

describe("the info pane of a unit type", () => {
  it("reads a ground unit's figures, cost, training, upkeep and how it moves", () => {
    const list = unitTypeStats(scenario, "infantry-regiment" as UnitTypeId);
    expect(list.map((row) => row.kind).slice(0, 2)).toEqual(["attack", "defence"]);
    expect(valueOf(list, "Men")).toMatch(/\d/u);
    expect(valueOf(list, "Cost")).toMatch(/Funds|Manpower/u);
    expect(valueOf(list, "Training")).toMatch(/turns?$/u);
    expect(valueOf(list, "Moves")).toMatch(/1 territory a turn, 1 more with trucks/u);
    expect(valueOf(list, "On foot")).toBe("Marches where there is no road");
    expect(valueOf(list, "Upkeep")).toMatch(/a turn$/u);
    expect(list.every((row) => row.note !== "" && row.label !== "")).toBe(true);
  });

  it("names a price that is not the catalogue's, and a type that needs a road", () => {
    const list = unitTypeStats(scenario, "tank-company" as UnitTypeId, { funds: 1 } as never);
    expect(valueOf(list, "Cost")).toMatch(/^1 Funds/u);
    expect(valueOf(list, "On foot")).toBe("Needs a road to march");
  });

  it("lists every bonus and rule a type gives or gets, and what recruiting it needs", () => {
    const artillery = unitTypeStats(scenario, "artillery-group" as UnitTypeId);
    expect(artillery.filter((row) => row.label === "Bonus").map((row) => row.value)).toEqual([expect.stringMatching(/battle roll/u)]);
    expect(artillery.filter((row) => row.label === "Special rule").map((row) => row.value)).toEqual(["Can't attack on its own."]);
    expect(valueOf(artillery, "Needed to recruit")).toBeDefined();
    const raised = unitTypeStats(scenario, "militia-column" as UnitTypeId);
    expect(valueOf(raised, "Special rule")).toBe("Finishes training even in contested ground.");
    const battery = unitTypeStats(scenario, "anti-air-battery" as UnitTypeId);
    expect(valueOf(battery, "Bonus")).toMatch(/Raids/u);
  });

  it("gives an aircraft its range, its missions and the airfield it needs, and a general none of the recruit rows", () => {
    const fighter = unitTypeStats(scenario, "fighter-squadron" as UnitTypeId);
    expect(valueOf(fighter, "Range")).toMatch(/territor/u);
    expect(valueOf(fighter, "Missions")).toMatch(/Patrol/u);
    expect(valueOf(fighter, "Moves only to")).toBe("Airfield");
    expect(valueOf(fighter, "Moves")).toBeUndefined();
    expect(fighter.filter((row) => row.label === "Bonus")).toHaveLength(2);
    const general = unitTypeStats(scenario, "general" as UnitTypeId);
    expect(valueOf(general, "Cost")).toBeUndefined();
    expect(valueOf(general, "Needed to recruit")).toBeUndefined();
  });

  it("says which sides raise a type that only some do", () => {
    const type = scenario.index.unitTypes.get("infantry-regiment" as UnitTypeId);
    const only = { ...scenario, index: { ...scenario.index, unitTypes: new Map([...scenario.index.unitTypes, ["infantry-regiment" as UnitTypeId, { ...type, recruit: { ...type?.recruit, factionIds: [republic] } }] as never]) } } as unknown as typeof scenario;
    expect(valueOf(unitTypeStats(only, "infantry-regiment" as UnitTypeId), "Raised by")).toBe("Republican Government");
  });
});

describe("the info pane of a building", () => {
  it("gives every effect kind its row with its numbers", () => {
    expect(valueOf(rows(building("depot")), "Replenishing")).toMatch(/costs 25% less/u);
    expect(valueOf(rows(building("hospital")), "Replenishing")).toMatch(/25% more/u);
    expect(valueOf(rows(building("rail-yard")), "Rail places")).toBe("+2 units a turn by rail");
    expect(valueOf(rows(building("airfield")), "Airfield")).toBe("bases aircraft");
    expect(valueOf(rows(building("paved-airfield")), "Weather")).toBe("flies in Mud and Snow");
    expect(valueOf(rows(building("fortifications")), "Defence")).toBe("+2 defence");
    expect(valueOf(rows(building("foreign-office")), "Manifest slots")).toBe("+1 Manifest slot");
  });

  it("gives its cost and build time, what it lets you recruit, and what it needs", () => {
    const barracks = rows(building("barracks"));
    expect(valueOf(barracks, "Cost")).toMatch(/\d/u);
    expect(valueOf(barracks, "Build time")).toMatch(/turns?$/u);
    expect(valueOf(barracks, "Lets you recruit")).toMatch(/\w/u);
    expect(valueOf(barracks, "Where")).toBe("The capital district only");
    expect(valueOf(rows(building("paved-airfield")), "Needs")).toBe("Airfield");
    expect(valueOf(rows(building("depot")), "Needs")).toBeUndefined();
    expect(valueOf(rows(building("depot")), "Where")).toBeUndefined();
    expect(projectTitle(scenario, building("depot"))).toBe("Depot");
  });

  it("gives a development track its income, levels, recruit orders and where it can go", () => {
    const farms = rows({ developmentId: "farms" as DevelopmentId, kind: "development" });
    expect(valueOf(farms, "Income")).toMatch(/a turn$/u);
    expect(valueOf(farms, "Most levels")).toMatch(/levels?$/u);
    expect(valueOf(farms, "Cost")).toMatch(/\d/u);
    const factory = rows({ developmentId: "factory" as DevelopmentId, kind: "development" });
    expect(valueOf(factory, "Recruiting")).toBe("+1 Recruit order a turn");
    expect(valueOf(factory, "Where")).toBe("A district with a city");
  });

  it("gives rail and port their places, landings and levels", () => {
    expect(valueOf(rows({ improvement: "rail", kind: "improvement" }), "Rail places")).toMatch(/units? a turn by rail/u);
    expect(valueOf(rows({ improvement: "port", kind: "improvement" }), "Landings")).toMatch(/landings? a level/u);
    expect(valueOf(rows({ improvement: "port", kind: "improvement" }), "Most levels")).toBe("2 levels");
    // A scenario with no price for it has no cost row, and no limit on its levels.
    const bare = { ...scenario, improvements: undefined, linkModifiers: { ...scenario.linkModifiers, rail: undefined } } as unknown as typeof scenario;
    const none = projectStats(bare, state, republic, { improvement: "rail", kind: "improvement" });
    expect(none.map((row) => row.label)).toEqual(["Rail places"]);
    expect(none[0]?.value).toBe("+0 units a turn by rail");
  });
});
