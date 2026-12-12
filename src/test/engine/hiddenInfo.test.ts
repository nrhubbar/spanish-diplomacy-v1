import { describe, expect, it } from "vitest";
import type { RuleModule } from "../../main/engine/modules";
import { initialGameState, resolveTurn } from "../../main/engine/resolution";
import { raisedFromId, raisedUnitId, trainingUnitId } from "../../main/engine/recruitment/unitIds";
import type {
  AirMissionOrder,
  BuildOrder,
  GameState,
  Order,
  PlayerSubmission,
  RecruitOrder,
  ReplenishOrder,
  Scenario,
  TrainingItem,
  TurnOutcome,
  UnitTypeId
} from "../../main/engine/types";
import { beforePlanning } from "../../main/engine/weather";
import { isPublicOrder, ordersFor, outcomesFor } from "../../main/engine/visibility";
import { unitName } from "../../main/presentation/words/names";
import { emptyDraft, type Draft } from "../../main/state/session";
import { submittedDraftOrders } from "../../main/state/planning";
import {
  endedWith,
  faction,
  recordOf,
  spain,
  spainId,
  spainWithAir,
  territory,
  timedOutWith,
  unit,
  testGame
} from "../support/support";
import { draftOf } from "../support/drafts";

const scenario = spainWithAir();
const start = initialGameState(scenario);
const republic = faction("republic");
const north = faction("north");

const recon: AirMissionOrder = {
  factionId: republic,
  kind: "air-mission",
  mission: { kind: "recon", territoryId: territory("aragon") },
  unitId: unit("rep-catalan-recon")
};
const raid: AirMissionOrder = {
  factionId: republic,
  kind: "air-mission",
  mission: { kind: "raid", subTerritoryId: "zaragoza" as never },
  unitId: unit("rep-breguet-bombers")
};
const recruit: RecruitOrder = {
  factionId: republic,
  kind: "recruit",
  territoryId: territory("catalunya"),
  unitTypeId: "militia-column" as never
};
const build: BuildOrder = {
  factionId: republic,
  kind: "build",
  project: { developmentId: "farms" as never, kind: "development" },
  subTerritoryId: "girona" as never
};
const replenish: ReplenishOrder = { factionId: republic, kind: "replenish", unitId: unit("rep-otumba-9") };

const grounding: RuleModule = {
  area: "weather",
  blocks: [],
  hooks: { grounded: () => true },
  id: "test-grounding",
  steps: {}
};
const grounded: Scenario = { ...scenario, modules: [...scenario.modules, grounding] };

/** North's recon of Madrid, which the Republic holds, active on the given turn. */
const northSeesMadrid = (state: GameState, untilTurn = state.turnNumber): GameState => ({
  ...state,
  reveals: [...state.reveals, { territoryId: territory("madrid"), untilTurn, viewerFactionId: north }]
});

