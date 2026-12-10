import { describe, expect, it } from "vitest";
import type { ActorKind, ScenarioId } from "../../main/engine/types";
import { createScenarioRegistry } from "../../main/scenarios/registry";
import { applyCommand, createGame, drawEntropy } from "../../main/game/service";
import { seededEntropy } from "../../sim/entropy";
import type { PlayerId, Seat } from "../../main/game/types";
import {
  beginPlanning,
  cancelProposal,
  chooseAllUnitChoices,
  chooseProposalTarget,
  chooseScenario,
  clickMapTerritory,
  digInUnits,
  endTurn,
  exitGame,
  openSetup,
  openSubject,
  proposeAction,
  removeFromPlan,
  replenishUnits,
  returnHome,
  setActorKind,
  startGame,
  startNextTurn,
  toggleUnitChoice
} from "../../main/state/gameActions";
import { loadMapAssets } from "../../main/state/mapAssetsSlice";
import { isPathAllowed, paths, routeForSession } from "../../main/state/routing";
import { selectRevealedOrders, selectSubmissionStatus } from "../../main/state/selectors";
import { offersHere, type PlanningSession, unitKey } from "../../main/state/planning";
import { emptyDraft, type Session } from "../../main/state/session";
import { createAppStore } from "../../main/state/store";
import { initialGameState } from "../../main/engine/resolution";
import {
  faction,
  spain,
  spainId,
  territory,
  testRegistry,
  testStore,
  tiny,
  tinyId,
  unit,
  testGame,
  testPlayer,
  told,
  seedNextGame
} from "../support/support";
import { compactShapeOf, shapeOf } from "../support/drafts";

function startWith(assignments: Record<string, ActorKind>, scenarioId: ScenarioId = spainId, seed = 11) {
  const store = testStore();
  store.dispatch(openSetup());
  store.dispatch(chooseScenario(scenarioId));
  for (const [factionId, kind] of Object.entries(assignments)) {
    store.dispatch(setActorKind({ factionId: faction(factionId), kind }));
  }
  seedNextGame(String(seed));
  store.dispatch(startGame());
  return store;
}

const session = (store: ReturnType<typeof testStore>): Session => store.getState().game.session;

describe("setup", () => {
  it("defaults assignments from scenario data and switches scenarios", () => {
    const store = testStore();
    store.dispatch(openSetup());
    expect(session(store)).toMatchObject({
      assignments: { north: "computer", republic: "local-human", south: "computer" },
      phase: "setup",
      scenarioId: spainId
    });
    store.dispatch(chooseScenario(tinyId));
    expect(session(store)).toMatchObject({ assignments: { blue: "computer", red: "local-human" }, scenarioId: tinyId });
    store.dispatch(returnHome());
    expect(session(store).phase).toBe("idle");
  });

  it("refuses unsupported actors with inline feedback (B12)", () => {
    const store = startWith({ north: "online-human" });
    expect(session(store)).toMatchObject({
      feedback: { code: "player-needed", factionId: expect.anything() as unknown },
      phase: "setup"
    });
  });

  it("ignores game commands outside their phase", () => {
    const store = testStore();
    store.dispatch(beginPlanning());
    store.dispatch(endTurn());
    store.dispatch(startNextTurn());
    store.dispatch(setActorKind({ factionId: faction("north"), kind: "computer" }));
    store.dispatch(chooseScenario(tinyId));
    store.dispatch(startGame());
    store.dispatch(clickMapTerritory(territory("madrid")));
    expect(session(store)).toEqual({ phase: "idle" });
  });

  it("stays idle when no scenarios are registered", () => {
    const empty = createScenarioRegistry({ maps: {}, rawAssets: {}, scenarios: {}, urlAssets: {} });
    const store = createAppStore({ registry: empty });
    store.dispatch(openSetup());
    expect(store.getState().game.session.phase).toBe("idle");
  });
});

