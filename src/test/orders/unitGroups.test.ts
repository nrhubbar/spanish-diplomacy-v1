// A place's units grouped by order, Change order, a group's order given
// to units dropped on it, and the standing battle's roles as the card says them.
import { describe, expect, it } from "vitest";
import { t } from "../../main/i18n";
import "../../main/i18n/en/card";
import { initialGameState } from "../../main/engine/resolution";
import type { GameState, Order, SubTerritoryId, UnitOrder } from "../../main/engine/types";
import { feedbackText } from "../../main/presentation/orders/feedback";
import { roleOf, roleWord, standingBanner, standingSides } from "../../main/presentation/battle/standing";
import { unitGroups } from "../../main/presentation/card/unitGroups";
import { emptyDraft } from "../../main/state/session";
import { type PlanningSession, planFromOrders, placeUnitIds, unitKey, withCursor } from "../../main/state/planning";
import { giveGroupOrder, sameOrder, stepsFor, takeBackOrders } from "../../main/state/planning/groupOrder";
import { canUndoDrop, undoDrop } from "../../main/state/planning/dropUndo";
import { cancelProposal } from "../../main/state/gameActions";
import {
  faction,
  shippedRegistry,
  spainId,
  spainWithAir,
  territory,
  testGame,
  testStore,
  unit
} from "../support/support";

const scenario = spainWithAir();
const start = initialGameState(scenario);
const republic = faction("republic");
const madrid = territory("madrid");
const castilla = territory("castilla-y-leon");
const mancha = territory("castilla-la-mancha");
const [wadRas, covadonga, security, sierra, miaja] = [
  "rep-wad-ras-1",
  "rep-covadonga-4",
  "rep-madrid-security",
  "rep-madrid-sierra-column",
  "rep-general-miaja"
].map(unit) as [
  ReturnType<typeof unit>,
  ReturnType<typeof unit>,
  ReturnType<typeof unit>,
  ReturnType<typeof unit>,
  ReturnType<typeof unit>
];
const fighters = unit("rep-ni52-fighters");
const bombers = unit("rep-breguet-bombers");
const here = Object.values(start.units).filter((each) => each.factionId === republic && each.territoryId === madrid);

function planning(orders: readonly Order[] = [], state: GameState = start): PlanningSession {
  return {
    draft: { ...emptyDraft, cursor: { subject: { kind: "place", territoryId: madrid } }, plan: planFromOrders(orders) },
    factionId: republic,
    game: { assignments: {}, gameId: testGame, history: [], ready: [], scenarioId: spainId, state },
    phase: "planning"
  };
}

const orders: readonly Order[] = [
  { factionId: republic, from: madrid, kind: "move", to: castilla, unitId: wadRas },
  { factionId: republic, from: madrid, kind: "move", to: castilla, unitId: covadonga },
  { factionId: republic, from: madrid, kind: "withdraw", to: mancha, unitId: security },
  { factionId: republic, kind: "replenish", unitId: sierra },
  { factionId: republic, kind: "sack", unitId: miaja },
  { factionId: republic, kind: "air-mission", mission: { kind: "patrol", territoryId: madrid }, unitId: fighters },
  {
    factionId: republic,
    kind: "air-mission",
    mission: { kind: "raid", subTerritoryId: "burgos" as SubTerritoryId },
    unitId: bombers
  }
];

