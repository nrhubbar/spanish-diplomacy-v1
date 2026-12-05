import { createReducer } from "@reduxjs/toolkit";
import {
  cancelProposal, changeRecruitQuantity, chooseAllUnitChoices, chooseProposalRoute, chooseProposalTarget, chooseScenario, clickMapTerritory, commandRefused, confirmBreach, dismissBreach, digInUnits, exitGame, giveProposal, joinOnlineGame, openSetup, openSubject, proposeAction, queueBuildOrder, queueManifestOrder, removeFromPlan, replenishUnits, restoreDraft, returnHome, setActorKind, startGame, startNextTurn, takeBackUnitOrders, toggleProposalForce, toggleUnitChoice, undoDrop, viewReceived
} from "./gameActions";

import type { ActorKind, FactionId, Scenario, ScenarioId } from "../engine/types";
import type { GameId, PlayerView } from "../game/types";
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
  planManifestOrder,
  type PlanningSession,
  propose,
  removeEntries,
  replenishHere,
  setRecruitQuantity,
  tapTerritory,
  toggleForce,
  toggleUnit
} from "./planning";
import { dropHeldOrder, giveHeldOrder, guardBreaches } from "./planning/breach";
import { draftFrom } from "./planning/submitted";
import { restoreDraft as restoreDraftOf, undoDrop as undoDropOf } from "./planning/dropUndo";
import { takeBackOrders } from "./planning/takeBack";
import type { Assignments, Session } from "./session";
import { sessionFromView } from "./sessionView";

// The actions live in `gameActions.ts`; this file stays their old address for the screens that load with the game.
export * from "./gameActions";

export interface GameState {
  /** An online game the player is opening from its lobby: its views are taken although no game is on screen yet. */
  readonly joining?: GameId;
  /** The turn whose report the player has read and moved on from. */
  readonly readTurn?: number;
  readonly session: Session;
  /** The last view the game's host sent; the session is drawn from it. Absent outside a game. */
  readonly view?: PlayerView;
}

export interface GameReducerDependencies {
  readonly registry: Pick<ScenarioRegistry, "list" | "require">;
}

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
    // Orders that have been sent are the host's: no edit changes what the screen shows until they are taken back.
    if (session.game.ready.includes(session.factionId)) return session;
    const scenario = scenarioOf(session.game.scenarioId);
    const after = transition(scenario, session);
    return after.phase === "planning" ? guardBreaches(scenario, session, cancelIdleSupport(scenario, session, after)) : after;
  };
  const set = (session: Session): GameState => ({ session });
  const planned = (state: GameState, transition: (scenario: Scenario, planning: PlanningSession) => Session): GameState => {
    const session = inPlanning(state.session, transition);
    return session === state.session ? state : { ...state, session };
  };
  // Looking at a place is allowed after Send: the transition runs, and the plan comes back as it was.
  const viewed = (state: GameState, transition: (scenario: Scenario, planning: PlanningSession) => Session): GameState => {
    const { session } = state;
    if (session.phase !== "planning" || !session.game.ready.includes(session.factionId)) return planned(state, transition);
    const after = transition(scenarioOf(session.game.scenarioId), session);
    return after.phase === "planning" ? { ...state, session: { ...after, draft: { ...after.draft, plan: session.draft.plan } } } : state;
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
      .addCase(joinOnlineGame, (state, { payload }) => (state.session.phase === "idle" ? { session: state.session, joining: payload } : state))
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
        viewed(state, (scenario, planning) => tapTerritory(scenario, planning, payload)))
      .addCase(openSubject, (state, { payload }) =>
        viewed(state, (_scenario, planning) => openSubjectOf(planning, payload)))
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
      .addCase(queueManifestOrder, (state, { payload }) =>
        planned(state, (scenario, planning) => planManifestOrder(scenario, planning, payload)))
      .addCase(confirmBreach, (state) => (state.session.phase === "planning" && !state.session.game.ready.includes(state.session.factionId) ? { ...state, session: giveHeldOrder(state.session) } : state))
      .addCase(dismissBreach, (state) => (state.session.phase === "planning" ? { ...state, session: dropHeldOrder(state.session) } : state))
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
        // The player left while the host was answering (an online lobby that is opening its game is not leaving).
        if (state.session.phase === "idle" && state.joining !== view.gameId) return state;
        const same = state.view?.gameId === view.gameId;
        // Answers can overtake each other; an older one never undoes a newer.
        if (same && (state.view?.version ?? 0) > view.version) return state;
        const next: GameState = { session: state.session, view, ...(same && state.readTurn !== undefined ? { readTurn: state.readTurn } : {}) };
        const session = sessionFromView(next, view);
        // A game opened with every seat of the player's already sent: the planning screen, showing what was sent.
        if (session.phase === "idle" && view.viewer !== undefined) return { ...next, session: { draft: draftFrom(view.saved?.orders ?? []), factionId: view.viewer, game: view, phase: "planning" } };
        return { ...next, session };
      })
      .addCase(commandRefused, (state, { payload: { refusal, turnNumber } }) => planned(state, (_scenario, planning) =>
        // The host sent the saved orders back first: what the screen shows is what will stand.
        refusal.code === "stale-revision" && state.view?.saved !== undefined ? { ...planning, draft: draftFrom(state.view.saved.orders) } : (refusal.code === "bad-orders" && (turnNumber ?? planning.game.state.turnNumber) === planning.game.state.turnNumber ? { ...planning, draft: { ...planning.draft, feedback: refusedFeedback(refusal.refusal) } } : planning)));
  });
}
