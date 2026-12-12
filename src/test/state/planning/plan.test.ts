import { describe, expect, it } from "vitest";
import { initialGameState } from "../../../main/engine/resolution";
import type {
  AirMissionOrder,
  BuildingId,
  BuildOrder,
  DisbandOrder,
  GameState,
  MoveOrder,
  RecruitOrder,
  ResourceId,
  SackOrder,
  SubTerritoryId,
  UnitTypeId
} from "../../../main/engine/types";
import {
  airOrdersOf,
  backOut,
  type Cursor,
  emptyDraft,
  emptyPlan,
  entriesOfKind,
  keyOf,
  movesOf,
  omit,
  openSubject,
  ordersOfKind,
  placeCursor,
  planFromOrders,
  type PlanningSession,
  planOrders,
  propose,
  removeEntries,
  removeKeys,
  selectedAircraftOf,
  selectedTerritoryOf,
  selectedUnitIdsOf,
  setEntries,
  stageOf,
  unitKey,
  unitOrderOf,
  unitsOrdered,
  withOrders,
  withoutProposal
} from "../../../main/state/planning";
import { draftOf } from "../../support/drafts";
import { faction, move, spainId, spainWithAir, territory, testGame, told, unit } from "../../support/support";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/feedback";

/** The plan, keyed, apart from the cursor. */

const republic = faction("republic");
const recruit = (where: string, type = "militia-column"): RecruitOrder => ({
  factionId: republic,
  kind: "recruit",
  territoryId: territory(where),
  unitTypeId: type as UnitTypeId
});
const build = (where: string, buildingId: string): BuildOrder => ({
  factionId: republic,
  kind: "build",
  project: { buildingId: buildingId as BuildingId, kind: "building" },
  subTerritoryId: where as SubTerritoryId
});
const disband = (id: string): DisbandOrder => ({ factionId: republic, kind: "disband", unitId: unit(id) });
const sack: SackOrder = { factionId: republic, kind: "sack", unitId: unit("rep-general-miaja") };
const flight: AirMissionOrder = {
  factionId: republic,
  kind: "air-mission",
  mission: { kind: "patrol", territoryId: territory("madrid") },
  unitId: unit("rep-ni52-fighters")
};
const march: MoveOrder = move("republic", "rep-wad-ras-1", "madrid", "aragon");

function planning(state: GameState, draft = emptyDraft): PlanningSession {
  return {
    draft,
    factionId: republic,
    game: { assignments: {}, history: [], ready: [], scenarioId: spainId, gameId: testGame, state },
    phase: "planning"
  };
}

describe("the plan's keys", () => {
  it("keys a unit's order by its unit, and Recruit and Build orders by the lowest free slot at their place", () => {
    expect(keyOf(march, emptyPlan)).toBe("unit:rep-wad-ras-1");
    expect(keyOf(sack, emptyPlan)).toBe("unit:rep-general-miaja");
    expect(keyOf(recruit("madrid"), emptyPlan)).toBe("recruit:madrid:0");
    const two = withOrders(emptyPlan, [
      recruit("madrid"),
      recruit("madrid"),
      recruit("valencia"),
      build("madrid", "fortifications")
    ]);
    expect(two.entries.map((entry) => entry.key)).toEqual([
      "recruit:madrid:0",
      "recruit:madrid:1",
      "recruit:valencia:0",
      "build:madrid:0"
    ]);
    expect(keyOf(build("madrid", "depot"), two)).toBe("build:madrid:1");
    // A slot freed is taken again before a new one.
    expect(keyOf(recruit("madrid"), removeKeys(two, ["recruit:madrid:0"]))).toBe("recruit:madrid:0");
  });

  it("replaces an entry where it stands, appends a new one, and returns the same plan when nothing changes", () => {
    const plan = withOrders(emptyPlan, [march, disband("rep-covadonga-4")]);
    expect(setEntries(plan, [])).toBe(plan);
    const replaced = setEntries(plan, [
      { key: unitKey(unit("rep-wad-ras-1")), order: disband("rep-wad-ras-1") },
      { key: unitKey(sack.unitId), order: sack }
    ]);
    expect(planOrders(replaced)).toEqual([disband("rep-wad-ras-1"), disband("rep-covadonga-4"), sack]);
    expect(removeKeys(plan, ["unit:nobody"])).toBe(plan);
    expect(planOrders(removeKeys(replaced, [unitKey(unit("rep-covadonga-4"))]))).toEqual([
      disband("rep-wad-ras-1"),
      sack
    ]);
  });

  it("rebuilds what was saved, in the order given", () => {
    const saved = [recruit("madrid"), march, build("madrid", "fortifications"), recruit("madrid"), flight, sack];
    expect(planOrders(planFromOrders(saved))).toEqual(saved);
    expect(planFromOrders([])).toBe(emptyPlan);
    expect(emptyDraft).toEqual({ cursor: {}, plan: emptyPlan });
  });

  it("reads the plan by kind and by unit", () => {
    const withdrawal = { ...move("republic", "rep-vitoria-8", "andalucia", "murcia"), kind: "withdraw" as const };
    const plan = planFromOrders([recruit("madrid"), march, flight, withdrawal, sack, disband("rep-covadonga-4")]);
    expect(movesOf(plan)).toEqual([march, withdrawal]);
    expect(airOrdersOf(plan)).toEqual([flight, sack]);
    expect(ordersOfKind(plan, "recruit")).toEqual([recruit("madrid")]);
    expect(entriesOfKind(plan, "disband").map((entry) => entry.key)).toEqual(["unit:rep-covadonga-4"]);
    expect(unitOrderOf(plan, unit("rep-wad-ras-1"))).toEqual(march);
    expect(unitOrderOf(plan, unit("nobody"))).toBeUndefined();
    expect([...unitsOrdered(plan, "move", "withdraw")]).toEqual(["rep-wad-ras-1", "rep-vitoria-8"]);
  });
});

