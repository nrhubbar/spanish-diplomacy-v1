import { describe, expect, it } from "vitest";
import { initialGameState, resolveTurn } from "../../../main/engine/resolution";
import type { GameState, Resources, UnitTypeId } from "../../../main/engine/types";
import { validateSubmission } from "../../../main/engine/validation";
import { describeOutcome } from "../../../main/presentation/report/describe";
import { resourcesLabel, turnsLabel } from "../../../main/presentation/economy/recruitment";
import {
  basketCost,
  chooseTarget,
  digIn,
  emptyPlan,
  entriesOfKind,
  offersHere,
  openSubject,
  type PlanningSession,
  placeCursor,
  placeUnitIds,
  planOrders,
  propose,
  recruitQuantity,
  removeEntries,
  replenishHere,
  setRecruitQuantity,
  unitOrderOf,
  withCursor,
  withOrders,
  withPlan
} from "../../../main/state/planning";
import { emptyDraft } from "../../../main/state/session";
import { faction, move, spain, spainId, territory, testGame, told } from "../../support/support";
import { pinned } from "../../support/pinned";
import { shapeOf } from "../../support/drafts";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/report";

const scenario = pinned(spain());
const republic = faction("republic");
const type = (id: string): UnitTypeId => id as UnitTypeId;
const catalunya = territory("catalunya");

function planning(state: GameState = initialGameState(scenario)): PlanningSession {
  return {
    draft: emptyDraft,
    factionId: republic,
    game: { assignments: {}, history: [], ready: [], scenarioId: spainId, gameId: testGame, state },
    phase: "planning"
  };
}

describe("the Recruit basket", () => {
  it("sets quantities within the limit and totals the cost", () => {
    let session = setRecruitQuantity(scenario, planning(), catalunya, type("infantry-regiment"), 2);
    expect(recruitQuantity(session.draft.plan, catalunya, type("infantry-regiment"))).toBe(2);
    session = setRecruitQuantity(scenario, session, catalunya, type("militia-column"), 3);
    expect(told(scenario, session.draft.feedback)).toMatch(/At most 4/u);
    session = setRecruitQuantity(scenario, session, catalunya, type("militia-column"), 1);
    expect(basketCost(scenario, session)).toEqual({ funds: 14, manpower: 5 });
    session = setRecruitQuantity(scenario, session, catalunya, type("infantry-regiment"), 0);
    expect(planOrders(session.draft.plan)).toHaveLength(1);
  });

  it("keeps every other order's place, and takes one back by its place", () => {
    const ordered = (session: PlanningSession) => shapeOf(session).recruits.map((order) => order.unitTypeId);
    let session = setRecruitQuantity(scenario, planning(), catalunya, type("infantry-regiment"), 1);
    session = setRecruitQuantity(scenario, session, catalunya, type("militia-column"), 1);
    session = setRecruitQuantity(scenario, session, catalunya, type("infantry-regiment"), 2);
    expect(ordered(session)).toEqual(["infantry-regiment", "militia-column", "infantry-regiment"]);
    expect(ordered(setRecruitQuantity(scenario, session, catalunya, type("infantry-regiment"), 1))).toEqual([
      "infantry-regiment",
      "militia-column"
    ]);
    const takeBack = (from: PlanningSession, at: number) =>
      removeEntries(
        scenario,
        from,
        entriesOfKind(from.draft.plan, "recruit")
          .slice(at, at + 1)
          .map((entry) => entry.key)
      );
    expect(ordered(takeBack(session, 0))).toEqual(["militia-column", "infantry-regiment"]);
    const refused = setRecruitQuantity(scenario, session, catalunya, type("colonial-veterans"), 1);
    expect(refused.draft.feedback).toBeDefined();
    expect(takeBack(refused, 1).draft.feedback).toBeUndefined();
    expect(takeBack(session, 3).draft.plan).toBe(session.draft.plan);
    expect(takeBack(planning(), 0).draft.plan).toEqual(emptyPlan);
  });

  it("refuses locked types and sites with the engine's reason, and keeps the basket when another card opens", () => {
    expect(
      told(scenario, setRecruitQuantity(scenario, planning(), catalunya, type("colonial-veterans"), 1).draft.feedback)
    ).toMatch(/Not raised/u);
    expect(
      told(
        scenario,
        setRecruitQuantity(scenario, planning(), territory("asturias"), type("militia-column"), 1).draft.feedback
      )
    ).toMatch(/contested/u);
    const session = openSubject(setRecruitQuantity(scenario, planning(), catalunya, type("militia-column"), 1), {
      kind: "place",
      territoryId: territory("madrid")
    });
    expect(shapeOf(session).recruits).toHaveLength(1);
  });
});

