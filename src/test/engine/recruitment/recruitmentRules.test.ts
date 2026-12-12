import { capitalOf } from "../../../main/engine/lookup";
import { describe, expect, it } from "vitest";
import { orderPrice, balanceLeft } from "../../../main/ai/orders/spending";
import { seededBattleDice, seededRollStreams } from "../../../main/engine/dice";
import { startDraft } from "../../../main/engine/phases/draft";
import { advanceTraining, payForRecruits, replenish } from "../../../main/engine/recruitment/phases";
import { replenishProblem, replenishQuote, validateReplenishOrder } from "../../../main/engine/recruitment/replenish";
import { holdsTerritory, recruitSiteProblem, recruitSlots } from "../../../main/engine/recruitment/sites";
import { typeLock, validateRecruitOrder } from "../../../main/engine/recruitment/typeLocks";
import { raisedFromId, raisedRecord, raisedUnitId } from "../../../main/engine/recruitment/unitIds";
import { unitOrder } from "../../../main/engine/board";
import { initialGameState } from "../../../main/engine/resolution";
import type {
  GameState,
  PlayerSubmission,
  Resources,
  Scenario,
  TerritoryId,
  UnitId,
  UnitState,
  UnitTypeId
} from "../../../main/engine/types";
import { faction, said, spainWithAir, territory, tiny, unit } from "../../support/support";
import { pinned } from "../../support/pinned";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/refusals";
import "../../../main/i18n/en/manifest";

/** The recruitment module's rules and engine parts, branch by branch. */

const scenario = pinned(spainWithAir());
const republic = faction("republic");
const north = faction("north");
const type = (id: string): UnitTypeId => id as UnitTypeId;
const typeOf = (id: string) => scenario.index.unitTypes.get(type(id))!;
const regimentId = unit("rep-sevilla-34");
const murcia = territory("murcia");
const funded = (state: GameState): GameState => ({
  ...state,
  treasuries: { ...state.treasuries, [republic]: { funds: 30, manpower: 30 } as Resources }
});

/** Spain with Murcia's capital removed from the index, as a scenario without sub-territories would read. */
function withoutCapital(target: Scenario, territoryId: TerritoryId): Scenario {
  const territories = new Map(target.index.territories);
  const entry = { ...territories.get(territoryId)! };
  delete (entry as { capitalSubTerritoryId?: unknown }).capitalSubTerritoryId;
  territories.set(territoryId, entry);
  return { ...target, index: { ...target.index, territories } };
}

describe("recruiting sites and types", () => {
  const start = initialGameState(scenario);

  it("says when recruiting is not part of the scenario, or the site is not held", () => {
    expect(
      said(tiny(), recruitSiteProblem(tiny(), initialGameState(tiny()), faction("red"), territory("westfold")))
    ).toMatch(/not part of this scenario/u);
    expect(said(scenario, recruitSiteProblem(scenario, start, north, murcia))).toBe(
      t("refusals.recruitNotHeld", { territory: "Murcia" })
    );
    expect(holdsTerritory(scenario, start, republic, murcia)).toBe(true);
    // A territory whose capital another faction holds is not held for recruiting.
    const lost: GameState = {
      ...start,
      subTerritories: {
        ...start.subTerritories,
        ["murcia" as never]: { ...start.subTerritories["murcia" as never]!, holder: north }
      }
    };
    expect(holdsTerritory(scenario, lost, republic, murcia)).toBe(false);
  });

  it("locks a type that cannot be recruited, and names the territory when it has no capital", () => {
    expect(
      typeLock(scenario, start, republic, murcia, typeOf("general")).refusals.map((refusal) => said(scenario, refusal))
    ).toEqual([t("refusals.cannotRecruit", { type: "General" })]);
    const capitalless = withoutCapital(scenario, murcia);
    expect(capitalOf(capitalless, murcia)).toBeUndefined();
    expect(holdsTerritory(capitalless, start, republic, murcia)).toBe(true);
    // No capital: no capital buildings, so a Barracks is missing "in Murcia" (the territory).
    expect(
      typeLock(capitalless, start, republic, murcia, typeOf("infantry-regiment")).refusals.map((refusal) =>
        said(capitalless, refusal)
      )
    ).toEqual([t("manifest.refusal.locked", { conditions: "Barracks in Murcia" })]);
    expect(recruitSlots(capitalless, start, murcia)).toBe(3);
  });

  it("counts every Factory level's extra Recruit order", () => {
    expect(recruitSlots(scenario, start, territory("catalunya"))).toBe(4);
    expect(recruitSlots(tiny(), initialGameState(tiny()), territory("westfold"))).toBe(0);
  });

  it("refuses unknown types and territories", () => {
    expect(
      validateRecruitOrder(scenario, start, {
        factionId: republic,
        kind: "recruit",
        territoryId: murcia,
        unitTypeId: type("dragoons")
      })
    ).toEqual({ ok: false, refusal: { code: "unknown-unit-type" } });
    expect(
      validateRecruitOrder(scenario, start, {
        factionId: republic,
        kind: "recruit",
        territoryId: territory("atlantis"),
        unitTypeId: type("militia-column")
      })
    ).toEqual({ ok: false, refusal: { code: "unknown-territory" } });
    expect(
      validateRecruitOrder(scenario, start, {
        factionId: republic,
        kind: "recruit",
        territoryId: murcia,
        unitTypeId: type("militia-column")
      })
    ).toEqual({ ok: true });
  });
});

