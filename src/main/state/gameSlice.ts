import { createAction, createReducer } from "@reduxjs/toolkit";
import type { ActionKind, TargetRef } from "../engine/actions";
import type { ActorKind, BuildOrder, FactionId, Scenario, ScenarioId, TerritoryId, UnitId, UnitTypeId } from "../engine/types";
import type { GameRefusal, PlayerView } from "../game/types";
import { refusedFeedback } from "../presentation/feedback";
import type { ScenarioRegistry } from "../scenarios/registry";
import {
  backOut,
  cancelIdleSupport,
  chooseAllUnits,
  chooseRoute,
  chooseTarget,
  digIn,
  giveOrder,
  openSubject as openSubjectOf,
  planBuild,
  type PlanKey,
  type PlanningSession,
  propose,
  removeEntries,
  replenishHere,
  setRecruitQuantity,
  type Subject,
  tapTerritory,
  toggleForce,
  toggleUnit
} from "./planning";
import { type DropUndo, restoreDraft as restoreDraftOf, undoDrop as undoDropOf } from "./planning/dropUndo";
import type { Draft } from "./planning/plan";
import { takeBackOrders } from "./planning/groupOrder";
import type { Assignments, Session } from "./session";
import { sessionFromView } from "./sessionView";

export interface GameState {
  /** The turn whose report the player has read and moved on from. */
  readonly readTurn?: number;
  readonly session: Session;
  /** The last view the game's host sent; the session is drawn from it. Absent outside a game. */
  readonly view?: PlayerView;
}

export interface GameReducerDependencies {
  readonly registry: Pick<ScenarioRegistry, "list" | "require">;
}

export const openSetup = createAction("game/openSetup");
export const chooseScenario = createAction<ScenarioId>("game/chooseScenario");
export const setActorKind = createAction<{ readonly factionId: FactionId; readonly kind: ActorKind }>("game/setActorKind");
export const returnHome = createAction("game/returnHome");
export const exitGame = createAction("game/exitGame");
/** Asks the host for a game, on a fresh random seed (`clientMiddleware`). */
export const startGame = createAction("game/startGame");
/** A view from the game's host. */
export const viewReceived = createAction<PlayerView>("game/viewReceived");
/** The host refused a command, and why. */
export const commandRefused = createAction<{ readonly refusal: GameRefusal; readonly turnNumber?: number }>("game/commandRefused");
export const beginPlanning = createAction("game/beginPlanning");
/** U-10: a tap on the map. It opens the place's card, or picks a target or a force of the open list (`tapTerritory`). */
export const clickMapTerritory = createAction<TerritoryId>("game/clickMapTerritory");
/** U-10: opens a place's card, or an aircraft's or general's from it; undefined closes it. */
export const openSubject = createAction<Subject | undefined>("game/openSubject");
/** U-20: Choose units: a unit of the place, or of a force while Invade or Reinforce is open. */
export const toggleUnitChoice = createAction<UnitId>("game/toggleUnitChoice");
/** Revision 3 (item 11): Tick all (true) or untick all (false) of the open place's units. */
export const chooseAllUnitChoices = createAction<boolean>("game/chooseAllUnitChoices");
/** Starts an action from the open card (contract 2.2's kinds). */
export const proposeAction = createAction<ActionKind>("game/proposeAction");
/** A row of a target list: Revision 3 (item 13), the order is given at once, by the route chosen (`routeIndex`) or the best. */
export const chooseProposalTarget = createAction("game/chooseProposalTarget", (target: TargetRef, routeIndex?: number) => ({
  payload: { routeIndex, target }
}));
/** U-21: Change route. */
export const chooseProposalRoute = createAction<number>("game/chooseProposalRoute");
/** U-5: Add or Remove a force of Invade or Reinforce, by where it stands. */
export const toggleProposalForce = createAction<TerritoryId>("game/toggleProposalForce");
/** U-15: Give the order. */
export const giveProposal = createAction("game/giveProposal");
/** Back one step of the open proposal; from its first step, back to the card. */
export const cancelProposal = createAction("game/cancelProposal");
/** O1, U-16: Dig in, one tap, for these units of the open place. No order is recorded. */
/** Revision 4 (item 4): Change order: these units' orders are taken back and they are ticked for another. */
export const takeBackUnitOrders = createAction<readonly UnitId[]>("game/takeBackUnitOrders");