describe("the cursor", () => {
  const state = initialGameState(spainWithAir());
  const bomber = unit("rep-breguet-bombers");

  it("reads where an order being given stands", () => {
    expect(stageOf(emptyDraft)).toBeUndefined();
    const place = { kind: "place", territoryId: territory("madrid") } as const;
    const at = (cursor: Cursor) => stageOf({ ...emptyDraft, cursor });
    expect(at({ proposal: { action: "move", subject: place, unitIds: [] } })).toEqual({
      orderKind: "move",
      step: "choose-destination"
    });
    expect(
      at({
        proposal: {
          action: "move",
          subject: place,
          target: { kind: "territory", territoryId: territory("aragon") },
          unitIds: []
        }
      })
    ).toBeUndefined();
    expect(at({ proposal: { action: "dig-in", subject: place, unitIds: [] } })).toBeUndefined();
    expect(
      at({ proposal: { action: "sack", subject: { kind: "unit", unitId: bomber }, unitIds: [bomber] } })
    ).toBeUndefined();
    expect(at({ proposal: { action: "raid", subject: { kind: "unit", unitId: bomber }, unitIds: [bomber] } })).toEqual({
      mission: "raid",
      step: "choose-target"
    });
    expect(
      at({
        proposal: {
          action: "raid",
          subject: { kind: "unit", unitId: bomber },
          target: { kind: "territory", territoryId: territory("aragon") },
          unitIds: [bomber]
        }
      })
    ).toEqual({ mission: "raid", step: "choose-target", territoryId: "aragon" });
  });

  it("reads the place and the aircraft it is on", () => {
    const on = (cursor: Cursor) => planning(state, { ...emptyDraft, cursor });
    expect(selectedTerritoryOf(on({}))).toBeUndefined();
    expect(selectedTerritoryOf(on(placeCursor(territory("valencia"))))).toBe("valencia");
    expect(selectedTerritoryOf(on({ subject: { kind: "unit", unitId: bomber } }))).toBe(
      state.units[bomber]?.territoryId
    );
    expect(selectedTerritoryOf(on({ subject: { kind: "unit", unitId: unit("nobody") } }))).toBeUndefined();
    expect(selectedAircraftOf(on({ subject: { kind: "unit", unitId: bomber } }).draft)).toBe(bomber);
    expect(selectedAircraftOf(on(placeCursor(territory("valencia"))).draft)).toBeUndefined();
    // A Fly proposal applies to its aircraft, never to the place's armies.
    expect(
      selectedUnitIdsOf(
        on({ proposal: { action: "raid", subject: { kind: "unit", unitId: bomber }, unitIds: [bomber] } })
      )
    ).toEqual([bomber]);
  });

  it("keeps an aircraft open when it stands down with no mission to clear", () => {
    const open = openSubject(planning(state), { kind: "unit", unitId: bomber });
    expect(backOut(open)).toBe(open);
    expect(removeEntries(spainWithAir(), open, [unitKey(bomber)]).draft).toEqual(open.draft);
  });

  it("builds and trims cursors without touching the plan", () => {
    expect(placeCursor(undefined)).toEqual({});
    expect(placeCursor(undefined, [bomber])).toEqual({ chosenUnitIds: [bomber] });
    expect(placeCursor(territory("madrid"), [])).toEqual({
      chosenUnitIds: [],
      subject: { kind: "place", territoryId: "madrid" }
    });
    const bare: Cursor = placeCursor(territory("madrid"));
    expect(withoutProposal(bare)).toBe(bare);
    expect(
      withoutProposal({
        ...bare,
        proposal: { action: "move", subject: { kind: "place", territoryId: territory("madrid") }, unitIds: [] }
      })
    ).toEqual(bare);
    expect(omit({ a: 1, b: 2 }, "b")).toEqual({ a: 1 });
  });
});