describe("recruited unit ids", () => {
  it("reads back only well-formed ids of known factions and recruitable types, and records raised units", () => {
    expect(raisedFromId(scenario, "r_republic" as UnitId)).toBeUndefined();
    expect(raisedFromId(scenario, "x_republic_militia-column_1" as UnitId)).toBeUndefined();
    expect(raisedFromId(scenario, "r_republic_militia-column_0" as UnitId)).toBeUndefined();
    expect(raisedFromId(scenario, "r_republic_militia-column_one" as UnitId)).toBeUndefined();
    expect(raisedFromId(scenario, "r_atlantis_militia-column_1" as UnitId)).toBeUndefined();
    expect(raisedFromId(scenario, "r_republic_general_1" as UnitId)).toBeUndefined();
    const militia = raisedRecord(scenario, republic, type("militia-column"), 1);
    expect(militia?.id).toBe(raisedUnitId(republic, type("militia-column"), 1));
    expect(raisedRecord(scenario, republic, type("general"), 1)).toBeUndefined();
    const order = unitOrder(scenario, militia === undefined ? {} : { [militia.id]: militia });
    expect(order(raisedUnitId(republic, type("militia-column"), 1))).toBeGreaterThanOrEqual(scenario.units.length);
    expect(() => order("r_republic_dragoons_1" as UnitId)).toThrow(/unknown unit/);
  });
});

describe("who may replenish", () => {
  const start = funded(initialGameState(scenario));
  const regiment = start.units[regimentId]!;

  it("names every reason a unit cannot", () => {
    expect(
      validateReplenishOrder(scenario, start, { factionId: republic, kind: "replenish", unitId: unit("ghost") })
    ).toEqual({ ok: false, refusal: { code: "unknown-unit" } });
    expect(
      validateReplenishOrder(scenario, start, { factionId: north, kind: "replenish", unitId: regimentId })
    ).toEqual({ ok: false, refusal: { code: "unit-of-another-faction" } });
    // A unit with no definition is not in play: a programming error, not a refusal.
    expect(() => replenishProblem(scenario, start, { ...regiment, id: unit("ghost") })).toThrow(/unknown unit/);
    expect(
      said(
        tiny(),
        replenishProblem(tiny(), initialGameState(tiny()), Object.values(initialGameState(tiny()).units)[0]!)
      )
    ).toBe(t("refusals.replenishingUnavailable"));
    const fighters = start.units[unit("rep-ni52-fighters")]!;
    expect(said(scenario, replenishProblem(scenario, start, { ...fighters, strength: 1 }))).toBe(
      t("refusals.cannotReplenish", { type: "Fighter squadron" })
    );
    expect(
      said(
        scenario,
        replenishProblem(scenario, start, { ...regiment, strength: 100, territoryId: territory("navarra") })
      )
    ).toBe(t("refusals.replenishNotHeld"));
    expect(said(scenario, replenishProblem(scenario, start, regiment))).toBe(t("refusals.fullStrength"));
    expect(
      said(scenario, replenishProblem(scenario, start, { ...regiment, morale: { demoralized: true, quietTurns: 0 } }))
    ).toMatch(/recovers its morale by resting/u);
    expect(
      validateReplenishOrder(
        scenario,
        { ...start, units: { ...start.units, [regimentId]: { ...regiment, strength: 100 } } },
        { factionId: republic, kind: "replenish", unitId: regimentId }
      )
    ).toEqual({ ok: true });
  });

  it("quotes a recruited unit from the state's record, and refuses to guess at a unit it does not know", () => {
    const id = raisedUnitId(republic, type("infantry-regiment"), 3);
    const raised: UnitState = {
      factionId: republic,
      fatigue: 0,
      id,
      morale: { demoralized: false, quietTurns: 0 },
      strength: 100,
      territoryId: murcia
    };
    const state: GameState = {
      ...start,
      raised: { [id]: raisedFromId(scenario, id)! },
      units: { ...start.units, [id]: raised }
    };
    expect(replenishQuote(scenario, state, raised)?.men).toBe(350);
    expect(() => replenishQuote(scenario, state, { ...raised, id: unit("ghost") })).toThrow(/unknown unit/);
    expect(replenishQuote(tiny(), initialGameState(tiny()), raised)).toBeUndefined();
  });
});

