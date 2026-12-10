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
  it("name the unit, the place and the amounts for recruitment (R2-R7, C8)", () => {
    expect(
      line({
        factionId: republic,
        kind: "training-completed",
        territoryId: territory("catalunya"),
        typeId: "militia-column" as UnitTypeId,
        unitId: militia
      })
    ).toBe("Militia column No. 3 finished training at Barcelona. It can move next turn.");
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
    ).toBe("Militia column No. 3 began training at Barcelona for 2 Funds and 3k Manpower. Ready in 1 turn.");
    expect(
      line({ factionId: republic, kind: "training-paused", territoryId: territory("catalunya"), unitId: militia })
    ).toContain("while Catalu\u00f1a is contested");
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
      "Militia column at Barcelona was not raised. The capital fell while the unit was training. Its payment is lost."
    );
    expect(
      line({
        kind: "replenish-applied",
        men: 700,
        order: { factionId: republic, kind: "replenish", unitId: militia },
        paid: amount(1, 1),
        recovered: true
      })
    ).toBe("Militia column No. 3 took in 700 men for 1 Funds and 1k Manpower and recovered its morale.");
    expect(
      line({
        kind: "replenish-applied",
        men: 1200,
        order: { factionId: republic, kind: "replenish", unitId: militia },
        paid: amount(1, 1),
        recovered: false
      })
    ).toBe("Militia column No. 3 took in 1,200 men for 1 Funds and 1k Manpower.");
    expect(
      line({
        kind: "replenish-cancelled",
        order: { factionId: republic, kind: "replenish", unitId: militia },
        refusal: { code: "unit-fought" },
        refund: amount(1)
      })
    ).toBe("Militia column No. 3 was not replenished. The unit fought a battle. 1 Funds refunded.");
  });

  it("name projects, sub-territories and amounts for the economy, keeping a forfeit's payment to its payer ($1-$8)", () => {
    expect(
      line({
        kind: "build-queued",
        order: { factionId: republic, kind: "build", project: hospital, subTerritoryId: sub("girona") },
        paid: amount(10),
        position: 0
      })
    ).toBe("Paid 10 Funds for Hospital at Girona. Work starts this turn.");
    expect(
      line({
        factionId: republic,
        kind: "build-progressed",
        progress: 1,
        project: farms,
        subTerritoryId: sub("girona"),
        turns: 3
      })
    ).toBe("Farms at Girona, 1 of 3 turns done.");
    expect(line({ factionId: republic, kind: "build-completed", project: farms, subTerritoryId: sub("lleida") })).toBe(
      "Farms at Lleida raised to level 2."
    );
    expect(
      line({ factionId: republic, kind: "build-completed", project: hospital, subTerritoryId: sub("girona") })
    ).toBe("Hospital built at Girona.");
    const forfeit: SystemOutcome = {
      kind: "build-forfeited",
      lost: amount(6),
      newHolder: south,
      previousHolder: republic,
      project: hospital,
      subTerritoryId: sub("malaga")
    };
    expect(line(forfeit, republic)).toBe(
      "Unfinished Hospital at M\u00e1laga passed from Republican Government to Southern Insurgent Command. The 6 Funds paid for it is lost."
    );
    expect(line(forfeit, south)).toBe(
      "Unfinished Hospital at M\u00e1laga passed from Republican Government to Southern Insurgent Command."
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
    ).toBe("Hospital at M\u00e1laga was not built. The district changed hands before work began. 6 Funds refunded.");
    expect(
      line({
        cut: amount(1, 3),
        cutSubTerritoryIds: [sub("barcelona")],
        factionId: republic,
        kind: "income",
        paid: amount(14, 27)
      })
    ).toBe("Income from territories held whole: +14 Funds \u00b7 +27k Manpower. Raids cut 1 Funds and 3k Manpower.");
  });

  it("name the target, the raider and what was hit for air missions (U2-U4)", () => {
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
      "Recon over Andaluc\u00eda. Its treasury, builds and recruits are visible until turn 3."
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
    ).toBe("Wad-Ras Infantry Regiment No. 1 withdrew from Andaluc\u00eda to Murcia.");
    expect(line({ after: 1, before: 2, kind: "rail-damaged", subTerritoryId: sub("cordoba") })).toBe(
      "Fighting damaged the railway at C\u00f3rdoba, from level 2 to 1."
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
    ).toBe("Wad-Ras Infantry Regiment No. 1 travelled Madrid \u2192 Valencia (rail).");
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
    ).toBe("Wad-Ras Infantry Regiment No. 1 stayed in Madrid. The trains at Madrid were full.");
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
      "Wad-Ras Infantry Regiment No. 1 stopped in Castilla-La Mancha on the way to Andaluc\u00eda. Southern Insurgent Command entered it, so it will defend it."
    );
    expect(
      line({ demoralized: false, factionId: republic, fatigue: 2, kind: "fatigue", unitId: unit("rep-wad-ras-1") })
    ).toBe("Wad-Ras Infantry Regiment No. 1 is tiring from the attack (fatigue 2).");
    expect(
      line({
        factionId: republic,
        generalId: "jose-miaja" as GeneralId,
        kind: "rallied",
        territoryId: territory("madrid"),
        unitIds: [unit("rep-wad-ras-1")]
      })
    ).toBe("Jos\u00e9 Miaja rallied 1 demoralized unit in Madrid.");
    expect(
      line({
        kind: "weather-rolled",
        turnNumber: 2,
        weather: { outcomes: { ["meseta" as WeatherZoneId]: "rain" as WeatherId }, roll: 12 }
      })
    ).toBe("Weather on turn 2: Meseta Rain.");
    expect(
      line({ arrivesOnTurn: 2, factionId: republic, generalId: "vicente-rojo" as GeneralId, kind: "replacement-due" })
    ).toBe("Vicente Rojo was called to command. He arrives on turn 2.");
    expect(
      line({
        generalId: "jose-miaja" as GeneralId,
        kind: "general-sacked",
        order: { factionId: republic, kind: "sack", unitId: unit("rep-general-miaja") }
      })
    ).toBe("Jos\u00e9 Miaja was relieved of command.");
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
      "Wad-Ras Infantry Regiment No. 1 and Militia column No. 3 stayed in Madrid. Valencia was too far to reach this turn."
    );
    expect(line({ ...held, reason: "port-landings" })).toContain("The port at Valencia had no room left.");
    expect(line({ ...held, reason: "amphibious-lane" })).toContain(
      "The sea lane to Valencia already carried a landing."
    );
    expect(
      line({
        factionId: republic,
        from: territory("andalucia"),
        kind: "path-surrender",
        men: 500,
        unitId: unit("rep-wad-ras-1")
      })
    ).toContain("was cut off in Andaluc\u00eda and surrendered");
    expect(
      line({
        factionId: republic,
        generalId: "jose-miaja" as GeneralId,
        kind: "general-died",
        territoryId: territory("madrid"),
        unitId: unit("rep-general-miaja")
      })
    ).toBe("Jos\u00e9 Miaja was killed when his unit broke in Madrid.");
    expect(
      line({
        factionId: republic,
        generalId: "vicente-rojo" as GeneralId,
        kind: "replacement-arrived",
        territoryId: territory("madrid"),
        unitId: unit("general-vicente-rojo")
      })
    ).toBe("Vicente Rojo took command in Madrid.");
    expect(
      line({
        factionId: south,
        interceptorIds: [],
        kind: "interception",
        lostUnitIds: [],
        raiderIds: [],
        territoryId: territory("andalucia")
      })
    ).toBe("Fighters intercepted enemy aircraft over Andaluc\u00eda.");
    expect(
      line({
        factionId: south,
        interceptorIds: [],
        kind: "interception",
        lostUnitIds: [unit("rep-breguet-bombers")],
        raiderIds: [],
        territoryId: territory("andalucia")
      })
    ).toBe("Fighters shot down 1 enemy aircraft over Andaluc\u00eda.");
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
    ).toBe("Militia column No. 3 lost 125 men to frostbite in Arag\u00f3n.");
    expect(line({ factionId: republic, heldUnitCount: 3, kind: "time-ran-out" })).toBe(
      "Republican Government's time ran out: 3 units held."
    );
    expect(line({ demoralized: true, factionId: republic, fatigue: 3, kind: "fatigue", unitId: militia })).toContain(
      "is demoralized"
    );
    expect(line({ demoralized: false, factionId: republic, fatigue: 0, kind: "fatigue", unitId: militia })).toBe(
      "Militia column No. 3 rested and is no longer fatigued."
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
    ).toBe("Hospital at Girona was not built. Needs 2 more Funds.");
    expect(line({ cut: {}, cutSubTerritoryIds: [], factionId: republic, kind: "income", paid: amount(14) })).toBe(
      "Income from territories held whole: +14 Funds."
    );
    expect(
      describeSystemOutcome(
        { factionId: republic, kind: "build-completed", project: farms, subTerritoryId: sub("lleida") },
        { scenario }
      )
    ).toBe("Farms at Lleida raised a level.");
    expect(
      line({
        kind: "build-queued",
        order: { factionId: republic, kind: "build", project: farms, subTerritoryId: sub("girona") },
        paid: amount(6),
        position: 2
      })
    ).toBe("Paid 6 Funds for Farms at Girona. It starts after 2 other builds.");
    expect(line({ kind: "weather-rolled", turnNumber: 2, weather: { outcomes: {}, roll: 12 } })).toBe(
      "The weather for turn 2 is set."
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