describe("turn coordination", () => {
  it("resolves at once when the only local player ends the turn (T1)", () => {
    const store = startWith({});
    expect(session(store)).toMatchObject({ factionId: "republic", phase: "planning" });
    store.dispatch(endTurn());
    const resolved = session(store);
    expect(resolved.phase).toBe("resolution");
    expect(routeForSession(resolved)).toBe(paths.resolution);
    expect(selectRevealedOrders(resolved).map((entry) => entry.factionId)).toEqual(["republic", "north", "south"]);
    expect(resolved.phase === "resolution" && resolved.game.state.turnNumber).toBe(1);
    store.dispatch(startNextTurn());
    const next = session(store);
    expect(next).toMatchObject({ factionId: "republic", phase: "planning" });
    expect(next.phase === "planning" && next.game.state.turnNumber).toBe(2);
    expect(next.phase === "planning" && next.game.history).toHaveLength(1);
  });

  it("hands off privately between local players, then resolves on the last End Turn", () => {
    const store = startWith({ north: "local-human" });
    expect(session(store)).toMatchObject({ factionId: "republic", phase: "handoff" });
    expect(session(store)).not.toHaveProperty("fromFactionId");
    expect(selectRevealedOrders(session(store))).toEqual([]);
    store.dispatch(beginPlanning());
    expect(session(store)).toMatchObject({ factionId: "republic", phase: "planning" });
    store.dispatch(endTurn());
    expect(session(store)).toMatchObject({ factionId: "north", fromFactionId: "republic", phase: "handoff" });
    expect(selectSubmissionStatus(spain(), session(store))).toEqual([
      { abbreviation: "REP", factionId: "republic", name: "Republican Government", ready: true },
      { abbreviation: "NIC", factionId: "north", name: "Northern Insurgent Command", ready: false },
      // A local computer player is always ready.
      { abbreviation: "SIC", factionId: "south", name: "Southern Insurgent Command", ready: true }
    ]);
    expect(selectRevealedOrders(session(store))).toEqual([]);
    const waiting = session(store);
    store.dispatch(endTurn());
    expect(session(store)).toBe(waiting);
    store.dispatch(beginPlanning());
    expect(session(store)).toMatchObject({ factionId: "north", phase: "planning" });
    expect(selectRevealedOrders(session(store))).toEqual([]);
    store.dispatch(endTurn());
    expect(session(store).phase).toBe("resolution");
    expect(selectRevealedOrders(session(store)).map((entry) => entry.factionId)).toEqual([
      "republic",
      "north",
      "south"
    ]);
    store.dispatch(startNextTurn());
    const next = session(store);
    expect(next).toMatchObject({ factionId: "republic", phase: "handoff" });
    expect(next).not.toHaveProperty("fromFactionId");
    expect(next.phase === "handoff" && next.game.state.turnNumber).toBe(2);
  });

  it("lets computers lock first when the local player comes later", () => {
    const store = startWith({ republic: "computer", south: "local-human" });
    expect(session(store)).toMatchObject({ factionId: "south", phase: "planning" });
    expect(selectSubmissionStatus(spain(), session(store)).map((entry) => entry.ready)).toEqual([true, true, false]);
    store.dispatch(endTurn());
    expect(session(store).phase).toBe("resolution");
  });

  it("runs an all-computer game without stopping", () => {
    const store = startWith({ republic: "computer" });
    expect(session(store).phase).toBe("resolution");
    expect(selectRevealedOrders(session(store)).map((entry) => entry.factionId)).toEqual([
      "republic",
      "north",
      "south"
    ]);
    store.dispatch(startNextTurn());
    const next = session(store);
    expect(next.phase).toBe("resolution");
    expect(next.phase === "resolution" && next.game.state.turnNumber).toBe(2);
  });

  it("replays identically from the same seed (R3)", () => {
    // Four turns on two seeds: a Spain turn's planning cost grows with the turn number, and six
    // turns on three seeds timed out under the full suite. Replay is the same proof at any length.
    const run = (seed: number) => {
      const store = startWith({ republic: "computer" }, spainId, seed);
      const results: unknown[] = [];
      for (let turn = 0; turn < 4 && session(store).phase === "resolution"; turn += 1) {
        const current = session(store);
        if (current.phase === "resolution") results.push(current.result);
        store.dispatch(startNextTurn());
      }
      return results;
    };
    for (const seed of [1, 2]) expect(run(seed)).toEqual(run(seed));
  });

  it("never plans or skips a seat somebody else plays, and refuses a game with a seat missing", () => {
    const scenario = tiny();
    const game = (seats: Readonly<Record<string, Seat>>) =>
      createGame(
        scenario,
        { gameId: testGame, scenarioVersion: "test", seats, timerMinutes: 0 },
        0,
        seededEntropy(1)()
      );
    const online = game({ blue: { kind: "computer" }, red: { kind: "human", playerId: "somebody-else" as PlayerId } });
    expect(online.orders[faction("red")]).toEqual({ ended: false, orders: [], revision: 0 });
    for (const command of [
      { kind: "advance" as const, turnNumber: 1 },
      { factionId: faction("red"), kind: "end-turn" as const, orders: [], revision: 1, turnNumber: 1 }
    ]) {
      expect(applyCommand(scenario, online, testPlayer, command, 0, drawEntropy(seededEntropy(1)))).toEqual({
        ok: false,
        refusal: { code: "not-your-seat" }
      });
    }
    expect(() => game({ blue: { kind: "computer" } })).toThrow("has no seat");
  });
});

