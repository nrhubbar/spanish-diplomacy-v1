import { createReducer } from "@reduxjs/toolkit";
import { omit } from "../engine/objects";
import type { ActorKind, FactionId, Scenario, ScenarioId } from "../engine/types";
import type { GameId, GameRefusal, PlayerView } from "../game/types";
import type { OnlineRefusal } from "../game/client";
import { refusedFeedback } from "../presentation/orders/feedback";
import type { ScenarioRegistry } from "../scenarios/registry";
import * as act from "./gameActions";
import {
  backOut,
  cancelIdleSupport,
  chooseAllUnits,
  chooseRoute,
  chooseTarget,
  digIn,
  giveOrder,
  openSubject,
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
import { restoreDraft, undoDrop } from "./planning/dropUndo";
import { takeBackOrders } from "./planning/takeBack";
import type { Assignments, Session } from "./session";
import { sessionFromView } from "./sessionView";

/**
 * The game's reducer. It is written with `createReducer` over the actions in `gameActions.ts`,
 * not with `createSlice`, because the two load apart: the first screens dispatch these actions
 * before the game has loaded, and the reducer comes with the game's chunk (`runtime/install.ts`).
 * The shell's own slices load whole with the first screen, so they use `createSlice`.
 */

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

type Transition = (scenario: Scenario, planning: PlanningSession) => Session;
type ScenarioOf = (id: ScenarioId) => Scenario;

const idle: GameState = { session: { phase: "idle" } };

/** A state that holds only this session: leaving a screen forgets the view and the turn read. */
const only = (session: Session): GameState => ({ session });

function setupFor(scenario: Scenario): Session {
  const assignments: Record<FactionId, ActorKind> = {};
  for (const faction of scenario.factions) assignments[faction.id] = faction.defaultActor;
  return { assignments, phase: "setup", scenarioId: scenario.id };
}

/** The player's orders have gone to the host: until they are taken back, nothing the screen does edits them. */
/**
 * Send pressed: the seat counts as sent at once, as it will once the host answers, so nothing more
 * can be changed or sent while the host works (a game on this device waits on its computer players).
 * The host's next view says what stands.
 */
function sending(state: GameState): GameState {
  const { session } = state;
  if (session.phase !== "planning" || sent(session)) return state;
  return {
    ...state,
    session: { ...session, game: { ...session.game, ready: [...session.game.ready, session.factionId] } }
  };
}

/** A refusal is the host's answer too: the seat is sent only if the host's last view says so. */
/** The host answered with a refusal: a seat marked sent is unmarked, and a setup that was starting can start again. */
function unsent(state: GameState): GameState {
  const { session, view } = state;
  if (session.phase === "setup" && session.starting === true) return { ...state, session: omit(session, "starting") };
  if (session.phase !== "planning" || view?.gameId !== session.game.gameId) return state;
  return { ...state, session: { ...session, game: { ...session.game, ready: view.ready } } };
}

function sent(session: Session): boolean {
  return session.phase === "planning" && session.game.ready.includes(session.factionId);
}

/** Runs an edit of the plan, then drops any order it left breaking a treaty or supporting nothing. */
function edited(scenarioOf: ScenarioOf, session: Session, transition: Transition): Session {
  if (session.phase !== "planning" || sent(session)) return session;
  const scenario = scenarioOf(session.game.scenarioId);
  const after = transition(scenario, session);
  if (after.phase !== "planning") return after;
  return guardBreaches(scenario, session, cancelIdleSupport(scenario, session, after));
}

function planned(scenarioOf: ScenarioOf, state: GameState, transition: Transition): GameState {
  const session = edited(scenarioOf, state.session, transition);
  return session === state.session ? state : { ...state, session };
}

/** Looking at a place is allowed after Send: the transition runs, and the plan comes back as it was. */
function viewed(scenarioOf: ScenarioOf, state: GameState, transition: Transition): GameState {
  const { session } = state;
  if (session.phase !== "planning" || !sent(session)) return planned(scenarioOf, state, transition);
  const after = transition(scenarioOf(session.game.scenarioId), session);
  if (after.phase !== "planning") return state;
  return { ...state, session: { ...after, draft: { ...after.draft, plan: session.draft.plan } } };
}

/** Start asks for a game only when every side is a person here or the computer; else it says which side needs one. */
function started(scenarioOf: ScenarioOf, state: GameState): GameState {
  const { session } = state;
  if (session.phase !== "setup") return state;
  const unsupported = scenarioOf(session.scenarioId).factions.find((faction) => {
    const kind = session.assignments[faction.id];
    return kind !== "local-human" && kind !== "computer";
  });
  if (unsupported !== undefined)
    return only({ ...session, feedback: { code: "player-needed", factionId: unsupported.id } });
  return {
    ...state,
    session: { assignments: session.assignments, phase: "setup", scenarioId: session.scenarioId, starting: true }
  };
}

function nextTurn(state: GameState): GameState {
  const { session, view } = state;
  if (session.phase !== "resolution" || view === undefined) return state;
  const read: GameState = { ...state, readTurn: session.result.turnNumber };
  return { ...read, session: sessionFromView(read, view) };
}

/** A view from the host: the session it calls for, unless the player has left or a newer view came first. */
function withView(state: GameState, view: PlayerView): GameState {
  // The player left while the host was answering (an online lobby that is opening its game is not leaving).
  if (state.session.phase === "idle" && state.joining !== view.gameId) return state;
  const same = state.view?.gameId === view.gameId;
  // Answers can overtake each other; an older one never undoes a newer.
  if (same && state.view.version > view.version) return state;
  const next: GameState = {
    session: state.session,
    view,
    ...(same && state.readTurn !== undefined ? { readTurn: state.readTurn } : {})
  };
  const session = sessionFromView(next, view);
  if (session.phase !== "idle" || view.viewer === undefined) return { ...next, session };
  // A game opened with every seat of the player's already sent: the planning screen, showing what was sent.
  const draft = draftFrom(view.saved?.orders ?? []);
  return { ...next, session: { draft, factionId: view.viewer, game: view, phase: "planning" } };
}

/**
 * What a refusal does to the plan. A stale revision means the host sent the saved orders back
 * first, so the screen shows what will stand; bad orders for this turn are said on the card.
 */
function refusedPlan(
  state: GameState,
  planning: PlanningSession,
  refusal: GameRefusal | OnlineRefusal,
  turnNumber: number | undefined
): Session {
  const saved = state.view?.saved;
  if (refusal.code === "stale-revision" && saved !== undefined) return { ...planning, draft: draftFrom(saved.orders) };
  const thisTurn = (turnNumber ?? planning.game.state.turnNumber) === planning.game.state.turnNumber;
  if (refusal.code !== "bad-orders" || !thisTurn) return planning;
  return { ...planning, draft: { ...planning.draft, feedback: refusedFeedback(refusal.refusal) } };
}

/**
 * Game reducer built around an injected scenario registry. Every case is a pure
 * Session -> Session transition; no case mutates state.
 */
export function createGameReducer(dependencies: GameReducerDependencies) {
  const scenarioOf: ScenarioOf = (id) => dependencies.registry.require(id).scenario;
  const plan = (state: GameState, transition: Transition): GameState => planned(scenarioOf, state, transition);
  const look = (state: GameState, transition: Transition): GameState => viewed(scenarioOf, state, transition);

  return createReducer<GameState>(idle, (builder) => {
    builder
      .addCase(act.openSetup, () => {
        const [first] = dependencies.registry.list().filter((summary) => summary.listed);
        return only(first === undefined ? { phase: "idle" } : setupFor(scenarioOf(first.id)));
      })
      // While Start is being set up the choices are fixed: the game being made is the one they show.
      .addCase(act.chooseScenario, (state, { payload }) =>
        only(
          state.session.phase === "setup" && state.session.starting !== true
            ? setupFor(scenarioOf(payload))
            : state.session
        )
      )
      .addCase(act.setActorKind, (state, { payload }) => {
        const { session } = state;
        if (session.phase !== "setup" || session.starting === true) return state;
        const assignments: Assignments = { ...session.assignments, [payload.factionId]: payload.kind };
        return only({ assignments, phase: "setup", scenarioId: session.scenarioId });
      })
      .addCase(act.returnHome, () => idle)
      .addCase(act.joinOnlineGame, (state, { payload }) =>
        state.session.phase === "idle" ? { session: state.session, joining: payload } : state
      )
      .addCase(act.exitGame, () => idle)
      .addCase(act.startGame, (state) => started(scenarioOf, state))
      .addCase(act.clickMapTerritory, (state, { payload }) =>
        look(state, (scenario, planning) => tapTerritory(scenario, planning, payload))
      )
      .addCase(act.openSubject, (state, { payload }) =>
        look(state, (_scenario, planning) => openSubject(planning, payload))
      )
      .addCase(act.toggleUnitChoice, (state, { payload }) =>
        plan(state, (scenario, planning) => toggleUnit(scenario, planning, payload))
      )
      .addCase(act.chooseAllUnitChoices, (state, { payload }) =>
        plan(state, (scenario, planning) => chooseAllUnits(scenario, planning, payload))
      )
      .addCase(act.proposeAction, (state, { payload }) =>
        plan(state, (scenario, planning) => propose(scenario, planning, payload))
      )
      .addCase(act.chooseProposalTarget, (state, { payload }) =>
        plan(state, (scenario, planning) => chooseTarget(scenario, planning, payload.target, payload.routeIndex))
      )
      .addCase(act.chooseProposalRoute, (state, { payload }) =>
        plan(state, (_scenario, planning) => chooseRoute(planning, payload))
      )
      .addCase(act.toggleProposalForce, (state, { payload }) =>
        plan(state, (scenario, planning) => toggleForce(scenario, planning, payload))
      )
      .addCase(act.giveProposal, (state) => plan(state, giveOrder))
      .addCase(act.cancelProposal, (state) => plan(state, (_scenario, planning) => backOut(planning)))
      .addCase(act.takeBackUnitOrders, (state, { payload }) =>
        plan(state, (scenario, planning) => takeBackOrders(scenario, planning, payload))
      )
      .addCase(act.digInUnits, (state, { payload }) =>
        plan(state, (scenario, planning) => digIn(scenario, planning, payload.unitIds))
      )
      .addCase(act.replenishUnits, (state) => plan(state, replenishHere))
      .addCase(act.queueBuildOrder, (state, { payload }) =>
        plan(state, (scenario, planning) => planBuild(scenario, planning, payload))
      )
      .addCase(act.queueManifestOrder, (state, { payload }) =>
        plan(state, (scenario, planning) => planManifestOrder(scenario, planning, payload))
      )
      .addCase(act.confirmBreach, (state) =>
        state.session.phase === "planning" && !sent(state.session)
          ? { ...state, session: giveHeldOrder(state.session) }
          : state
      )
      .addCase(act.dismissBreach, (state) =>
        state.session.phase === "planning" ? { ...state, session: dropHeldOrder(state.session) } : state
      )
      .addCase(act.removeFromPlan, (state, { payload }) =>
        plan(state, (scenario, planning) => removeEntries(scenario, planning, payload))
      )
      .addCase(act.undoDrop, (state, { payload }) => plan(state, (_scenario, planning) => undoDrop(planning, payload)))
      .addCase(act.restoreDraft, (state, { payload }) =>
        plan(state, (_scenario, planning) => restoreDraft(planning, payload))
      )
      .addCase(act.changeRecruitQuantity, (state, { payload: { quantity, territoryId, unitTypeId } }) =>
        plan(state, (scenario, planning) => setRecruitQuantity(scenario, planning, territoryId, unitTypeId, quantity))
      )
      .addCase(act.startNextTurn, nextTurn)
      .addCase(act.viewReceived, (state, { payload }) => withView(state, payload))
      .addCase(act.endTurn, sending)
      .addCase(act.commandRefused, (state, { payload: { refusal, turnNumber } }) => {
        const answered = unsent(state);
        return plan(answered, (_scenario, planning) => refusedPlan(answered, planning, refusal, turnNumber));
      });
  });
}
