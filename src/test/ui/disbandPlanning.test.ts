import { describe, expect, it } from "vitest";
import { inPoints, inThousandths } from "../../main/engine/carry";
import { projectedHoldings } from "../../main/engine/economy/upkeep";
import { initialGameState } from "../../main/engine/resolution";
import type {
  GameState,
  ResourceId,
  Scenario,
  TerritoryId,
  TrainingItem,
  UnitId,
  UnitState,
  UnitTypeId
} from "../../main/engine/types";
import { ledgersFor } from "../../main/presentation/economy/ledger";
import {
  chooseTarget,
  digIn,
  giveOrder,
  offersHere,
  openSubject,
  placeCursor,
  placeUnitIds,
  planDisband,
  type PlanningSession,
  planOrders,
  proposalTargets,
  propose,
  removeEntries,
  replenishHere,
  setRecruitQuantity,
  submittedDraftOrders,
  toggleForce,
  unitKey,
  unitOrderOf,
  unitsOrdered,
  withCursor
} from "../../main/state/planning";
import { type Draft, emptyDraft } from "../../main/state/session";
import { withoutFundsUpkeep } from "../support/pinned";
import { endedWith, faction, recordOf, spainWithAir, testGame, timedOutWith, told } from "../support/support";
import { draftOf, shapeOf } from "../support/drafts";
import { t } from "../../main/i18n";
import "../../main/i18n/en/app";
import "../../main/i18n/en/feedback";
import "../../main/i18n/en/refusals";

/** Disband, the upkeep refusals and the Upkeep row on the planning screen. */

const scenario = spainWithAir();
/** Manpower alone has an upkeep, so Funds are a resource that no upkeep takes. */
const manpowerOnly = withoutFundsUpkeep(scenario);
const noUpkeep: Scenario = { ...scenario };
delete (noUpkeep as { upkeep?: unknown }).upkeep;
const republic = faction("republic");
const manpower = "manpower" as ResourceId;
const madrid = "madrid" as TerritoryId;
const militiaType = "militia-column" as UnitTypeId;
const initial = initialGameState(scenario);
const typeIdOf = (unit: UnitState): string => scenario.index.units.get(unit.id)?.type ?? "";
const kindOf = (unit: UnitState): string => scenario.index.unitTypes.get(typeIdOf(unit) as UnitTypeId)?.kind ?? "";
const own = (kind: string): UnitState[] =>
  Object.values(initial.units).filter((unit) => unit.factionId === republic && kindOf(unit) === kind);
const inMadrid = own("ground").filter((unit) => unit.territoryId === madrid);
const [first, second] = inMadrid as [UnitState, UnitState];
const plane = own("air")[0]!;
const stock = (funds: number, men: number): GameState => ({
  ...initial,
  treasuries: { ...initial.treasuries, [republic]: { ["funds" as ResourceId]: funds, [manpower]: men } }
});
const planning = (state: GameState = stock(80, 80), draft: Draft = emptyDraft): PlanningSession => ({
  draft,
  factionId: republic,
  game: { assignments: {}, history: [], ready: [], scenarioId: scenario.id, gameId: testGame, state },
  phase: "planning"
});
/** Next turn's stock is exactly `points` when nothing is planned. */
const leaving = (points: number): GameState => {
  const base = projectedHoldings(scenario, stock(80, 0), republic, [])[manpower] ?? 0;
  const whole = Math.ceil(points - base / 1000);
  return { ...stock(80, whole), carry: { [republic]: { [manpower]: whole * 1000 + base - points * 1000 } } };
};