describe("recon stays its flier's own", () => {
  it("hides a grounded recon from every other viewer, and keeps a grounded raid public", () => {
    const result = resolveTurn(grounded, start, [{ factionId: republic, orders: [recon, raid] }], 7);
    const kinds = (viewer: typeof north | undefined) =>
      outcomesFor(grounded, result.finalState, result.outcomes, viewer)
        .filter((outcome): outcome is Extract<TurnOutcome, { kind: "grounded" }> => outcome.kind === "grounded")
        .map((outcome) => outcome.order.mission.kind);
    expect(kinds(republic).sort()).toEqual(["raid", "recon"]);
    expect(kinds(north)).toEqual(["raid"]);
    expect(kinds(undefined)).toEqual(["raid"]);
  });

  it("never opens another faction's recon through the viewer's reveal of a territory the flier holds", () => {
    const result = resolveTurn(scenario, start, [{ factionId: republic, orders: [recon] }], 7);
    const scouted = northSeesMadrid(result.finalState);
    const seen = outcomesFor(scenario, scouted, result.outcomes, north);
    expect(seen.some((outcome) => outcome.kind === "recon")).toBe(false);
    expect(ordersFor(scenario, scouted, result.submittedOrders, north)).toEqual([]);
    expect(outcomesFor(scenario, scouted, result.outcomes, republic).some((outcome) => outcome.kind === "recon")).toBe(
      true
    );
    // Income is still opened by a reveal of a territory its faction holds.
    const income: TurnOutcome = { cut: {}, cutSubTerritoryIds: [], factionId: republic, kind: "income", paid: {} };
    expect(outcomesFor(scenario, scouted, [income], north)).toEqual([income]);
  });

  it("agrees with ordersFor on every order kind", () => {
    for (const order of [recon, raid, recruit, build, replenish]) {
      const outcome: TurnOutcome = {
        kind: "rejected-order",
        order: order as Exclude<Order, { kind: "move" }>,
        refusal: { code: "order-unavailable" }
      };
      for (const state of [
        start,
        northSeesMadrid(start),
        { ...start, reveals: [{ territoryId: territory("catalunya"), untilTurn: 1, viewerFactionId: north }] }
      ]) {
        for (const viewer of [north, undefined, republic]) {
          expect(outcomesFor(scenario, state, [outcome], viewer).length, `${order.kind} to ${String(viewer)}`).toBe(
            ordersFor(scenario, state, [order], viewer).length
          );
        }
      }
    }
  });
});

describe("rejected orders and replenishment of the dead", () => {
  it("keeps a rejected order as private as the order", () => {
    const refused = (order: Order): TurnOutcome => ({
      kind: "rejected-order",
      order: order as Exclude<Order, { kind: "move" }>,
      refusal: { code: "order-unavailable" }
    });
    expect(
      outcomesFor(scenario, start, [refused(recruit), refused(build), refused(replenish), refused(recon)], north)
    ).toEqual([]);
    expect(outcomesFor(scenario, start, [refused(raid)], undefined)).toHaveLength(1);
    const catalunya: GameState = {
      ...start,
      reveals: [{ territoryId: territory("catalunya"), untilTurn: 1, viewerFactionId: north }]
    };
    expect(outcomesFor(scenario, catalunya, [refused(recruit), refused(build), refused(recon)], north)).toEqual([
      refused(recruit),
      refused(build)
    ]);
  });

  it("keeps a Replenish for a unit that died this turn its owner's, whatever the viewer reveals", () => {
    const units = Object.fromEntries(
      Object.entries(start.units).filter(([id]) => id !== "rep-otumba-9")
    ) as GameState["units"];
    const after = northSeesMadrid({
      ...start,
      units,
      reveals: [{ territoryId: territory("valencia"), untilTurn: 1, viewerFactionId: north }]
    });
    const cancelled: TurnOutcome = {
      kind: "replenish-cancelled",
      order: replenish,
      refusal: { code: "unit-fought" },
      refund: {}
    };
    expect(outcomesFor(scenario, after, [cancelled], north)).toEqual([]);
    expect(outcomesFor(scenario, after, [cancelled], republic)).toEqual([cancelled]);
    // A living unit's Replenish is opened by a reveal of its territory.
    const living = {
      ...start,
      reveals: [{ territoryId: territory("valencia"), untilTurn: 1, viewerFactionId: north }]
    };
    expect(outcomesFor(scenario, living, [cancelled], north)).toEqual([cancelled]);
  });
});

describe("holds read only public orders", () => {
  const holds = (submissions: readonly PlayerSubmission[]) => {
    const result = resolveTurn(scenario, start, submissions, 7);
    return outcomesFor(scenario, result.finalState, result.outcomes, north).filter(
      (outcome) => outcome.kind === "no-move" && outcome.factionId === republic
    ).length;
  };

  it("reports a faction with only hidden orders like one with none", () => {
    const none = holds([]);
    expect(none).toBeGreaterThan(0);
    expect(holds([{ factionId: republic, orders: [recon, recruit, build] }])).toBe(none);
    expect(holds([{ factionId: republic, orders: [raid] }])).toBe(0);
    expect([recon, recruit, build, replenish].some(isPublicOrder)).toBe(false);
    expect(isPublicOrder(raid)).toBe(true);
  });
});