export const digInUnits = createAction<{ readonly unitIds: readonly UnitId[] }>("game/digInUnits");
/** R5: Replenish, one tap, for the open place's units. */
export const replenishUnits = createAction("game/replenishUnits");
/** Contract 2.1, U-15: Remove. Takes orders of any kind out of the plan by their keys; the one way to cancel an order. */
export const removeFromPlan = createAction<readonly PlanKey[]>("game/removeFromPlan");
/** Revision 3 (item 1): Undo after a drop, while the plan still holds what it gave (`planning/dropUndo`). */
export const undoDrop = createAction<DropUndo>("game/undoDrop");
/** Revision 3 (item 1): a drop that could not be given whole puts the draft back as it was. */
export const restoreDraft = createAction<Draft>("game/restoreDraft");
/** U-18: Send orders, the last button of the Orders list. */
export const endTurn = createAction("game/endTurn");
/** X4: how many units of a type the draft recruits at a territory. */
export const changeRecruitQuantity = createAction<{ readonly quantity: number; readonly territoryId: TerritoryId; readonly unitTypeId: UnitTypeId }>("game/changeRecruitQuantity");
export const startNextTurn = createAction("game/startNextTurn");
/** $5: plan a Build order for this turn. */
export const queueBuildOrder = createAction<BuildOrder>("game/queueBuildOrder");

function setupFor(scenario: Scenario): Session {
  const assignments: Record<FactionId, ActorKind> = {};
  for (const faction of scenario.factions) assignments[faction.id] = faction.defaultActor;
  return { assignments, phase: "setup", scenarioId: scenario.id };
}

/**
 * Game reducer built around an injected scenario registry (R6). Every case is a pure
 * Session -> Session transition; no case mutates state.
 */
