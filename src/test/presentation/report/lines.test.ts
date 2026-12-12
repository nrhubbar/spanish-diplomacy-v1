import { describe, expect, it } from "vitest";
import { raisedUnitId } from "../../../main/engine/recruitment/unitIds";
import { initialGameState } from "../../../main/engine/resolution";
import type {
  AirMissionOrder,
  BuildingId,
  BuildProject,
  DevelopmentId,
  GeneralId,
  ResourceId,
  Resources,
  SubTerritoryId,
  SystemOutcome,
  UnitTypeId,
  WeatherId,
  WeatherZoneId
} from "../../../main/engine/types";
import { describeSystemOutcome, isSystemOutcome } from "../../../main/presentation/report/system/describe";
import { describeOutcome } from "../../../main/presentation/report/describe";
import { faction, move, spainWithAir, territory, unit } from "../../support/support";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/report";
import "../../../main/i18n/en/refusals";
import "../../../main/i18n/en/air";
import "../../../main/i18n/en/card";
import "../../../main/i18n/en/manifest";

const scenario = spainWithAir();
const state = initialGameState(scenario);
const republic = faction("republic");
const south = faction("south");
const sub = (id: string): SubTerritoryId => id as SubTerritoryId;
const amount = (funds: number, manpower = 0): Resources => ({
  ["funds" as ResourceId]: funds,
  ["manpower" as ResourceId]: manpower
});
const militia = raisedUnitId(republic, "militia-column" as UnitTypeId, 3);
const bomber: AirMissionOrder = {
  factionId: republic,
  kind: "air-mission",
  mission: { kind: "raid", subTerritoryId: sub("sevilla") },
  unitId: unit("rep-breguet-bombers")
};
const hospital: BuildProject = { buildingId: "hospital" as BuildingId, kind: "building" };
const farms: BuildProject = { developmentId: "farms" as DevelopmentId, kind: "development" };
const line = (outcome: SystemOutcome, viewer = republic) => describeSystemOutcome(outcome, { scenario, state, viewer });