describe("time running out submits the whole draft", () => {
  const worn: GameState = {
    ...start,
    units: { ...start.units, [unit("rep-otumba-9")]: { ...start.units[unit("rep-otumba-9")]!, strength: 200 } }
  };
  const assignments = Object.fromEntries(
    scenario.factions.map((entry) => [
      entry.id,
      entry.id === republic ? ("local-human" as const) : ("computer" as const)
    ])
  );
  const draft: Draft = draftOf({
    airOrders: [recon, { factionId: republic, kind: "sack", unitId: unit("rep-general-miaja") }],
    builds: [build],
    orders: [
      {
        factionId: republic,
        from: territory("madrid"),
        kind: "move",
        to: territory("castilla-la-mancha"),
        unitId: unit("rep-wad-ras-1")
      },
      {
        factionId: republic,
        from: territory("andalucia"),
        kind: "withdraw",
        to: territory("murcia"),
        unitId: unit("rep-vitoria-8")
      }
    ],
    recruits: [recruit],
    replenishments: [replenish]
  });
  const planning = {
    draft,
    factionId: republic,
    game: {
      assignments,
      history: [],
      ready: [],
      scenarioId: spainId,
      gameId: testGame,
      state: beforePlanning(scenario, worn, 1)
    },
    phase: "planning" as const
  };
  const record = recordOf(planning, scenario, 5);
  const reportOf = (game: typeof record) => {
    if (game.report === undefined) throw new Error("Not resolved.");
    return game.report;
  };

  it("submits exactly the orders End Turn submits, every basket included", () => {
    const timedOut = reportOf(timedOutWith(scenario, record, republic, submittedDraftOrders(draft)));
    const ended = reportOf(endedWith(scenario, record, republic, submittedDraftOrders(draft)));
    const own = (orders: readonly Order[]) => orders.filter((order) => order.factionId === republic);
    expect(own(timedOut.submittedOrders)).toEqual(own(ended.submittedOrders));
    expect(own(timedOut.submittedOrders)).toEqual(submittedDraftOrders(draft));
    expect(new Set(submittedDraftOrders(draft).map((order) => order.kind))).toEqual(
      new Set(["move", "withdraw", "recruit", "replenish", "build", "air-mission", "sack"])
    );
    const ranOut = timedOut.outcomes.find((outcome) => outcome.kind === "time-ran-out");
    // Ground units only, less the two with public orders (the move and the withdrawal); the Replenish is hidden, so its unit counts as held.
    const ground = Object.values(worn.units).filter(
      (entry) =>
        entry.factionId === republic &&
        !["rep-ni52-fighters", "rep-breguet-bombers", "rep-catalan-recon", "rep-general-miaja"].includes(entry.id)
    ).length;
    expect(ranOut).toEqual({ factionId: republic, heldUnitCount: ground - 2, kind: "time-ran-out" });
    expect(ended.outcomes.some((outcome) => outcome.kind === "time-ran-out")).toBe(false);
  });

  it("counts the same holds whether the hidden orders went in or not", () => {
    const timedOut = (planned: Draft) =>
      reportOf(timedOutWith(scenario, record, republic, submittedDraftOrders(planned)));
    const hiddenOnly = timedOut(draftOf({ airOrders: [recon], recruits: [recruit], replenishments: [replenish] }));
    const nothing = timedOut(emptyDraft);
    const count = ({ outcomes }: typeof nothing) => outcomes.find((outcome) => outcome.kind === "time-ran-out");
    expect(count(hiddenOnly)).toBeDefined();
    expect(count(hiddenOnly)).toEqual(count(nothing));
  });
});