describe("planning a Disband", () => {
  const general = Object.values(initial.units).find(
    (unit) => unit.factionId === republic && kindOf(unit) === "general"
  )!;
  const disbandOffer = (session: PlanningSession) =>
    offersHere(scenario, session).find((offer) => offer.kind === "disband");
  /** Madrid's card with these units chosen. */
  const select = (...units: readonly UnitState[]): PlanningSession =>
    planning(undefined, draftOf({ selectedTerritoryId: madrid, selectedUnitIds: units.map(({ id }) => id) }));
  const disbanding = (session: PlanningSession): readonly UnitId[] =>
    shapeOf(session).disbands.map(({ unitId }) => unitId);

  it("is offered for ground units and aircraft, wherever they stand, and not for generals", () => {
    expect(disbandOffer(withCursor(planning(), placeCursor(madrid, [first.id])))?.availability.ok).toBe(true);
    expect(disbandOffer(openSubject(planning(), { kind: "unit", unitId: plane.id }))?.availability.ok).toBe(true);
    expect(disbandOffer(openSubject(planning(), { kind: "unit", unitId: general.id }))?.availability.ok).not.toBe(true);
    const refused = planDisband(scenario, planning(initial, emptyDraft), [
      Object.values(initial.units).find((unit) => unit.factionId !== republic)!.id
    ]);
    expect(shapeOf(refused).disbands).toEqual([]);
    expect(told(scenario, refused.draft.feedback)).toBe(t("refusals.unitOfAnotherFaction"));
  });

  it("is one order for the units chosen, leaving out their general", () => {
    expect(disbandOffer(select(general))?.availability.ok).not.toBe(true);
    // A place's general is among its units: he stays, and only he.
    expect(disbandOffer(select(first, general))?.unitIds).toEqual([first.id]);
    const withGeneral = giveOrder(scenario, propose(scenario, select(first, general), "disband"));
    expect(disbanding(withGeneral)).toEqual([first.id]);
    expect(shapeOf(withGeneral).selectedUnitIds).not.toContain(first.id);
    const ordered = giveOrder(scenario, propose(scenario, select(first, second), "disband"));
    expect(disbanding(ordered)).toEqual([first.id, second.id]);
    expect(shapeOf(ordered).selectedUnitIds).not.toContain(first.id);
    expect(shapeOf(ordered).selectedUnitIds).not.toContain(second.id);
    expect(told(scenario, ordered.draft.feedback)).toBe(t("feedback.disbandPlanned", { count: 2 }));
    // Taken back one by one, and refused as a whole when one of them can't.
    expect(disbanding(removeEntries(scenario, ordered, [unitKey(first.id)]))).toEqual([second.id]);
    const refused = planDisband(scenario, select(first, general), [first.id, general.id]);
    expect(shapeOf(refused).disbands).toEqual([]);
    expect(told(scenario, refused.draft.feedback)).toBe(t("refusals.cannotDisband", { type: "General" }));
  });

  it("replaces the unit's other order, leaves the units chosen and closes a target list", () => {
    const session = planning(
      undefined,
      draftOf({
        selectedTerritoryId: madrid,
        selectedUnitIds: [first.id, second.id],
        stage: { orderKind: "move", step: "choose-destination" },
        orders: [{ factionId: republic, from: madrid, kind: "move", to: "valencia" as TerritoryId, unitId: first.id }],
        replenishments: [{ factionId: republic, kind: "replenish", unitId: second.id }]
      })
    );
    const disbanded = planDisband(scenario, session, [first.id]);
    const { draft } = disbanded;
    expect(shapeOf(disbanded).orders).toEqual([]);
    expect(shapeOf(disbanded).replenishments).toEqual([{ factionId: republic, kind: "replenish", unitId: second.id }]);
    expect(shapeOf(disbanded).selectedUnitIds).toEqual([second.id]);
    expect(shapeOf(disbanded).stage).toBeUndefined();
    expect(shapeOf(disbanded).disbands).toEqual([{ factionId: republic, kind: "disband", unitId: first.id }]);
    expect(told(scenario, draft.feedback)).toBe(t("feedback.disbandPlanned", { count: 1 }));
    expect(unitOrderOf(draft.plan, first.id)?.kind).toBe("disband");
    expect(unitOrderOf(emptyDraft.plan, first.id)).toBeUndefined();
  });

  it("counts as the unit's order, and clearing it brings back the standing order", () => {
    const session = withCursor(planDisband(scenario, planning(), [first.id]), placeCursor(madrid));
    expect([...unitsOrdered(session.draft.plan, "disband")]).toEqual([first.id]);
    expect(placeUnitIds(session)).not.toContain(first.id);
    const undone = removeEntries(scenario, session, [unitKey(first.id)]);
    expect(shapeOf(undone).disbands).toEqual([]);
    expect([...unitsOrdered(undone.draft.plan, "disband")]).toEqual([]);
  });

  it("gives way to any other order the unit takes", () => {
    const ordered = planDisband(scenario, planDisband(scenario, planning(), [first.id]), [plane.id]);
    const selected = withCursor(ordered, placeCursor(madrid, [first.id]));
    expect(shapeOf(digIn(scenario, selected, [first.id])).disbands).toEqual([
      { factionId: republic, kind: "disband", unitId: plane.id }
    ]);
    const worn: GameState = {
      ...ordered.game.state,
      units: { ...ordered.game.state.units, [first.id]: { ...first, strength: first.strength - 100 } }
    };
    const replenished = replenishHere(scenario, { ...selected, game: { ...selected.game, state: worn } });
    expect(shapeOf(replenished).replenishments).toHaveLength(1);
    expect(shapeOf(replenished).disbands).toHaveLength(1);
    const held = (id: TerritoryId): boolean => {
      const control = initial.control[id];
      return control?.kind === "controlled" && control.factionId === republic;
    };
    const target = scenario.index.neighbors.get(madrid)!.find((neighbor) => held(neighbor.territoryId))!.territoryId;
    const reinforcing = toggleForce(
      scenario,
      propose(scenario, withCursor(ordered, placeCursor(target)), "reinforce"),
      madrid
    );
    const mustered = giveOrder(scenario, reinforcing);
    expect(unitOrderOf(mustered.draft.plan, first.id)?.kind).toBe("move");
    expect(shapeOf(mustered).disbands).toEqual([{ factionId: republic, kind: "disband", unitId: plane.id }]);
    const mission = scenario.index.unitTypes.get(typeIdOf(plane) as UnitTypeId)!.air!.missions[0]!;
    expect(mission).toBeDefined();
    const flyingFrom = propose(scenario, openSubject(ordered, { kind: "unit", unitId: plane.id }), mission);
    const over = proposalTargets(scenario, flyingFrom).find((offer) => offer.availability.ok)?.target;
    if (over === undefined) throw new Error("No target in range.");
    const flying = giveOrder(scenario, chooseTarget(scenario, flyingFrom, over));
    expect(unitOrderOf(flying.draft.plan, plane.id)?.kind).toBe("air-mission");
    expect(shapeOf(flying).disbands).toEqual([{ factionId: republic, kind: "disband", unitId: first.id }]);
    const grounded = planDisband(
      scenario,
      {
        ...ordered,
        draft: draftOf({
          airOrders: [
            {
              factionId: republic,
              kind: "air-mission",
              mission: { kind: "patrol", territoryId: madrid },
              unitId: plane.id
            }
          ]
        })
      },
      [plane.id]
    );
    expect(shapeOf(grounded).airOrders).toEqual([]);
  });

  it("is submitted at End Turn and when time runs out", () => {
    const session = planDisband(scenario, planning(), [first.id]);
    expect(planOrders(session.draft.plan)).toEqual([{ factionId: republic, kind: "disband", unitId: first.id }]);
    const record = recordOf(
      {
        ...session,
        game: {
          ...session.game,
          assignments: Object.fromEntries(scenario.factions.map(({ id }) => [id, "local-human"]))
        }
      },
      scenario,
      5
    );
    const orders = [{ factionId: republic, kind: "disband", unitId: first.id }];
    expect(endedWith(scenario, record, republic, submittedDraftOrders(session.draft)).orders[republic]).toEqual({
      ended: true,
      orders,
      revision: 1
    });
    expect(timedOutWith(scenario, record, republic, submittedDraftOrders(session.draft)).orders[republic]).toEqual({
      ended: true,
      orders,
      revision: 1,
      timedOut: true
    });
  });
});

