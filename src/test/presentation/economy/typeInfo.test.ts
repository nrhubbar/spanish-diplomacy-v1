import { describe, expect, it } from "vitest";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/card";
import "../../../main/i18n/en/info";
import { initialGameState } from "../../../main/engine/resolution";
import type { BuildingId, DevelopmentId, SiteProject, UnitTypeId } from "../../../main/engine/types";
import { projectStats, projectTitle, unitTypeStats } from "../../../main/presentation/economy/typeInfo";
import { faction, spainWithAir } from "../../support/support";
import "../../../main/i18n/en/common";

/** The rows of the info pane of a unit type and of a building, read from the scenario. */

const scenario = spainWithAir();
const state = initialGameState(scenario);
const republic = faction("republic");
const building = (id: string): SiteProject => ({ buildingId: id as BuildingId, kind: "building" });
const rows = (project: SiteProject) => projectStats(scenario, state, republic, project);
const valueOf = (
  list: readonly { readonly label: string; readonly value: string }[],
  label: string
): string | undefined => list.find((row) => row.label === label)?.value;

describe("the info pane of a unit type", () => {
  it("reads a ground unit's figures, cost, training, upkeep and how it moves", () => {
    const list = unitTypeStats(scenario, "infantry-regiment" as UnitTypeId);
    expect(list.map((row) => row.kind).slice(0, 2)).toEqual(["attack", "defence"]);
    expect(valueOf(list, t("info.unitMen"))).toMatch(/\d/u);
    expect(valueOf(list, t("info.unitCost"))).toMatch(/Funds|Manpower/u);
    expect(valueOf(list, t("info.unitTraining"))).toMatch(/turns?$/u);
    expect(valueOf(list, t("info.unitMoves"))).toMatch(/1 territory a turn, 1 more with trucks/u);
    expect(valueOf(list, t("info.unitFoot"))).toBe(t("info.unitFootYes"));
    expect(valueOf(list, t("info.unitUpkeep"))).toMatch(/a turn$/u);
    expect(list.every((row) => row.note !== "" && row.label !== "")).toBe(true);
  });

  it("names a price that is not the catalogue's, and a type that needs a road", () => {
    const list = unitTypeStats(scenario, "tank-company" as UnitTypeId, { funds: 1 } as never);
    expect(valueOf(list, t("info.unitCost"))).toMatch(/^1 Funds/u);
    expect(valueOf(list, t("info.unitFoot"))).toBe(t("info.unitFootNo"));
  });

  it("lists every bonus and rule a type gives or gets, and what recruiting it needs", () => {
    const artillery = unitTypeStats(scenario, "artillery-group" as UnitTypeId);
    expect(artillery.filter((row) => row.label === t("info.unitBonus")).map((row) => row.value)).toEqual([
      expect.stringMatching(/battle roll/u)
    ]);
    expect(artillery.filter((row) => row.label === t("info.unitRule")).map((row) => row.value)).toEqual([
      t("card.effectNotAlone")
    ]);
    expect(valueOf(artillery, t("info.unitRequires"))).toBeDefined();
    const raised = unitTypeStats(scenario, "militia-column" as UnitTypeId);
    expect(valueOf(raised, t("info.unitRule"))).toBe(t("card.effectTrains"));
    const battery = unitTypeStats(scenario, "anti-air-battery" as UnitTypeId);
    expect(valueOf(battery, t("info.unitBonus"))).toMatch(/Raids/u);
  });

  it("gives an aircraft its range, its missions and the airfield it needs, and a general none of the recruit rows", () => {
    const fighter = unitTypeStats(scenario, "fighter-squadron" as UnitTypeId);
    expect(valueOf(fighter, t("card.factRange"))).toMatch(/territor/u);
    expect(valueOf(fighter, t("info.unitMissions"))).toMatch(/Patrol/u);
    expect(valueOf(fighter, t("info.unitNeeds"))).toBe(t("info.buildAirfield"));
    expect(valueOf(fighter, t("info.unitMoves"))).toBeUndefined();
    expect(fighter.filter((row) => row.label === t("info.unitBonus"))).toHaveLength(2);
    const general = unitTypeStats(scenario, "general" as UnitTypeId);
    expect(valueOf(general, t("info.unitCost"))).toBeUndefined();
    expect(valueOf(general, t("info.unitRequires"))).toBeUndefined();
  });

  it("says which sides raise a type that only some do", () => {
    const type = scenario.index.unitTypes.get("infantry-regiment" as UnitTypeId);
    const only = {
      ...scenario,
      index: {
        ...scenario.index,
        unitTypes: new Map([
          ...scenario.index.unitTypes,
          [
            "infantry-regiment" as UnitTypeId,
            { ...type, recruit: { ...type?.recruit, factionIds: [republic] } }
          ] as never
        ])
      }
    } as unknown as typeof scenario;
    expect(valueOf(unitTypeStats(only, "infantry-regiment" as UnitTypeId), t("info.unitSides"))).toBe(
      "Republican Government"
    );
  });
});