describe("a place's units by order", () => {
  it("calls a move into a place no one holds a move, not an attack", () => {
    const open: GameState = {
      ...start,
      control: Object.fromEntries(Object.entries(start.control).filter(([id]) => id !== castilla))
    };
    const move: Order = { factionId: republic, from: madrid, kind: "move", to: castilla, unitId: wadRas };
    const group = unitGroups(scenario, open, republic, [start.units[wadRas]!], planFromOrders([move]).entries).find(
      (each) => each.id.startsWith("move:")
    );
    expect([group?.icon, group?.title]).toEqual(["move", t("card.groupMove", { place: "Castilla y León" })]);
  });

  it("puts No order yet first, then a group per order in the units' order, an attack with its odds", () => {
    const none = unitGroups(scenario, start, republic, here, []);
    expect(none.map((group) => [group.id, group.title, group.units.length])).toEqual([
      ["none", t("card.groupNone"), here.length]
    ]);
    const groups = unitGroups(scenario, start, republic, here, planFromOrders(orders).entries);
    expect(groups.map((group) => [group.id, group.icon, group.title, group.units.length])).toEqual([
      ["none", "units", t("card.groupNone"), here.length - 7],
      ["move:castilla-y-leon:", "attack", t("card.titleAttack", { place: "Castilla y León" }), 2],
      ["withdraw:castilla-la-mancha", "withdraw", t("card.titleWithdraw", { place: "Castilla-La Mancha" }), 1],
      ["replenish", "replenish", t("card.actionReplenish"), 1],
      ["air:patrol:madrid", "patrol", "Patrol Madrid", 1],
      ["air:raid:burgos", "raid", "Raid Burgos, Castilla y León", 1], // wording-ok: name from the scenario or the app, not catalog wording
      ["sack", "sack", t("card.groupSack"), 1]
    ]);
    const [, attack] = groups;
    expect(attack?.odds?.text).toMatch(/≈ \d+:\d+ · \d+%/u);
    expect(attack?.keys).toEqual([unitKey(wadRas), unitKey(covadonga)]);
    expect(groups[2]?.odds).toBeUndefined();
    // A move to the side's own ground is a move, and Disband has its own group.
    const friendly = unitGroups(
      scenario,
      start,
      republic,
      here,
      planFromOrders([
        { factionId: republic, from: madrid, kind: "move", to: mancha, unitId: wadRas },
        { factionId: republic, kind: "disband", unitId: covadonga }
      ]).entries
    );
    expect(friendly.map((group) => [group.icon, group.title])).toEqual([
      ["units", t("card.groupNone")],
      ["move", t("card.groupMove", { place: "Castilla-La Mancha" })],
      ["disband", t("card.actionDisband")]
    ]);
    expect(friendly[1]?.odds).toBeUndefined();
  });

  it("keys moves by their route too, saying how each goes when two go to the same place", () => {
    const step: Order = { factionId: republic, from: madrid, kind: "move", to: castilla, unitId: wadRas };
    const legged: Order = {
      factionId: republic,
      from: madrid,
      kind: "move",
      legs: [{ kind: "rail", to: castilla }],
      to: castilla,
      unitId: covadonga
    };
    const groups = unitGroups(scenario, start, republic, here, planFromOrders([step, legged]).entries);
    expect(groups.map((group) => group.id)).toEqual([
      "none",
      "move:castilla-y-leon:",
      "move:castilla-y-leon:rail>castilla-y-leon"
    ]);
    expect(groups[1]?.how).toBe(t("card.routeStep"));
    expect(unitGroups(scenario, start, republic, here, planFromOrders([step]).entries)[1]?.how).toBeUndefined();
  });

  it("knows an order like a group's: the same kind, place, route or mission", () => {
    const [move, , withdraw, replenish, , patrol] = orders as [
      UnitOrder,
      UnitOrder,
      UnitOrder,
      UnitOrder,
      UnitOrder,
      UnitOrder,
      UnitOrder
    ];
    expect(sameOrder(orders[1], move)).toBe(true);
    expect(
      sameOrder({ ...(move as Extract<UnitOrder, { kind: "move" }>), legs: [{ kind: "rail", to: castilla }] }, move)
    ).toBe(false);
    expect(sameOrder(undefined, move)).toBe(false);
    expect(sameOrder(withdraw, withdraw)).toBe(true);
    expect(sameOrder({ ...(withdraw as Extract<UnitOrder, { kind: "withdraw" }>), to: madrid }, withdraw)).toBe(false);
    expect(sameOrder(patrol, patrol)).toBe(true);
    expect(sameOrder(orders[6], patrol)).toBe(false);
    expect(sameOrder(replenish, replenish)).toBe(true);
  });

  it("gives each kind of order back as the steps a player takes for it", () => {
    const [move, , withdraw, replenish, sack, patrol, raid] = orders as [
      UnitOrder,
      UnitOrder,
      UnitOrder,
      UnitOrder,
      UnitOrder,
      UnitOrder,
      UnitOrder
    ];
    expect(stepsFor(move)).toEqual({ action: "move", target: { kind: "territory", territoryId: castilla } });
    expect(stepsFor(withdraw)).toEqual({ action: "withdraw", target: { kind: "territory", territoryId: mancha } });
    expect(stepsFor(replenish)).toEqual({ action: "replenish" });
    expect(stepsFor(sack)).toEqual({ action: "sack" });
    expect(stepsFor(patrol)).toEqual({ action: "patrol", target: { kind: "territory", territoryId: madrid } });
    expect(stepsFor(raid)).toEqual({ action: "raid", target: { kind: "district", subTerritoryId: "burgos" } });
  });
});