describe("the order-given feedback", () => {
  const scenario = spainWithAir();
  it("says what was given, and where", () => {
    const at = territory("aragon");
    const units = [unit("rep-wad-ras-1"), unit("rep-covadonga-4")];
    expect(told(scenario, { code: "order-given", order: "move", territoryId: at, unitIds: units })).toBe(
      t("feedback.moveGiven", { count: 2, place: "Aragón" })
    );
    expect(
      told(scenario, { code: "order-given", order: "withdraw", territoryId: at, unitIds: units.slice(0, 1) })
    ).toBe(t("feedback.withdrawGiven", { count: 1, place: "Aragón" }));
    expect(
      told(scenario, {
        code: "order-given",
        order: "air-mission",
        territoryId: at,
        unitIds: [unit("rep-breguet-bombers")]
      })
    ).toMatch(/ flies over Aragón\.$/u);
    expect(told(scenario, { code: "order-given", order: "sack", unitIds: [unit("rep-general-miaja")] })).toMatch(
      / goes at the end of the turn\.$/u
    );
  });
});

describe("Remove: the one way to take an order out", () => {
  const scenario = spainWithAir();
  const start = initialGameState(scenario);
  const state: GameState = {
    ...start,
    treasuries: { ...start.treasuries, [republic]: { ...start.treasuries[republic], funds: 999 } }
  };

  it("drops a later build the money left no longer covers once another goes", () => {
    const airfield = build("cantabria", "airfield");
    const paved = build("madrid", "paved-airfield");
    const militia = recruit("catalunya");
    const price = (scenario.index.unitTypes.get(militia.unitTypeId)?.recruit?.cost["funds" as ResourceId] ?? 0) + 4;
    const withFunds = (funds: number): PlanningSession =>
      planning(
        { ...state, treasuries: { ...state.treasuries, [republic]: { ...state.treasuries[republic], funds } } },
        draftOf({ builds: [airfield, paved], recruits: [militia] })
      );
    expect(planOrders(removeEntries(scenario, withFunds(price), ["build:cantabria:0"]).draft.plan)).toEqual([
      militia,
      paved
    ]);
    expect(planOrders(removeEntries(scenario, withFunds(price - 1), ["build:cantabria:0"]).draft.plan)).toEqual([
      militia
    ]);
    // Taking out an order that is no build leaves the builds as they are.
    expect(planOrders(removeEntries(scenario, withFunds(price - 1), ["recruit:catalunya:0"]).draft.plan)).toEqual([
      airfield,
      paved
    ]);
  });

  it("opens no Move for units chosen on no place", () => {
    const nowhere = planning(state, draftOf({ selectedUnitIds: [unit("rep-wad-ras-1")] }));
    const refused = propose(scenario, nowhere, "move");
    expect(refused).toBe(nowhere);
    expect(stageOf(refused.draft)).toBeUndefined();
  });

  it("closes a proposal about a unit whose order goes, and leaves one about others", () => {
    const choosing = planning(
      state,
      draftOf({
        orders: [march],
        selectedTerritoryId: territory("madrid"),
        selectedUnitIds: [unit("rep-wad-ras-1")],
        stage: { orderKind: "move", step: "choose-destination" }
      })
    );
    expect(stageOf(removeEntries(scenario, choosing, [unitKey(unit("rep-wad-ras-1"))]).draft)).toBeUndefined();
    const other = planning(
      state,
      draftOf({
        orders: [march],
        selectedTerritoryId: territory("madrid"),
        selectedUnitIds: [unit("rep-covadonga-4")],
        stage: { orderKind: "move", step: "choose-destination" }
      })
    );
    const kept = removeEntries(scenario, other, [unitKey(unit("rep-wad-ras-1"))]);
    expect(stageOf(kept.draft)).toEqual({ orderKind: "move", step: "choose-destination" });
    expect(kept.draft.plan).toEqual(emptyPlan);
  });
});