describe("planning drafts", () => {
  const draftOf = (store: ReturnType<typeof testStore>) => {
    const current = session(store);
    if (current.phase !== "planning") throw new Error(`Expected planning, got ${current.phase}`);
    return compactShapeOf(current);
  };

  it("ticks no army on opening a place, then toggles single armies (U-20, Revision 3)", () => {
    const store = startWith({});
    store.dispatch(clickMapTerritory(territory("valencia")));
    expect(draftOf(store)).toEqual({ orders: [], selectedTerritoryId: "valencia", selectedUnitIds: [] });
    store.dispatch(chooseAllUnitChoices(true));
    expect(draftOf(store).selectedUnitIds).toEqual(["rep-otumba-9", "rep-guadalajara-10"]);
    store.dispatch(toggleUnitChoice(unit("rep-otumba-9")));
    expect(draftOf(store).selectedUnitIds).toEqual(["rep-guadalajara-10"]);
    store.dispatch(toggleUnitChoice(unit("rep-otumba-9")));
    expect(draftOf(store).selectedUnitIds).toEqual(["rep-otumba-9", "rep-guadalajara-10"]);
    store.dispatch(toggleUnitChoice(unit("rep-otumba-9")));
    store.dispatch(toggleUnitChoice(unit("rep-guadalajara-10")));
    expect(draftOf(store)).toEqual({ orders: [], selectedTerritoryId: "valencia", selectedUnitIds: [] });
    // Another side's unit, or one elsewhere, is not the place's to choose.
    store.dispatch(toggleUnitChoice(unit("north-zamora-29")));
    expect(draftOf(store).selectedUnitIds).toEqual([]);
    store.dispatch(chooseAllUnitChoices(true));
    expect(draftOf(store).selectedUnitIds).toEqual(["rep-otumba-9", "rep-guadalajara-10"]);
    store.dispatch(openSubject(undefined));
    expect(draftOf(store)).toEqual({ orders: [], selectedUnitIds: [] });
  });

  it("gives the ticked armies an order on a tap on the target, then unticks them all (note 11, U-20, Revision 3)", () => {
    const store = startWith({});
    store.dispatch(clickMapTerritory(territory("valencia")));
    store.dispatch(toggleUnitChoice(unit("rep-guadalajara-10")));
    store.dispatch(proposeAction("move"));
    expect(draftOf(store).stage).toEqual({ orderKind: "move", step: "choose-destination" });
    store.dispatch(clickMapTerritory(territory("castilla-la-mancha")));
    expect(draftOf(store)).toMatchObject({
      feedback: {
        code: "order-given",
        order: "move",
        territoryId: "castilla-la-mancha",
        undo: { before: [] },
        unitIds: ["rep-guadalajara-10"]
      },
      orders: [
        {
          factionId: "republic",
          from: "valencia",
          kind: "move",
          to: "castilla-la-mancha",
          unitId: "rep-guadalajara-10"
        }
      ],
      selectedTerritoryId: "valencia",
      selectedUnitIds: []
    });
    store.dispatch(removeFromPlan([unitKey(unit("rep-guadalajara-10"))]));
    expect(draftOf(store).orders).toEqual([]);
  });

  it("closes the target list whenever the chosen units change", () => {
    const store = startWith({});
    store.dispatch(clickMapTerritory(territory("madrid")));
    store.dispatch(chooseAllUnitChoices(true));
    for (const change of [toggleUnitChoice(unit("rep-wad-ras-1")), chooseAllUnitChoices(true)]) {
      store.dispatch(proposeAction("move"));
      expect(draftOf(store).stage).toEqual({ orderKind: "move", step: "choose-destination" });
      store.dispatch(change);
      expect(draftOf(store).stage).toBeUndefined();
    }
  });

  it("backs out of an order and keeps the armies chosen", () => {
    const store = startWith({});
    store.dispatch(clickMapTerritory(territory("valencia")));
    store.dispatch(toggleUnitChoice(unit("rep-guadalajara-10")));
    store.dispatch(proposeAction("move"));
    store.dispatch(cancelProposal());
    expect(draftOf(store)).toEqual({
      orders: [],
      selectedTerritoryId: "valencia",
      selectedUnitIds: ["rep-guadalajara-10"]
    });
  });

  it("leaves an open target list alone on a tap off its targets, and plans nothing it does not list (U-10, B8)", () => {
    const store = startWith({});
    store.dispatch(proposeAction("move"));
    expect(draftOf(store)).toEqual({ orders: [], selectedUnitIds: [] });
    store.dispatch(clickMapTerritory(territory("madrid")));
    store.dispatch(chooseAllUnitChoices(true));
    store.dispatch(proposeAction("move"));
    for (const stray of ["madrid", "galicia"]) {
      store.dispatch(clickMapTerritory(territory(stray)));
      expect(draftOf(store)).toMatchObject({
        orders: [],
        selectedTerritoryId: "madrid",
        stage: { orderKind: "move", step: "choose-destination" }
      });
    }
    store.dispatch(chooseProposalTarget({ kind: "territory", territoryId: territory("galicia") }));
    expect(draftOf(store)).toMatchObject({ orders: [], stage: { orderKind: "move", step: "choose-destination" } });
    expect(draftOf(store).feedback).toBeUndefined();
    expect(store.getState().notifications.notifications).toEqual([]);
  });

  it("offers no target across the sea to armies that cannot sail", () => {
    const store = startWith({}, tinyId);
    store.dispatch(clickMapTerritory(territory("westfold")));
    store.dispatch(chooseAllUnitChoices(true));
    store.dispatch(proposeAction("move"));
    expect(draftOf(store).stage).toEqual({ orderKind: "move", step: "choose-destination" });
    store.dispatch(clickMapTerritory(territory("isle")));
    expect(draftOf(store)).toMatchObject({ orders: [], stage: { orderKind: "move", step: "choose-destination" } });
    expect(draftOf(store).feedback).toBeUndefined();
  });
});