describe("the Replenish order", () => {
  const base = initialGameState(scenario);
  const unitHere = Object.values(base.units).find(
    (entry) => entry.factionId === republic && entry.territoryId === "catalunya"
  )!;
  const worn: GameState = {
    ...base,
    units: { ...base.units, [unitHere.id]: { ...unitHere, strength: Math.round(unitHere.strength / 2) } }
  };

  /** Catalunya's card with only `unitHere` chosen. */
  const chosen = (state: GameState): PlanningSession =>
    withCursor(planning(state), placeCursor(catalunya, [unitHere.id]));
  const replenishOffer = (session: PlanningSession) =>
    offersHere(scenario, session).find((offer) => offer.kind === "replenish");

  it("is offered where the chosen units can replenish, and replaces a move", () => {
    expect(replenishOffer(chosen(worn))?.availability.ok).toBe(true);
    // Nothing ticked on opening: nothing to replenish.
    expect(replenishOffer(openSubject(planning(), { kind: "place", territoryId: catalunya }))).toBeUndefined();
    const moving = withPlan(
      chosen(worn),
      withOrders(emptyPlan, [move("republic", unitHere.id, "catalunya", "aragon")])
    );
    let session = replenishHere(scenario, moving);
    expect(unitOrderOf(session.draft.plan, unitHere.id)?.kind).toBe("replenish");
    expect(shapeOf(session).orders).toEqual([]);
    expect(
      validateSubmission(scenario, worn, republic, { factionId: republic, orders: planOrders(session.draft.plan) }).ok
    ).toBe(true);

    // Opened again, nothing is ticked, so an order for the rest keeps its Replenish.
    session = withCursor(session, placeCursor(catalunya));
    expect(placeUnitIds(session)).not.toContain(unitHere.id);
    const rest = digIn(scenario, session, placeUnitIds(session));
    expect(shapeOf(rest).replenishments.map((order) => order.unitId)).toEqual([unitHere.id]);

    // A move given to the unit replaces its Replenish.
    const proposing = propose(scenario, withCursor(session, placeCursor(catalunya, [unitHere.id])), "move");
    const moved = chooseTarget(scenario, proposing, { kind: "territory", territoryId: territory("aragon") });
    expect(shapeOf(moved).replenishments).toEqual([]);
    expect(unitOrderOf(moved.draft.plan, unitHere.id)?.kind).toBe("move");
  });

  it("is refused when the rest of the draft leaves too little to pay for it", () => {
    const poor: GameState = {
      ...worn,
      treasuries: { ...worn.treasuries, [republic]: { funds: 0, manpower: 0 } as Resources }
    };
    const session = replenishHere(scenario, chosen(poor));
    expect(shapeOf(session).replenishments).toEqual([]);
    expect(told(scenario, session.draft.feedback)).toMatch(/^Needs [\d.]+ more Funds/u);
    // With money, the same order is taken and counts in the basket.
    const rich = replenishHere(scenario, chosen(worn));
    expect(shapeOf(rich).replenishments).toHaveLength(1);
    expect(Object.values(basketCost(scenario, rich)).some((value) => value > 0)).toBe(true);
  });
});

describe("wording", () => {
  it("labels resources and training time", () => {
    expect(resourcesLabel(scenario, { funds: 6, manpower: 1 } as Resources)).toBe("6 Funds and 1k Manpower"); // wording-ok: amounts, dates, counts and labels formatted from scenario data and plurals
    expect(resourcesLabel(scenario, {})).toBe("nothing");
    expect(turnsLabel(1)).toBe("1 turn");
    expect(turnsLabel(3)).toBe("3 turns");
  });

  it("reports every recruitment outcome in full sentences", () => {
    const state = { ...initialGameState(scenario), treasuries: { [republic]: { funds: 30, manpower: 10 } } };
    const result = resolveTurn(
      scenario,
      state,
      [
        {
          factionId: republic,
          orders: [
            { factionId: republic, kind: "recruit", territoryId: catalunya, unitTypeId: type("militia-column") },
            { factionId: republic, kind: "recruit", territoryId: catalunya, unitTypeId: type("tank-company") },
            { factionId: republic, kind: "recruit", territoryId: catalunya, unitTypeId: type("tank-company") },
            { factionId: republic, kind: "recruit", territoryId: catalunya, unitTypeId: type("tank-company") },
            { factionId: republic, kind: "recruit", territoryId: catalunya, unitTypeId: type("tank-company") }
          ]
        }
      ],
      2
    );
    const lines = result.outcomes
      .filter((outcome) => outcome.kind.startsWith("training"))
      .map((outcome) => describeOutcome(scenario, outcome));
    expect(lines).toContain(t("report.trainingDone", { place: "Barcelona", unit: "Militia column No. 1" }));
    expect(
      lines.some((line) =>
        line.startsWith(
          "Tank company (new) began training at Barcelona for 10 Funds and 1k Manpower. Ready in 3 turns."
        )
      )
    ).toBe(true);
    expect(lines.some((line) => line.includes("was not raised"))).toBe(true);
  });
});