describe("report lines carry the outcome's data (m3r1 contract follow-ups)", () => {
  it("name the unit, the place and the amounts for recruitment", () => {
    expect(
      line({
        factionId: republic,
        kind: "training-completed",
        territoryId: territory("catalunya"),
        typeId: "militia-column" as UnitTypeId,
        unitId: militia
      })
    ).toBe(t("report.trainingDone", { place: "Barcelona", unit: "Militia column No. 3" }));
    expect(
      line({
        kind: "training-started",
        order: {
          factionId: republic,
          kind: "recruit",
          territoryId: territory("catalunya"),
          unitTypeId: "militia-column" as UnitTypeId
        },
        paid: amount(2, 3),
        turnsLeft: 1,
        unitId: militia
      })
    ).toBe(
      t("report.trainingStarted", {
        place: "Barcelona",
        price: "2 Funds and 3k Manpower",
        turns: "1 turn",
        unit: "Militia column No. 3"
      })
    );
    expect(
      line({ factionId: republic, kind: "training-paused", territoryId: territory("catalunya"), unitId: militia })
    ).toContain("while Cataluña is contested"); // wording-ok: fragment or sentence assembled from catalog lines and scenario names
    expect(
      line({
        factionId: republic,
        kind: "training-refunded",
        refusal: { code: "capital-fell-in-training" },
        refund: {},
        territoryId: territory("catalunya"),
        typeId: "militia-column" as UnitTypeId
      })
    ).toBe(
      t("report.notRaised", { place: "Barcelona", reason: t("refusals.capitalFellInTraining"), type: "Militia column" })
    );
    expect(
      line({
        kind: "replenish-applied",
        men: 700,
        order: { factionId: republic, kind: "replenish", unitId: militia },
        paid: amount(1, 1),
        recovered: true
      })
    ).toBe(
      t("report.replenishedRecovered", { men: "700", price: "1 Funds and 1k Manpower", unit: "Militia column No. 3" })
    );
    expect(
      line({
        kind: "replenish-applied",
        men: 1200,
        order: { factionId: republic, kind: "replenish", unitId: militia },
        paid: amount(1, 1),
        recovered: false
      })
    ).toBe(t("report.replenished", { men: "1,200", price: "1 Funds and 1k Manpower", unit: "Militia column No. 3" }));
    expect(
      line({
        kind: "replenish-cancelled",
        order: { factionId: republic, kind: "replenish", unitId: militia },
        refusal: { code: "unit-fought" },
        refund: amount(1)
      })
    ).toBe(
      t("report.notReplenished", {
        reason: "The unit fought a battle. 1 Funds refunded.",
        unit: "Militia column No. 3"
      })
    );
  });

  it("name projects, sub-territories and amounts for the economy, keeping a forfeit's payment to its payer ($1-$8)", () => {
    expect(
      line({
        kind: "build-queued",
        order: { factionId: republic, kind: "build", project: hospital, subTerritoryId: sub("girona") },
        paid: amount(10),
        position: 0
      })
    ).toBe(t("report.buildStarts", { amount: "10 Funds", district: "Girona", project: "Hospital" }));
    expect(
      line({
        factionId: republic,
        kind: "build-progressed",
        progress: 1,
        project: farms,
        subTerritoryId: sub("girona"),
        turns: 3
      })
    ).toBe(t("report.buildProgressed", { district: "Girona", done: "1", project: "Farms", turns: "3" }));
    expect(line({ factionId: republic, kind: "build-completed", project: farms, subTerritoryId: sub("lleida") })).toBe(
      t("report.raisedTo", { district: "Lleida", level: "2", project: "Farms" })
    );
    expect(
      line({ factionId: republic, kind: "build-completed", project: hospital, subTerritoryId: sub("girona") })
    ).toBe(t("report.built", { district: "Girona", project: "Hospital" }));
    const forfeit: SystemOutcome = {
      kind: "build-forfeited",
      lost: amount(6),
      newHolder: south,
      previousHolder: republic,
      project: hospital,
      subTerritoryId: sub("malaga")
    };
    expect(line(forfeit, republic)).toBe(
      [
        t("report.forfeited", {
          district: "Málaga",
          next: "Southern Insurgent Command",
          previous: "Republican Government",
          project: "Hospital"
        }),
        t("report.forfeitedPaid", { amount: "6 Funds" })
      ].join(" ")
    );
    expect(line(forfeit, south)).toBe(
      t("report.forfeited", {
        district: "Málaga",
        next: "Southern Insurgent Command",
        previous: "Republican Government",
        project: "Hospital"
      })
    );
    expect(
      line({
        factionId: republic,
        kind: "build-refunded",
        project: hospital,
        refusal: { code: "site-captured" },
        refund: amount(6),
        subTerritoryId: sub("malaga")
      })
    ).toBe(
      t("report.notBuilt", {
        district: "Málaga",
        project: "Hospital",
        reason: "The district changed hands before work began. 6 Funds refunded."
      })
    );
    expect(
      line({
        cut: amount(1, 3),
        cutSubTerritoryIds: [sub("barcelona")],
        factionId: republic,
        kind: "income",
        paid: amount(14, 27)
      })
    ).toBe(
      [
        t("report.income", { amount: "+14 Funds · +27k Manpower" }),
        t("report.incomeRaids", { amount: "1 Funds and 3k Manpower" })
      ].join(" ")
    );
  });

  it("name the target, the raider and what was hit for air missions", () => {
    const raid = { aircraftLost: [], kind: "raid", order: bomber, roll: 15, subTerritoryId: sub("sevilla") } as const;
    expect(line({ ...raid, buildingId: "airfield" as BuildingId, result: "building-hit" })).toMatch(
      /^.+ raided Sevilla\. Airfield was hit\.$/u
    );
    // Andaluc\u00eda is contested from turn 1, so it pays nobody and a raid there cuts nothing (as raidIncomeDelta).
    expect(line({ ...raid, result: "income-cut" })).toMatch(
      / raided Sevilla\. No income to cut while Andaluc\u00eda is contested\.$/u
    );
    expect(line({ ...raid, result: "income-cut", subTerritoryId: sub("navarra") })).toMatch(
      /^.+ raided Navarra\. Its income falls by 1.2k Manpower next turn\.$/u
    );
    expect(describeSystemOutcome({ ...raid, result: "income-cut" }, { scenario })).toMatch(
      /\. Its income falls next turn\.$/u
    );
    expect(line({ ...raid, aircraftLost: [unit("rep-breguet-bombers")], result: "air-eliminated" })).toMatch(
      /\. The raider was shot down\.$/u
    );
    expect(line({ ...raid, aircraftLost: [unit("rep-ni52-fighters")], result: "nothing-hit" })).toMatch(
      /\. Nothing was hit\. 1 aircraft was lost to fighters\.$/u
    );
    expect(line({ ...raid, developmentId: "farms" as DevelopmentId, result: "building-hit" })).toMatch(
      /\. Farms lost a level\.$/u
    );
    expect(line({ kind: "grounded", order: bomber, refusal: { code: "grounded-by-weather" } })).toMatch(
      /was grounded by the weather\.$/u
    );
    expect(line({ kind: "recon", order: bomber, territoryId: territory("andalucia"), untilTurn: 3 })).toBe(
      t("air.recon", { territory: "Andalucía", turn: "3" })
    );
  });

  it("name units and places for contested ground, moves, morale, weather and generals", () => {
    expect(
      line({
        kind: "withdrew",
        order: {
          factionId: republic,
          from: territory("andalucia"),
          kind: "withdraw",
          to: territory("murcia"),
          unitId: unit("rep-wad-ras-1")
        }
      })
    ).toBe(t("report.withdrew", { from: "Andalucía", to: "Murcia", unit: "Wad-Ras Infantry Regiment No. 1" }));
    expect(line({ after: 1, before: 2, kind: "rail-damaged", subTerritoryId: sub("cordoba") })).toBe(
      t("report.railDamaged", { after: "1", before: "2", district: "Córdoba" })
    );
    expect(
      line({
        factionId: republic,
        from: territory("madrid"),
        kind: "move-transit",
        legs: [{ kind: "rail", to: territory("valencia") }],
        to: territory("valencia"),
        unitIds: [unit("rep-wad-ras-1")]
      })
    ).toBe(t("report.travelled", { route: "Madrid → Valencia (rail)", units: "Wad-Ras Infantry Regiment No. 1" }));
    expect(
      line({
        factionId: republic,
        from: territory("madrid"),
        kind: "move-held-back",
        rail: { boarding: "madrid" as SubTerritoryId, left: 0, places: 1 },
        reason: "rail-full",
        to: territory("valencia"),
        unitIds: [unit("rep-wad-ras-1")]
      })
    ).toBe(
      t("report.stayed", {
        from: "Madrid",
        reason: "The trains at Madrid were full.",
        units: "Wad-Ras Infantry Regiment No. 1"
      })
    );
    for (const [left, text] of [
      [1, "had 1 place for 4 units."],
      [3, "had 3 places for 4 units."]
    ] as const) {
      expect(
        line({
          factionId: republic,
          from: territory("madrid"),
          kind: "move-held-back",
          rail: { boarding: "madrid" as SubTerritoryId, left, places: 4 },
          reason: "rail-full",
          to: territory("valencia"),
          unitIds: [unit("rep-wad-ras-1")]
        })
      ).toContain(text);
    }
    expect(
      line({
        byFactionIds: [south],
        factionId: republic,
        from: territory("madrid"),
        kind: "move-intercepted",
        stoppedAt: territory("castilla-la-mancha"),
        to: territory("andalucia"),
        unitIds: [unit("rep-wad-ras-1")]
      })
    ).toBe(
      t("report.intercepted", {
        at: "Castilla-La Mancha",
        count: 1,
        sides: "Southern Insurgent Command",
        to: "Andalucía",
        units: "Wad-Ras Infantry Regiment No. 1"
      })
    );
    expect(
      line({ demoralized: false, factionId: republic, fatigue: 2, kind: "fatigue", unitId: unit("rep-wad-ras-1") })
    ).toBe(t("report.tiring", { fatigue: "2", unit: "Wad-Ras Infantry Regiment No. 1" }));
    expect(
      line({
        factionId: republic,
        generalId: "jose-miaja" as GeneralId,
        kind: "rallied",
        territoryId: territory("madrid"),
        unitIds: [unit("rep-wad-ras-1")]
      })
    ).toBe(t("report.rallied", { count: 1, general: "José Miaja", territory: "Madrid" }));
    expect(
      line({
        kind: "weather-rolled",
        turnNumber: 2,
        weather: { outcomes: { ["meseta" as WeatherZoneId]: "rain" as WeatherId }, roll: 12 }
      })
    ).toBe(t("report.weather", { turn: "2", zones: "Meseta Rain" }));
    expect(
      line({ arrivesOnTurn: 2, factionId: republic, generalId: "vicente-rojo" as GeneralId, kind: "replacement-due" })
    ).toBe(t("report.generalDue", { general: "Vicente Rojo", turn: "2" }));
    expect(
      line({
        generalId: "jose-miaja" as GeneralId,
        kind: "general-sacked",
        order: { factionId: republic, kind: "sack", unitId: unit("rep-general-miaja") }
      })
    ).toBe(t("report.generalSacked", { general: "José Miaja" }));
  });

  it("give every other kind a sentence of its own", () => {
    const held = {
      factionId: republic,
      from: territory("madrid"),
      kind: "move-held-back",
      to: territory("valencia"),
      unitIds: [unit("rep-wad-ras-1"), militia]
    } as const;
    expect(line({ ...held, reason: "allowance" })).toBe(
      t("report.stayed", {
        from: "Madrid",
        reason: "Valencia was too far to reach this turn.",
        units: "Wad-Ras Infantry Regiment No. 1 and Militia column No. 3"
      })
    );
    expect(line({ ...held, reason: "port-landings" })).toContain(t("report.portFull", { to: "Valencia" }));
    expect(line({ ...held, reason: "amphibious-lane" })).toContain(t("report.laneUsed", { to: "Valencia" }));
    expect(
      line({
        factionId: republic,
        from: territory("andalucia"),
        kind: "path-surrender",
        men: 500,
        unitId: unit("rep-wad-ras-1")
      })
    ).toContain(t("report.pathSurrender", { from: "Andalucía", unit: "Wad-Ras Infantry Regiment No. 1" }));
    expect(
      line({
        factionId: republic,
        generalId: "jose-miaja" as GeneralId,
        kind: "general-died",
        territoryId: territory("madrid"),
        unitId: unit("rep-general-miaja")
      })
    ).toBe(t("report.generalDied", { general: "José Miaja", territory: "Madrid" }));
    expect(
      line({
        factionId: republic,
        generalId: "vicente-rojo" as GeneralId,
        kind: "replacement-arrived",
        territoryId: territory("madrid"),
        unitId: unit("general-vicente-rojo")
      })
    ).toBe(t("report.generalArrived", { general: "Vicente Rojo", territory: "Madrid" }));
    expect(
      line({
        factionId: south,
        interceptorIds: [],
        kind: "interception",
        lostUnitIds: [],
        raiderIds: [],
        territoryId: territory("andalucia")
      })
    ).toBe(t("air.intercepted", { faction: "Southern Insurgent Command", lost: 0, territory: "Andalucía" }));
    expect(
      line({
        factionId: south,
        interceptorIds: [],
        kind: "interception",
        lostUnitIds: [unit("rep-breguet-bombers")],
        raiderIds: [],
        territoryId: territory("andalucia")
      })
    ).toBe(t("air.intercepted", { faction: "Southern Insurgent Command", lost: 1, territory: "Andalucía" }));
    expect(
      line({ applied: true, battleIndex: 0, kind: "air-support", order: bomber, territoryId: territory("andalucia") })
    ).toMatch(/ gave Air Support in the battle for Andaluc\u00eda\.$/u);
    expect(
      line({ applied: false, battleIndex: 0, kind: "air-support", order: bomber, territoryId: territory("andalucia") })
    ).toMatch(/ flew Air Support at Andaluc\u00eda\. It did not count\.$/u);
    expect(line({ kind: "air-support", order: bomber, territoryId: territory("andalucia") })).toMatch(
      / flew Air Support over Andaluc\u00eda\. No battle was fought there\.$/u
    );
    expect(line({ kind: "grounded", order: bomber, refusal: { code: "target-out-of-range" } })).toMatch(
      / did not fly\. The target is out of range\.$/u
    );
    expect(
      line({
        factionId: republic,
        from: territory("catalunya"),
        kind: "aircraft-rebased",
        to: territory("valencia"),
        unitId: unit("rep-breguet-bombers")
      })
    ).toMatch(/ lost its airfield in Catalu\u00f1a and flew to Valencia\.$/u);
    expect(
      line({
        factionId: republic,
        from: territory("catalunya"),
        kind: "aircraft-lost",
        unitId: unit("rep-breguet-bombers")
      })
    ).toMatch(/ was destroyed on the ground\.$/u);
    expect(
      line({ factionId: republic, kind: "frostbite", men: 125, territoryId: territory("aragon"), unitId: militia })
    ).toBe(t("report.frostbite", { men: "125", place: "Aragón", unit: "Militia column No. 3" }));
    expect(line({ factionId: republic, heldUnitCount: 3, kind: "time-ran-out" })).toBe(
      t("report.timeRanOut", { count: 3, side: "Republican Government" })
    );
    expect(line({ demoralized: true, factionId: republic, fatigue: 3, kind: "fatigue", unitId: militia })).toContain(
      "is demoralized"
    );
    expect(line({ demoralized: false, factionId: republic, fatigue: 0, kind: "fatigue", unitId: militia })).toBe(
      t("report.rested", { unit: "Militia column No. 3" })
    );
    expect(
      line({
        factionId: republic,
        kind: "build-refunded",
        project: hospital,
        refusal: { code: "resources-short", short: [{ amount: 2, resourceId: "funds" as ResourceId }] },
        refund: {},
        subTerritoryId: sub("girona")
      })
    ).toBe(
      t("report.notBuilt", {
        district: "Girona",
        project: "Hospital",
        reason: t("refusals.needsMore", { amounts: t("refusals.moreOf", { amount: 2, resource: "Funds" }) })
      })
    );
    expect(line({ cut: {}, cutSubTerritoryIds: [], factionId: republic, kind: "income", paid: amount(14) })).toBe(
      t("report.income", { amount: "+14 Funds" })
    );
    expect(
      describeSystemOutcome(
        { factionId: republic, kind: "build-completed", project: farms, subTerritoryId: sub("lleida") },
        { scenario }
      )
    ).toBe(t("report.raisedOne", { district: "Lleida", project: "Farms" }));
    expect(
      line({
        kind: "build-queued",
        order: { factionId: republic, kind: "build", project: farms, subTerritoryId: sub("girona") },
        paid: amount(6),
        position: 2
      })
    ).toBe(t("report.buildWaits", { ahead: 2, amount: "6 Funds", district: "Girona", project: "Farms" }));
    expect(line({ kind: "weather-rolled", turnNumber: 2, weather: { outcomes: {}, roll: 12 } })).toBe(
      t("report.weatherRolled", { turn: "2" })
    );
    expect(
      line({
        ...({ aircraftLost: [], kind: "raid", order: bomber, roll: 15, subTerritoryId: sub("sevilla") } as const),
        result: "building-hit"
      })
    ).toMatch(/\. Nothing worth hitting\.$/u);
  });

  it("reach the report through describeOutcome with the viewer and the board", () => {
    const forfeit: SystemOutcome = {
      kind: "build-forfeited",
      lost: amount(6),
      newHolder: south,
      previousHolder: republic,
      project: hospital,
      subTerritoryId: sub("malaga")
    };
    expect(isSystemOutcome(forfeit)).toBe(true);
    expect(
      isSystemOutcome({ kind: "successful-move", order: move("republic", "rep-wad-ras-1", "madrid", "valencia") })
    ).toBe(false);
    expect(describeOutcome(scenario, forfeit, [], { state, viewer: south })).not.toContain("Funds");
    expect(describeOutcome(scenario, forfeit, [], { viewer: republic })).toContain("6 Funds");
  });
});
