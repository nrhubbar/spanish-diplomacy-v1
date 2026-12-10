// diplomacy-ui: the warning before any order that would break a promise: a test per order kind (every kind the engine has), once per order, never blocking after the player confirms.
import { describe, expect, it } from "vitest";
import { diplomacyOf, withDiplomacy } from "../../../main/engine/diplomacy/state";
import { initialGameState } from "../../../main/engine/resolution";
import type {
  AirMissionOrder,
  BuildOrder,
  DisbandOrder,
  GameState,
  ManifestOrder,
  MoveOrder,
  Order,
  RecruitOrder,
  ReplenishOrder,
  SackOrder,
  WithdrawOrder
} from "../../../main/engine/types";
import type { MapPackage } from "../../../main/scenarios/loader";
import { createGameReducer } from "../../../main/state/gameSlice";
import {
  chooseProposalTarget,
  confirmBreach,
  dismissBreach,
  giveProposal,
  proposeAction,
  removeFromPlan
} from "../../../main/state/gameActions";
import { guardBreaches } from "../../../main/state/planning/breach";
import { type PlanningSession, planFromOrders } from "../../../main/state/planning";
import { faction, move, spainWithAir, territory, testGame, unit } from "../../support/support";
import { toDraft } from "../../support/drafts";

const scenario = spainWithAir();
const republic = faction("republic");
const north = faction("north");

/** A pact of peace between the Republic and the north, in force this turn. */
function pacted(state: GameState): GameState {
  return withDiplomacy(state, {
    ...diplomacyOf(state),
    pacts: [{ endTurn: 9, id: "p1", members: [republic, north], signedTurn: 0, treatyId: "t1", type: "non-aggression" }]
  });
}

const board = pacted(initialGameState(scenario));
const session = (plan: readonly Order[] = [], state: GameState = board): PlanningSession => ({
  draft: { cursor: {}, plan: planFromOrders(plan) },
  factionId: republic,
  game: { assignments: {}, gameId: testGame, history: [], ready: [], scenarioId: scenario.id, state },
  phase: "planning"
});
const reduce = createGameReducer({
  registry: { list: () => [], require: () => ({ map: {} as MapPackage, scenario, version: "test" }) }
});

/** A change of plan, as the gate sees it: what it holds back, or undefined when the order goes in. */
const held = (order: Order, state: GameState = board): readonly string[] | undefined => {
  const before = session([], state);
  const next = guardBreaches(scenario, before, session([order], state));
  return next.draft.breach?.breaches.map((breach) => breach.kind);
};

const attack: MoveOrder = move("republic", "rep-wad-ras-1", "madrid", "castilla-y-leon");
const calm: MoveOrder = move("republic", "rep-wad-ras-1", "madrid", "castilla-la-mancha");
const bomber = unit("rep-breguet-bombers");
const air = (mission: AirMissionOrder["mission"]): AirMissionOrder => ({
  factionId: republic,
  kind: "air-mission",
  mission,
  unitId: bomber
});
const aboard = (kind: "disband" | "replenish"): DisbandOrder | ReplenishOrder => ({
  factionId: republic,
  kind,
  unitId: unit("rep-wad-ras-1")
});