describe("Change order", () => {
  it("takes the unit's order back, ticks it with those already ticked, and says so", () => {
    const session = withCursor(planning(orders), {
      chosenUnitIds: [sierra],
      subject: { kind: "place", territoryId: madrid }
    });
    const taken = takeBackOrders(scenario, session, [wadRas]);
    expect(taken.draft.plan.entries.map((entry) => entry.key)).not.toContain(unitKey(wadRas));
    expect(placeUnitIds(taken)).toEqual(expect.arrayContaining([sierra, wadRas]));
    expect(taken.draft.feedback).toMatchObject({ code: "order-taken-back", unitIds: [wadRas] });
    // Its Undo puts the order back, while the unit still has none.
    const said = taken.draft.feedback;
    if (said?.code !== "order-taken-back" || said.undo === undefined) throw new Error("Expected Undo.");
    expect(canUndoDrop(taken.draft.plan, said.undo)).toBe(true);
    expect(undoDrop(taken, said.undo).draft.plan.entries.find((entry) => entry.key === unitKey(wadRas))?.order).toEqual(
      orders[0]
    );
    const again = withCursor(taken, taken.draft.cursor);
    expect(
      canUndoDrop({ entries: [...again.draft.plan.entries, { key: unitKey(wadRas), order: orders[3]! }] }, said.undo)
    ).toBe(false);
    // A unit with no order has nothing to undo.
    const bare = takeBackOrders(scenario, planning([]), [wadRas]).draft.feedback;
    expect(bare).toEqual({ code: "order-taken-back", unitIds: [wadRas] });
    expect(feedbackText(scenario, taken.draft.feedback!)).toMatch(
      /has no order now\. It is ticked, ready for another\.$/u
    );
    expect(feedbackText(scenario, { code: "order-taken-back", unitIds: [wadRas, covadonga] })).toBe(
      t("feedback.takenBack", { count: 2 })
    );
  });

  it("does nothing without an open place, or for units not in it", () => {
    const closed = withCursor(planning(orders), {});
    expect(takeBackOrders(scenario, closed, [wadRas])).toBe(closed);
    const open = planning(orders);
    expect(takeBackOrders(scenario, open, [unit("nat-burgos-column")])).toBe(open);
  });
});