describe("standing orders: Dig in and Rest (O1-O5, U-16)", () => {
  const planningOf = (store: ReturnType<typeof testStore>): PlanningSession => {
    const current = session(store);
    if (current.phase !== "planning") throw new Error(`Expected planning, got ${current.phase}`);
    return current;
  };
  /** The planning session with some of its armies demoralized. */
  const shaken = (planning: PlanningSession, ids: readonly string[]): PlanningSession => {
    const units = { ...planning.game.state.units };
    for (const id of ids) {
      const current = units[unit(id)];
      if (current !== undefined) units[unit(id)] = { ...current, morale: { demoralized: true, quietTurns: 0 } };
    }
    return { ...planning, game: { ...planning.game, state: { ...planning.game.state, units } } };
  };
  const scenario = spain();
  const digInOffer = (planning: PlanningSession) =>
    offersHere(scenario, planning).find((offer) => offer.kind === "dig-in");

  it("ticks every army with Tick all, and offers Dig in to the healthy ones only", () => {
    const store = startWith({});
    store.dispatch(clickMapTerritory(territory("valencia")));
    store.dispatch(chooseAllUnitChoices(true));
    const planning = planningOf(store);
    expect(shapeOf(planning).selectedUnitIds).toEqual(["rep-otumba-9", "rep-guadalajara-10"]);
    expect(digInOffer(planning)).toMatchObject({
      availability: { ok: true },
      unitIds: ["rep-otumba-9", "rep-guadalajara-10"]
    });
    const tired = shaken(planning, ["rep-otumba-9"]);
    expect(digInOffer(tired)).toMatchObject({ availability: { ok: true }, unitIds: ["rep-guadalajara-10"] });
  });

  it("never lets demoralized armies dig in: they rest", () => {
    const store = startWith({});
    store.dispatch(clickMapTerritory(territory("valencia")));
    store.dispatch(toggleUnitChoice(unit("rep-otumba-9")));
    const restOnly = shaken(planningOf(store), ["rep-otumba-9"]);
    const offer = digInOffer(restOnly);
    expect(offer?.availability.ok).toBe(false);
    if (offer?.availability.ok !== false) throw new Error("Expected a refusal.");
    expect(told(scenario, { code: "refused", refusals: [offer.availability.refusal] })).toBe(
      "Demoralized units can't dig in. They rest."
    );
  });

  it("cancels a move with Dig in, replaces it with another Move, and records no order for it", () => {
    const store = startWith({});
    store.dispatch(clickMapTerritory(territory("valencia")));
    store.dispatch(chooseAllUnitChoices(true));
    store.dispatch(proposeAction("move"));
    store.dispatch(clickMapTerritory(territory("castilla-la-mancha")));
    expect(shapeOf(planningOf(store)).orders).toHaveLength(2);

    // Move again replaces an order where it stands rather than adding one.
    store.dispatch(toggleUnitChoice(unit("rep-otumba-9")));
    store.dispatch(proposeAction("move"));
    store.dispatch(clickMapTerritory(territory("catalunya")));
    expect(shapeOf(planningOf(store)).orders.map((order) => [order.unitId, order.to])).toEqual([
      ["rep-otumba-9", "catalunya"],
      ["rep-guadalajara-10", "castilla-la-mancha"]
    ]);

    store.dispatch(digInUnits({ unitIds: [unit("rep-otumba-9")] }));
    expect(compactShapeOf(planningOf(store))).toEqual({
      feedback: { code: "stay-planned", order: "entrench", units: 1 },
      orders: [
        {
          factionId: "republic",
          from: "valencia",
          kind: "move",
          to: "castilla-la-mancha",
          unitId: "rep-guadalajara-10"
        }
      ],
      selectedTerritoryId: "valencia",
      selectedUnitIds: []
    });
    expect(store.getState().standing.dugIn).toEqual(["rep-otumba-9"]);

    store.dispatch(removeFromPlan([unitKey(unit("rep-guadalajara-10"))]));
    expect(planningOf(store).draft.plan.entries).toEqual([]);
  });
});