describe("the recruitment engine parts, on their own", () => {
  const start = funded(initialGameState(scenario));
  const draftOf = (state: GameState, submissions: readonly PlayerSubmission[] = []) =>
    startDraft({
      dice: seededBattleDice(1, 1),
      scenario,
      start: state,
      streams: seededRollStreams(1, state.turnNumber),
      submissions
    });

  it("pays nothing, and changes nothing, without orders or training", () => {
    const draft = draftOf(start);
    expect(payForRecruits(draft)).toBe(draft);
    expect(replenish(draft)).toBe(draft);
    expect(advanceTraining({ ...draft, areaState: { ...draft.areaState, training: [] } })).toEqual({
      ...draft,
      areaState: { ...draft.areaState, training: [] }
    });
  });

  it("skips orders it cannot price: an unknown type or a unit no longer there", () => {
    const draft = draftOf(start, [
      {
        factionId: republic,
        orders: [
          { factionId: republic, kind: "recruit", territoryId: murcia, unitTypeId: type("dragoons") },
          { factionId: republic, kind: "replenish", unitId: unit("ghost") }
        ]
      }
    ]);
    const paid = payForRecruits(draft);
    expect(paid.events).toEqual([]);
    expect(paid.areaState.treasuries).toEqual(start.treasuries);
  });

  it("cancels with a refund when the unit fell back, and stops at full strength", () => {
    const worn: GameState = {
      ...start,
      units: { ...start.units, [regimentId]: { ...start.units[regimentId]!, strength: 500 } }
    };
    const order = { factionId: republic, kind: "replenish", unitId: regimentId } as const;
    const paid = payForRecruits(draftOf(worn, [{ factionId: republic, orders: [order] }]));
    const charged = paid.scratch.recruitment!.replenishing[0]!.paid;
    // The unit ends the turn elsewhere (a retreat with no battle of its own).
    const fell = replenish({
      ...paid,
      armies: { ...paid.armies, [regimentId]: { ...paid.armies[regimentId]!, territoryId: territory("valencia") } }
    });
    expect(fell.events.at(-1)).toEqual({
      kind: "replenish-cancelled",
      order,
      refusal: { code: "unit-fell-back" },
      refund: charged
    });
    expect(fell.areaState.treasuries[republic]).toEqual(worn.treasuries[republic]);
    // It took men from elsewhere meanwhile: only what is still missing joins.
    const topped = replenish({
      ...paid,
      armies: { ...paid.armies, [regimentId]: { ...paid.armies[regimentId]!, strength: 700 } }
    });
    expect(topped.events.at(-1)).toMatchObject({ kind: "replenish-applied", men: 75 });
    expect(topped.armies[regimentId]!.strength).toBe(775);
  });

  it("keeps training in a territory without a capital while its faction controls it, and loses it otherwise", () => {
    const capitalless = withoutCapital(scenario, murcia);
    const item = {
      factionId: republic,
      paid: {},
      paused: false,
      territoryId: murcia,
      turnsLeft: 2,
      typeId: type("infantry-regiment"),
      unitId: raisedUnitId(republic, type("infantry-regiment"), 1)
    };
    const draft = {
      ...startDraft({
        dice: seededBattleDice(1, 1),
        scenario: capitalless,
        start,
        streams: seededRollStreams(1, 1),
        submissions: []
      })
    };
    const training = { ...draft, areaState: { ...draft.areaState, training: [item] } };
    expect(advanceTraining(training).areaState.training).toEqual([{ ...item, turnsLeft: 1 }]);
    const lost = {
      ...training,
      control: {
        ...training.control,
        control: { ...training.control.control, [murcia]: { factionId: north, kind: "controlled" as const } }
      }
    };
    expect(advanceTraining(lost).areaState.training).toEqual([]);
    const shared = {
      ...training,
      control: {
        ...training.control,
        control: {
          ...training.control.control,
          [murcia]: { factionIds: [republic, north], kind: "contested" as const }
        }
      }
    };
    expect(advanceTraining(shared).events.some((event) => event.kind === "training-refunded")).toBe(false);
    const gone = {
      ...training,
      control: {
        ...training.control,
        control: { ...training.control.control, [murcia]: { factionIds: [north], kind: "contested" as const } }
      }
    };
    expect(advanceTraining(gone).areaState.training).toEqual([]);
    // An item whose id names no recruitable type is dropped when it finishes.
    const odd = {
      ...training,
      areaState: { ...training.areaState, training: [{ ...item, turnsLeft: 1, unitId: unit("odd") }] }
    };
    expect(advanceTraining(odd).areaState.training).toEqual([]);
    expect(advanceTraining(odd).armies[unit("odd")]).toBeUndefined();
  });
});