describe("upkeep refusals while planning", () => {
  const reason = "Next turn's upkeep would leave you short of Manpower.";

  it("refuses a recruit that next turn's stock cannot cover, unless a planned Disband makes room", () => {
    const price =
      (scenario.index.unitTypes.get(militiaType)!.recruit!.cost[manpower] ?? 0) +
      (scenario.index.unitTypes.get(militiaType)!.upkeep[manpower] ?? 0);
    const session = planning(leaving(price - 0.1));
    const refused = setRecruitQuantity(scenario, session, madrid, militiaType, 1);
    expect(shapeOf(refused).recruits).toEqual([]);
    expect(told(scenario, refused.draft.feedback)).toBe(reason);
    const roomy = planDisband(scenario, session, [
      inMadrid.find(
        (unit) => (scenario.index.unitTypes.get(typeIdOf(unit) as UnitTypeId)!.upkeep[manpower] ?? 0) >= 0.25
      )!.id
    ]);
    const accepted = setRecruitQuantity(scenario, roomy, madrid, militiaType, 1);
    expect(shapeOf(accepted).recruits).toHaveLength(1);
    // Taking one away is never refused, even while short.
    const short = planning(stock(0, 0), draftOf({ recruits: shapeOf(accepted).recruits }));
    expect(shapeOf(setRecruitQuantity(scenario, short, madrid, militiaType, 0)).recruits).toEqual([]);
  });

  it("replenishes none of the units whose Replenish the stock cannot cover, and says so", () => {
    const worn = (state: GameState): GameState => ({
      ...state,
      units: {
        ...state.units,
        ...Object.fromEntries(
          [first, second].map((unit) => [unit.id, { ...unit, strength: Math.ceil(unit.strength / 2) }])
        )
      }
    });
    const selected: Draft = draftOf({ selectedTerritoryId: madrid, selectedUnitIds: [first.id, second.id] });
    expect(shapeOf(replenishHere(scenario, planning(worn(leaving(40)), selected))).replenishments).toHaveLength(2);
    // A hundred columns finish training: the stock pays the price, but next turn's does not cover the upkeep.
    const item: TrainingItem = {
      factionId: republic,
      paid: {},
      paused: false,
      territoryId: madrid,
      turnsLeft: 1,
      typeId: militiaType,
      unitId: "r_republic_militia-column_9" as UnitId
    };
    const rich = planning(worn({ ...stock(80, 80), training: Array.from({ length: 100 }, () => item) }), selected);
    const refused = replenishHere(scenario, rich);
    expect(shapeOf(refused).replenishments).toEqual([]);
    expect(told(scenario, refused.draft.feedback)).toBe(reason);
  });
});