describe("Replenish in one action (R5, U12)", () => {
  it("replenishes the open place's worn units, and does nothing with no place open", () => {
    const scenario = spain();
    const start = initialGameState(scenario);
    const worn = Object.values(start.units).find(
      (army) => army.factionId === faction("republic") && army.territoryId === territory("valencia")
    )!;
    const state = {
      ...start,
      units: { ...start.units, [worn.id]: { ...worn, strength: Math.round(worn.strength / 2) } }
    };
    const game = {
      assignments: { [faction("republic")]: "local-human" as const },
      history: [],
      ready: [],
      scenarioId: spainId,
      gameId: testGame,
      state
    };
    const store = testStore({
      game: { session: { draft: emptyDraft, factionId: faction("republic"), game, phase: "planning" } }
    });
    const planning = (): PlanningSession => {
      const current = session(store);
      if (current.phase !== "planning") throw new Error(`Expected planning, got ${current.phase}`);
      return current;
    };
    store.dispatch(replenishUnits());
    expect(planning().draft.plan.entries).toEqual([]);
    store.dispatch(clickMapTerritory(territory("valencia")));
    store.dispatch(chooseAllUnitChoices(true));
    store.dispatch(replenishUnits());
    expect(shapeOf(planning()).replenishments.map((order) => order.unitId)).toEqual([worn.id]);
    expect(planning().draft.feedback).toEqual({ code: "replenish-planned", units: 1 });
  });
});