export function createGameReducer(dependencies: GameReducerDependencies) {
  const scenarioOf = (id: ScenarioId): Scenario => dependencies.registry.require(id).scenario;
  const inPlanning = (session: Session, transition: (scenario: Scenario, planning: PlanningSession) => Session): Session => {
    if (session.phase !== "planning") return session;
    const scenario = scenarioOf(session.game.scenarioId);
    const after = transition(scenario, session);
    return after.phase === "planning" ? cancelIdleSupport(scenario, session, after) : after;
  };
  const set = (session: Session): GameState => ({ session });
  const planned = (state: GameState, transition: (scenario: Scenario, planning: PlanningSession) => Session): GameState => {
    const session = inPlanning(state.session, transition);
    return session === state.session ? state : { ...state, session };
  };
  const initialState: GameState = { session: { phase: "idle" } };

  return createReducer<GameState>(initialState, (builder) => {
    builder
      .addCase(openSetup, () => {
        const [first] = dependencies.registry.list();
        return set(first === undefined ? { phase: "idle" } : setupFor(scenarioOf(first.id)));
      })
      .addCase(chooseScenario, (state, { payload }) =>
        set(state.session.phase === "setup" ? setupFor(scenarioOf(payload)) : state.session)
      )
      .addCase(setActorKind, (state, { payload }) => {
        const session = state.session;
        if (session.phase !== "setup") return state;
        const assignments: Assignments = { ...session.assignments, [payload.factionId]: payload.kind };
        return set({ assignments, phase: "setup", scenarioId: session.scenarioId });
      })
      .addCase(returnHome, () => set({ phase: "idle" }))
      .addCase(exitGame, () => set({ phase: "idle" }))
      .addCase(startGame, (state) => {
        const session = state.session;
        if (session.phase !== "setup") return state;
        const scenario = scenarioOf(session.scenarioId);
        const unsupported = scenario.factions.find((faction) => {
          const kind = session.assignments[faction.id];
          return kind !== "local-human" && kind !== "computer";
        });
        if (unsupported !== undefined) {
          return set({ ...session, feedback: { code: "player-needed", factionId: unsupported.id } });
        }
        return { ...state, session: { assignments: session.assignments, phase: "setup", scenarioId: session.scenarioId } };
      })
      .addCase(clickMapTerritory, (state, { payload }) =>
        planned(state, (scenario, planning) => tapTerritory(scenario, planning, payload)))
      .addCase(openSubject, (state, { payload }) =>
        planned(state, (_scenario, planning) => openSubjectOf(planning, payload)))
      .addCase(toggleUnitChoice, (state, { payload }) =>
        planned(state, (scenario, planning) => toggleUnit(scenario, planning, payload)))
      .addCase(chooseAllUnitChoices, (state, { payload }) =>
        planned(state, (scenario, planning) => chooseAllUnits(scenario, planning, payload)))
      .addCase(proposeAction, (state, { payload }) =>
        planned(state, (scenario, planning) => propose(scenario, planning, payload)))
      .addCase(chooseProposalTarget, (state, { payload }) =>
        planned(state, (scenario, planning) => chooseTarget(scenario, planning, payload.target, payload.routeIndex)))
      .addCase(chooseProposalRoute, (state, { payload }) =>
        planned(state, (_scenario, planning) => chooseRoute(planning, payload)))
      .addCase(toggleProposalForce, (state, { payload }) =>
        planned(state, (scenario, planning) => toggleForce(scenario, planning, payload)))
      .addCase(giveProposal, (state) =>
        planned(state, (scenario, planning) => giveOrder(scenario, planning)))
      .addCase(cancelProposal, (state) =>
        planned(state, (_scenario, planning) => backOut(planning)))
      .addCase(takeBackUnitOrders, (state, { payload }) =>
        planned(state, (scenario, planning) => takeBackOrders(scenario, planning, payload)))
      .addCase(digInUnits, (state, { payload }) =>
        planned(state, (scenario, planning) => digIn(scenario, planning, payload.unitIds)))
      .addCase(replenishUnits, (state) =>
        planned(state, (scenario, planning) => replenishHere(scenario, planning)))
      .addCase(queueBuildOrder, (state, { payload }) =>
        planned(state, (scenario, planning) => planBuild(scenario, planning, payload)))
      .addCase(removeFromPlan, (state, { payload }) =>
        planned(state, (scenario, planning) => removeEntries(scenario, planning, payload)))
      .addCase(undoDrop, (state, { payload }) =>
        planned(state, (_scenario, planning) => undoDropOf(planning, payload)))
      .addCase(restoreDraft, (state, { payload }) =>
        planned(state, (_scenario, planning) => restoreDraftOf(planning, payload)))
      .addCase(changeRecruitQuantity, (state, { payload }) =>
        planned(state, (scenario, planning) => setRecruitQuantity(scenario, planning, payload.territoryId, payload.unitTypeId, payload.quantity)))
      .addCase(startNextTurn, (state) => {
        const { session, view } = state;
        if (session.phase !== "resolution" || view === undefined) return state;
        const read: GameState = { ...state, readTurn: session.result.turnNumber };
        return { ...read, session: sessionFromView(read, view) };
      })
      .addCase(viewReceived, (state, { payload: view }) => {
        // The player left while the host was answering.
        if (state.session.phase === "idle") return state;
        const same = state.view?.gameId === view.gameId;
        // Answers can overtake each other; an older one never undoes a newer.
        if (same && (state.view?.version ?? 0) > view.version) return state;
        const next: GameState = { session: state.session, view, ...(same && state.readTurn !== undefined ? { readTurn: state.readTurn } : {}) };
        return { ...next, session: sessionFromView(next, view) };
      })
      .addCase(commandRefused, (state, { payload: { refusal, turnNumber } }) => planned(state, (_scenario, planning) =>
        (refusal.code === "bad-orders" && (turnNumber ?? planning.game.state.turnNumber) === planning.game.state.turnNumber ? { ...planning, draft: { ...planning.draft, feedback: refusedFeedback(refusal.refusal) } } : planning)));
  });
}