describe("raised units are numbered as they appear", () => {
  it("names a unit by the units already raised, never by those still in training", () => {
    const ground = spain();
    const base = initialGameState(ground);
    const infantry = "infantry-regiment" as UnitTypeId;
    const item = (turnsLeft: number): TrainingItem => ({
      factionId: republic,
      paid: {},
      paused: false,
      territoryId: territory("catalunya"),
      turnsLeft,
      typeId: infantry,
      unitId: trainingUnitId([], republic, infantry, territory("catalunya"))
    });
    const slow = item(3);
    const fast = { ...item(1), unitId: trainingUnitId([slow], republic, infantry, territory("catalunya")) };
    expect([slow.unitId, fast.unitId]).toEqual([
      "t_republic_infantry-regiment_catalunya_1",
      "t_republic_infantry-regiment_catalunya_2"
    ]);
    const result = resolveTurn(ground, { ...base, training: [slow, fast] }, [], 4);
    const completed = result.outcomes.filter((outcome) => outcome.kind === "training-completed");
    expect(completed.map((outcome) => outcome.unitId)).toEqual([raisedUnitId(republic, infantry, 1)]);
    expect(result.finalState.raised[raisedUnitId(republic, infantry, 1)]?.serial).toBe(1);
    expect(unitName(ground, raisedUnitId(republic, infantry, 1))).toBe("Infantry regiment No. 1"); // wording-ok: name from the scenario or the app, not catalog wording
    expect(result.finalState.training.map((entry) => entry.unitId)).toEqual([slow.unitId]);
    // In training it has no number: "Infantry regiment (new)".
    expect(raisedFromId(ground, slow.unitId)).not.toHaveProperty("serial");
    expect(unitName(ground, slow.unitId)).toBe("Infantry regiment (new)"); // wording-ok: name from the scenario or the app, not catalog wording
    expect(outcomesFor(ground, result.finalState, completed, north)).toEqual(completed);
  });
});

describe("interceptions of recon flights", () => {
  const fighters: AirMissionOrder = {
    factionId: republic,
    kind: "air-mission",
    mission: { kind: "patrol", territoryId: territory("madrid") },
    unitId: unit("rep-ni52-fighters")
  };
  const northRecon: AirMissionOrder = {
    factionId: north,
    kind: "air-mission",
    mission: { kind: "recon", territoryId: territory("madrid") },
    unitId: unit("north-leon-recon")
  };

  it("shows a shot-down recon's interception only to the fighters' faction and the flier", () => {
    const shotDown = Array.from({ length: 60 }, (_, seed) =>
      resolveTurn(
        scenario,
        start,
        [
          { factionId: republic, orders: [fighters] },
          { factionId: north, orders: [northRecon] }
        ],
        seed + 1
      )
    ).flatMap((result) =>
      result.outcomes.filter(
        (outcome): outcome is Extract<TurnOutcome, { kind: "interception" }> => outcome.kind === "interception"
      )
    )[0];
    expect(shotDown).toMatchObject({
      factionId: republic,
      lostUnitIds: [northRecon.unitId],
      reconFactionIds: [north],
      territoryId: "madrid"
    });
    if (shotDown === undefined) return;
    expect(outcomesFor(scenario, start, [shotDown], republic)).toEqual([shotDown]);
    expect(outcomesFor(scenario, start, [shotDown], north)).toEqual([shotDown]);
    expect(outcomesFor(scenario, start, [shotDown], faction("south"))).toEqual([]);
    expect(outcomesFor(scenario, start, [shotDown], undefined)).toEqual([]);
    const raidInterception: TurnOutcome = {
      factionId: shotDown.factionId,
      interceptorIds: shotDown.interceptorIds,
      kind: "interception",
      lostUnitIds: [],
      raiderIds: [unit("north-raider")],
      territoryId: shotDown.territoryId
    };
    expect(outcomesFor(scenario, start, [raidInterception], undefined)).toEqual([raidInterception]);
  });
});