describe("routing (R5)", () => {
  it("maps each phase to one path and allows settings in and out of games", () => {
    const store = startWith({});
    expect(routeForSession({ phase: "idle" })).toBe(paths.home);
    expect(routeForSession(session(store))).toBe(paths.orders);
    expect(isPathAllowed({ phase: "idle" }, paths.settings)).toBe(true);
    expect(isPathAllowed(session(store), paths.settings)).toBe(true);
    expect(isPathAllowed(session(store), paths.resolution)).toBe(false);
    store.dispatch(exitGame());
    expect(session(store)).toEqual({ phase: "idle" });
  });

  it("refuses the retired reveal path in every phase (T1)", () => {
    const retired = "/reveal";
    expect(Object.values(paths)).not.toContain(retired);
    const store = startWith({});
    expect(isPathAllowed({ phase: "idle" }, retired)).toBe(false);
    expect(isPathAllowed(session(store), retired)).toBe(false);
    store.dispatch(endTurn());
    expect(isPathAllowed(session(store), retired)).toBe(false);
    expect(routeForSession(session(store))).toBe(paths.resolution);
    store.dispatch(exitGame());
    expect(session(store)).toEqual({ phase: "idle" });
  });
});

describe("map asset loading", () => {
  it("loads assets once and surfaces failures as notifications (B9)", async () => {
    const store = testStore();
    await store.dispatch(loadMapAssets(tinyId));
    expect(store.getState().mapAssets.status[tinyId]).toBe("ready");
    expect(testRegistry().peekAssets(tinyId)?.geometrySvg).toContain("tf-harbor");
    await store.dispatch(loadMapAssets(tinyId));

    const broken = createScenarioRegistry({
      maps: { "x/map.json": { ...(await import("../fixtures/scenarios/tiny-front/map.json")).default } },
      rawAssets: {
        "src/test/fixtures/scenarios/tiny-front/geometry.svg": () => Promise.resolve("<svg></svg>"),
        "src/test/fixtures/scenarios/tiny-front/foot.svg": () => Promise.resolve("<svg></svg>")
      },
      scenarios: { "x/scenario.json": (await import("../fixtures/scenarios/tiny-front/scenario.json")).default },
      urlAssets: {}
    });
    const failing = createAppStore({ registry: broken });
    await failing.dispatch(loadMapAssets(tinyId));
    expect(failing.getState().mapAssets.status[tinyId]).toBe("failed");
    expect(failing.getState().notifications.notifications[0]?.notice.code).toBe("map-failed");
  });
});