describe("the Upkeep row", () => {
  it("lists each type, and now plus next turn is the projection to the thousandth", () => {
    const worn: GameState = {
      ...stock(80, 80),
      carry: { [republic]: { [manpower]: 375 } },
      units: { ...initial.units, [second.id]: { ...second, strength: second.strength - 100 } }
    };
    const disbands = [{ factionId: republic, kind: "disband" as const, unitId: first.id }];
    const recruits = [{ factionId: republic, kind: "recruit" as const, territoryId: madrid, unitTypeId: militiaType }];
    const replenishments = [
      { factionId: republic, kind: "replenish" as const, unitId: second.id },
      { factionId: republic, kind: "replenish" as const, unitId: "gone" as UnitId }
    ];
    const projected = inPoints(
      projectedHoldings(scenario, worn, republic, [...disbands, ...recruits, ...replenishments])
    );
    for (const ledger of ledgersFor(scenario, worn, republic, [...disbands, ...recruits, ...replenishments])) {
      expect(inThousandths({ [ledger.resourceId]: ledger.now + ledger.total })).toEqual(
        inThousandths({ [ledger.resourceId]: projected[ledger.resourceId] ?? 0 })
      );
    }
    const ledger = ledgersFor(scenario, worn, republic, [...disbands, ...recruits, ...replenishments]).find(
      (entry) => entry.resourceId === manpower
    )!;
    const upkeep = ledger.rows.find((row) => row.key === "upkeep")!;
    expect(upkeep.note).toMatch(/^\d+ units$/u);
    expect(upkeep.lines!.map((line) => line.value)).toEqual(
      [...upkeep.lines!.map((line) => line.value)].sort((a, b) => a - b)
    );
    expect(upkeep.lines!.find((line) => line.key === militiaType)?.label).toMatch(/^Militia column, \d+ at 1\.5k$/u);
    expect(ledger.rows.find((row) => row.key === "carried")?.note).toBe(t("app.ledger.carriedNote"));
    expect(ledger.rows.find((row) => row.key === "replenish")?.note).toBe(t("app.ledger.replenishNote", { count: 1 }));
  });

  it('reads "none" for a resource no upkeep takes, "1 unit" for one, and says so without upkeep', () => {
    const alone: GameState = { ...initial, units: { [first.id]: first } };
    const [funds, men] = ledgersFor(manpowerOnly, alone, republic, []);
    expect(funds!.rows.find((row) => row.key === "upkeep")).toMatchObject({ note: "none", value: 0 });
    expect(men!.rows.find((row) => row.key === "upkeep")?.note).toBe("1 unit");
    expect(men!.rows.some((row) => row.key === "carried")).toBe(false);
    expect(ledgersFor(noUpkeep, initial, republic, [])[1]!.rows.find((row) => row.key === "upkeep")?.note).toBe(
      t("app.ledger.upkeepNone")
    );
  });
});