describe("the computer player's prices", () => {
  const start = funded(initialGameState(scenario));
  const worn: GameState = {
    ...start,
    units: { ...start.units, [regimentId]: { ...start.units[regimentId]!, strength: 100 } }
  };
  const context = {
    factionId: republic,
    memory: {},
    planned: [],
    random: { next: () => 0 } as never,
    scenario,
    state: worn
  };

  it("prices Build, Recruit and Replenish orders, and nothing else", () => {
    expect(
      orderPrice(context, {
        factionId: republic,
        kind: "build",
        project: { buildingId: "hospital", kind: "building" } as never,
        subTerritoryId: "murcia" as never
      })
    ).toEqual({ funds: 6 });
    expect(
      orderPrice(context, {
        factionId: republic,
        kind: "build",
        project: { buildingId: "castle", kind: "building" } as never,
        subTerritoryId: "murcia" as never
      })
    ).toEqual({});
    expect(
      orderPrice(context, {
        factionId: republic,
        kind: "recruit",
        territoryId: murcia,
        unitTypeId: type("militia-column")
      })
    ).toEqual({ funds: 2, manpower: 3 });
    expect(
      orderPrice(context, { factionId: republic, kind: "recruit", territoryId: murcia, unitTypeId: type("dragoons") })
    ).toEqual({});
    expect(orderPrice(context, { factionId: republic, kind: "replenish", unitId: regimentId })).toEqual(
      replenishQuote(scenario, worn, worn.units[regimentId]!)!.cost
    );
    expect(orderPrice(context, { factionId: republic, kind: "replenish", unitId: unit("ghost") })).toEqual({});
    expect(
      orderPrice(context, {
        factionId: republic,
        from: murcia,
        kind: "move",
        to: territory("valencia"),
        unitId: regimentId
      })
    ).toEqual({});
  });

  it("leaves the balance less what the planned orders cost, Replenish priced in turn", () => {
    const planned = [
      { factionId: republic, kind: "recruit", territoryId: murcia, unitTypeId: type("militia-column") } as const,
      { factionId: republic, kind: "replenish", unitId: regimentId } as const,
      { factionId: republic, kind: "replenish", unitId: unit("ghost") } as const
    ];
    const cost = replenishQuote(scenario, worn, worn.units[regimentId]!)!.cost as Record<string, number>;
    expect(balanceLeft({ ...context, planned })).toEqual({
      funds: 28 - (cost["funds"] ?? 0),
      manpower: 27 - (cost["manpower"] ?? 0)
    });
  });
});