describe("a unit dropped on an order group", () => {
  function store(orders: readonly Order[]) {
    const registry = shippedRegistry();
    const state = initialGameState(registry.require(spainId).scenario);
    const assignments = Object.fromEntries(
      registry
        .require(spainId)
        .scenario.factions.map((each) => [
          each.id,
          each.id === republic ? ("local-human" as const) : ("computer" as const)
        ])
    );
    const session: PlanningSession = {
      ...planning(orders, { ...state, turnNumber: 2 }),
      game: {
        assignments,
        gameId: testGame,
        history: [],
        ready: [],
        scenarioId: spainId,
        state: { ...state, turnNumber: 2 }
      }
    };
    return testStore({ game: { session } }, registry);
  }
  const plan = (made: ReturnType<typeof store>) =>
    (made.getState().game.session as PlanningSession).draft.plan.entries.map((entry) => entry.order);

  it("is given that group's order, by the same steps as by hand", () => {
    const made = store([orders[0]!]);
    made.dispatch(giveGroupOrder([covadonga], orders[0] as UnitOrder));
    expect(plan(made)).toEqual([
      expect.objectContaining({ to: castilla, unitId: wadRas }),
      expect.objectContaining({ kind: "move", to: castilla, unitId: covadonga })
    ]);
    // On No order yet, it loses its order and is ticked.
    made.dispatch(giveGroupOrder([covadonga], undefined));
    expect(plan(made)).toEqual([expect.objectContaining({ unitId: wadRas })]);
    expect(placeUnitIds(made.getState().game.session as PlanningSession)).toEqual([covadonga]);
  });

  it("puts back the order a unit had on Undo, keeps the other ticks, and changes nothing when refused", () => {
    const replenish: Order = { factionId: republic, kind: "replenish", unitId: covadonga };
    const made = store([orders[0]!, replenish]);
    made.dispatch({ payload: sierra, type: "game/toggleUnitChoice" });
    made.dispatch(giveGroupOrder([covadonga], orders[0] as UnitOrder));
    const session = () => made.getState().game.session as PlanningSession;
    expect(plan(made)).toEqual([
      expect.objectContaining({ unitId: wadRas }),
      expect.objectContaining({ kind: "move", unitId: covadonga })
    ]);
    expect(placeUnitIds(session())).toEqual([sierra]);
    const said = session().draft.feedback;
    if (said?.code !== "order-given" || said.undo === undefined) throw new Error("Expected Undo.");
    expect(undoDrop(session(), said.undo).draft.plan.entries.map((entry) => entry.order)).toEqual([
      orders[0],
      replenish
    ]);
    // A place out of reach: the order stays as it was, and so do the ticks.
    const before = session().draft.plan;
    made.dispatch(
      giveGroupOrder([covadonga], {
        factionId: republic,
        from: madrid,
        kind: "move",
        to: territory("galicia"),
        unitId: wadRas
      })
    );
    expect(session().draft.plan).toEqual(before);
    expect(placeUnitIds(session())).toEqual([sierra]);
  });

  it("asks before Disband, changing nothing until it is given", () => {
    const made = store([orders[0]!]);
    made.dispatch({ payload: sierra, type: "game/toggleUnitChoice" });
    made.dispatch(giveGroupOrder([wadRas], { factionId: republic, kind: "disband", unitId: covadonga }));
    const session = () => made.getState().game.session as PlanningSession;
    expect(session().draft.cursor.proposal?.action).toBe("disband");
    expect(plan(made)).toEqual([orders[0]]);
    made.dispatch(cancelProposal());
    expect(plan(made)).toEqual([orders[0]]);
    expect(placeUnitIds(session())).toEqual([sierra]);
  });

  it("does nothing when no one is planning", () => {
    const made = testStore();
    made.dispatch(giveGroupOrder([covadonga], orders[0] as UnitOrder));
    expect(made.getState().game.session.phase).not.toBe("planning");
  });
});

describe("a contested place's roles", () => {
  it("names the attackers and the defender from the stored roles, each side's badge, and nothing elsewhere", () => {
    const asturias = territory("asturias");
    const sides = standingSides(scenario, start, asturias);
    expect(sides).toEqual({ attackers: [republic], defender: faction("north") });
    expect(roleOf(sides, republic)).toBe("attacker");
    expect(roleOf(sides, faction("north"))).toBe("defender");
    expect(roleOf(sides, faction("south"))).toBeUndefined();
    expect(roleOf(undefined, republic)).toBeUndefined();
    expect([roleWord("attacker"), roleWord("defender")]).toEqual([t("card.roleAttacker"), t("card.roleDefender")]);
    expect(standingBanner(scenario, sides!)).toEqual({
      note: t("card.standingSame"),
      text: "Republican Government attacks, Northern Insurgent Command defends."
    });
    expect(standingBanner(scenario, { attackers: [republic, faction("south")], defender: faction("north") }).text).toBe(
      "Republican Government and Southern Insurgent Command attack, Northern Insurgent Command defends." // wording-ok: sentence assembled from several catalog lines, scenario names or fragments of one
    );
    expect(standingSides(scenario, start, madrid)).toBeUndefined();
  });
});