describe("the breach warning, order kind by order kind", () => {
  it("move: an attack on a side you have promised peace holds the order; a move elsewhere does not", () => {
    expect(held(attack)).toEqual(["attacked"]);
    expect(held(calm)).toBeUndefined();
  });

  it("move: a move with no pact in force is never held", () => {
    expect(held(attack, initialGameState(scenario))).toBeUndefined();
  });

  it("air mission: a raid on their district holds the order; patrol, support and recon do not", () => {
    expect(held(air({ kind: "raid", subTerritoryId: "burgos" as never }))).toEqual(["raided"]);
    const place = territory("castilla-y-leon");
    for (const kind of ["patrol", "support", "recon"] as const)
      expect(held(air({ kind, territoryId: place }))).toBeUndefined();
  });

  it.each([
    [
      "withdraw",
      {
        factionId: republic,
        from: territory("madrid"),
        kind: "withdraw",
        to: territory("castilla-la-mancha"),
        unitId: unit("rep-wad-ras-1")
      } satisfies WithdrawOrder
    ],
    ["replenish", aboard("replenish")],
    ["disband", aboard("disband")],
    [
      "recruit",
      {
        factionId: republic,
        kind: "recruit",
        territoryId: territory("madrid"),
        unitTypeId: "militia" as never
      } satisfies RecruitOrder
    ],
    [
      "build",
      {
        factionId: republic,
        kind: "build",
        project: { kind: "farms" } as never,
        subTerritoryId: "madrid-city" as never
      } satisfies BuildOrder
    ],
    ["sack", { factionId: republic, kind: "sack", unitId: unit("rep-wad-ras-1") } satisfies SackOrder],
    ["manifest", { factionId: republic, itemId: "x" as never, kind: "manifest", slot: 0 } satisfies ManifestOrder]
  ] as const)("%s: never breaks a promise, so no warning", (_kind, order) => {
    expect(held(order)).toBeUndefined();
  });

  it("holds the order back in the session, with the plan as it was, until the player decides", () => {
    const before = session();
    const gated = guardBreaches(scenario, before, session([attack]));
    expect(gated.draft.plan.entries).toEqual([]);
    expect(gated.draft.breach?.held.plan.entries).toHaveLength(1);
  });
});

describe("through the reducer", () => {
  const start = (id = "rep-wad-ras-1", plan: readonly Order[] = []): PlanningSession => ({
    ...session(plan),
    draft: toDraft({
      orders: plan.filter((order): order is MoveOrder => order.kind === "move"),
      selectedTerritoryId: territory("madrid"),
      selectedUnitIds: [unit(id)]
    })
  });
  const planning = (state: ReturnType<typeof reduce>): PlanningSession => {
    if (state.session.phase !== "planning") throw new Error("not planning");
    return state.session;
  };
  const toTarget = (to: string) =>
    [
      proposeAction("move"),
      chooseProposalTarget({ kind: "territory", territoryId: territory(to) }),
      giveProposal()
    ] as const;
  const run = (from: ReturnType<typeof reduce>, ...actions: readonly Parameters<typeof reduce>[1][]) =>
    actions.reduce((state, action) => reduce(state, action), from);

  it("a breaking move is held, and Give it anyway adds it", () => {
    const warned = planning(run({ session: start() }, ...toTarget("castilla-y-leon")));
    expect(warned.draft.breach?.breaches.map((breach) => breach.kind)).toEqual(["attacked"]);
    expect(warned.draft.plan.entries).toHaveLength(0);
    const given = planning(run({ session: warned }, confirmBreach()));
    expect(given.draft.plan.entries.map((entry) => entry.order.kind)).toEqual(["move"]);
    expect(given.draft.breach).toBeUndefined();
  });

  it("Cancel leaves the order out", () => {
    const warned = planning(run({ session: start() }, ...toTarget("castilla-y-leon")));
    const dropped = planning(run({ session: warned }, dismissBreach()));
    expect(dropped.draft.plan.entries).toHaveLength(0);
    expect(dropped.draft.breach).toBeUndefined();
  });

  it("a safe move is given at once, with no warning", () => {
    const next = planning(run({ session: start() }, ...toTarget("castilla-la-mancha")));
    expect(next.draft.breach).toBeUndefined();
    expect(next.draft.plan.entries).toHaveLength(1);
  });

  it("never asks twice for the promise the plan already breaks, and takes nothing back", () => {
    const warned = planning(run({ session: start() }, ...toTarget("castilla-y-leon")));
    const given = planning(run({ session: warned }, confirmBreach()));
    const again = start(
      "rep-madrid-security",
      given.draft.plan.entries.map((entry) => entry.order)
    );
    const second = planning(run({ session: again }, ...toTarget("castilla-y-leon")));
    expect(second.draft.breach).toBeUndefined();
    expect(second.draft.plan.entries).toHaveLength(2);
    const taken = planning(
      run({ session: second }, removeFromPlan([...second.draft.plan.entries.map((entry) => entry.key)]))
    );
    expect(taken.draft.plan.entries).toHaveLength(0);
  });
});