describe("the info pane of a building", () => {
  it("gives every effect kind its row with its numbers", () => {
    expect(valueOf(rows(building("depot")), t("info.buildReplenish"))).toMatch(/costs 25% less/u);
    expect(valueOf(rows(building("hospital")), t("info.buildReplenish"))).toMatch(/25% more/u);
    expect(valueOf(rows(building("rail-yard")), t("info.buildRailPlaces"))).toBe(
      t("common.effect.railUnits", { count: 2 })
    );
    expect(valueOf(rows(building("airfield")), t("info.buildAirfield"))).toBe("bases aircraft");
    expect(valueOf(rows(building("paved-airfield")), t("info.buildWeather"))).toBe(t("common.effect.allWeather"));
    expect(valueOf(rows(building("fortifications")), t("info.buildDefence"))).toBe("+2 defence");
    expect(valueOf(rows(building("foreign-office")), t("info.buildManifest"))).toBe("+1 Manifest slot");
  });

  it("gives its cost and build time, what it lets you recruit, and what it needs", () => {
    const barracks = rows(building("barracks"));
    expect(valueOf(barracks, t("info.unitCost"))).toMatch(/\d/u);
    expect(valueOf(barracks, t("info.buildTime"))).toMatch(/turns?$/u);
    expect(valueOf(barracks, t("info.buildUnlocks"))).toMatch(/\w/u);
    expect(valueOf(barracks, t("info.buildWhere"))).toBe(t("info.buildWhereCapital"));
    expect(valueOf(rows(building("paved-airfield")), t("info.buildNeeds"))).toBe(t("info.buildAirfield"));
    expect(valueOf(rows(building("depot")), t("info.buildNeeds"))).toBeUndefined();
    expect(valueOf(rows(building("depot")), t("info.buildWhere"))).toBeUndefined();
    expect(projectTitle(scenario, building("depot"))).toBe("Depot");
  });

  it("gives a development track its income, levels, recruit orders and where it can go", () => {
    const farms = rows({ developmentId: "farms" as DevelopmentId, kind: "development" });
    expect(valueOf(farms, t("info.buildYield"))).toMatch(/a turn$/u);
    expect(valueOf(farms, t("info.buildLevels"))).toMatch(/levels?$/u);
    expect(valueOf(farms, t("info.unitCost"))).toMatch(/\d/u);
    const factory = rows({ developmentId: "factory" as DevelopmentId, kind: "development" });
    expect(valueOf(factory, t("info.buildRecruitOrders"))).toBe(
      t("common.effect.yields", { amount: "+1", resource: "Recruit order" })
    );
    expect(valueOf(factory, t("info.buildWhere"))).toBe(t("info.buildWhereCity"));
  });

  it("gives rail and port their places, landings and levels", () => {
    expect(valueOf(rows({ improvement: "rail", kind: "improvement" }), t("info.buildRailPlaces"))).toMatch(
      /units? a turn by rail/u
    );
    expect(valueOf(rows({ improvement: "port", kind: "improvement" }), t("info.buildLandings"))).toMatch(
      /landings? a level/u
    );
    expect(valueOf(rows({ improvement: "port", kind: "improvement" }), t("info.buildLevels"))).toBe("2 levels");
    // A scenario with no price for it has no cost row, and no limit on its levels.
    const bare = {
      ...scenario,
      improvements: undefined,
      linkModifiers: { ...scenario.linkModifiers, rail: undefined }
    } as unknown as typeof scenario;
    const none = projectStats(bare, state, republic, { improvement: "rail", kind: "improvement" });
    expect(none.map((row) => row.label)).toEqual([t("info.buildRailPlaces")]);
    expect(none[0]?.value).toBe(t("common.effect.railUnits", { count: 0 }));
  });
});
