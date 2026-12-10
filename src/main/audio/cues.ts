import type { UnknownAction } from "@reduxjs/toolkit";
import { modeOf, validateRoute } from "../engine/movement/routes";
import type { MoveMode } from "../engine/network/reach";
import type { MoveOrder, Order, Scenario, ScenarioId } from "../engine/types";
import { scenarioFeatures } from "../presentation/rules/features";
import { isBattle } from "../presentation/battle/grades";
import {
  changeRecruitQuantity,
  chooseProposalTarget,
  clickMapTerritory,
  digInUnits,
  endTurn,
  giveProposal,
  proposeAction,
  queueBuildOrder,
  replenishUnits,
  toggleProposalForce
} from "../state/gameActions";
import { planOrders, stageOf } from "../state/planning";
import { localPlayerCount, type Session } from "../state/session";
import { timeRanOut } from "../state/timeout";
import { clockWarned } from "../state/timerSlice";
import type { TimerState } from "../state/timerSlice";
import type { CueId } from "./sounds";

/** What sounds depend on: the session as its viewer may see it, so no sound tells what a screen hides. */
export interface HeardState {
  readonly session: Session;
  readonly timer: TimerState;
}

type Planning = Extract<Session, { readonly phase: "planning" }>;

/** The seconds left at which the timer is heard as well as seen. */
const warningSeconds = 10;

/** Actions that give an order, so a refusal of one is worth a sound. */
const orderActions: ReadonlySet<string> = new Set(
  [
    changeRecruitQuantity,
    chooseProposalTarget,
    clickMapTerritory,
    digInUnits,
    giveProposal,
    proposeAction,
    queueBuildOrder,
    replenishUnits,
    toggleProposalForce
  ].map((action) => action.type)
);

/** When one action gives orders of several kinds, the rarest is heard. */
const modePrecedence: readonly MoveMode[] = ["rail", "motor", "march", "sea"];

const modeCues: Readonly<Record<MoveMode, CueId>> = { march: "march", motor: "truck", rail: "rail", sea: "order" };

/** The mode a planned move goes by: the engine's own reading of its legs. */
export function moveModeOf(scenario: Scenario, session: Planning, order: MoveOrder): MoveMode {
  const check = validateRoute(scenario, session.game.state, order);
  return check.ok ? modeOf(check.route.shape) : "march";
}

/** The mode a move is heard as: with no trucks in the scenario, a mounted army's ride sounds like a march. */
export function heardMode(scenario: Scenario, mode: MoveMode): MoveMode {
  return mode === "motor" && !scenarioFeatures(scenario).trucks ? "march" : mode;
}

/** The one sound for a set of modes given in one action; undefined for none. */
export function moveCue(modes: readonly MoveMode[], withAircraft: boolean): CueId | undefined {
  if (modes.includes("rail")) return "rail";
  if (withAircraft) return "air";
  const rarest = modePrecedence.find((mode) => modes.includes(mode));
  return rarest === undefined ? undefined : modeCues[rarest];
}

/** Entries of `after` that `before` does not have, by value, counting repeats. */
function added<T>(before: readonly T[] = [], after: readonly T[] = []): readonly T[] {
  const left = before.map((entry) => JSON.stringify(entry));
  return after.filter((entry) => {
    const at = left.indexOf(JSON.stringify(entry));
    if (at === -1) return true;
    left.splice(at, 1);
    return false;
  });
}

/** What the player's own plan gained, as a sound; undefined when it gained nothing. */
function gained(scenario: Scenario, was: readonly Order[], is: readonly Order[], after: Planning): CueId | undefined {
  const orders = added(was, is);
  const moves = orders.filter((order) => order.kind === "move");
  const move = moveCue(
    moves.map((order) => heardMode(scenario, moveModeOf(scenario, after, order))),
    orders.some((order) => order.kind === "air-mission")
  );
  if (move !== undefined) return move;
  if (orders.some((order) => order.kind === "build")) return "build";
  const recruits = orders.filter((order) => order.kind === "recruit");
  if (recruits.length > 0) {
    const first = recruits.some(
      (order) =>
        !was.some(
          (other) =>
            other.kind === "recruit" && other.territoryId === order.territoryId && other.unitTypeId === order.unitTypeId
        )
    );
    return first ? "recruit" : "order";
  }
  return orders.length > 0 ? "order" : undefined;
}

function planningCue(scenario: Scenario, before: Planning, after: Planning, action: UnknownAction): CueId | undefined {
  const secret = localPlayerCount(after.game.assignments) > 1;
  const was = planOrders(before.draft.plan);
  const is = planOrders(after.draft.plan);
  const gain = gained(scenario, was, is, after);
  // Hot seat: another player can hear, so every order sounds the same, refused or not.
  if (gain !== undefined) return secret ? "order" : gain;
  const told = after.draft.feedback !== undefined && after.draft !== before.draft;
  // Told to keep their default (Dig in and the like), units lose any order and nothing is recorded: still an order. Said once, heard once.
  if (told && after.draft.feedback !== before.draft.feedback && after.draft.feedback.code === "stay-planned")
    return "order";
  if (added(is, was).length > 0) return secret ? "order" : "cancel";
  // Nothing was touched, and the game said why not. An order given again is a new plan, and silent.
  const untouched = before.draft.plan === after.draft.plan;
  const giving = action.type !== clickMapTerritory.type || stageOf(before.draft) !== undefined;
  if (!untouched || !told || !giving || !orderActions.has(action.type)) return undefined;
  return secret ? "order" : "refused";
}

function reportHasBattles(session: Session): boolean {
  return session.phase === "resolution" && session.result.outcomes.some(isBattle);
}

/**
 * The sounds of one action, from the state before and after it. An action the game ignored changes
 * nothing, so it makes no sound. Computer players plan inside the turn's own action, so their
 * orders never sound. Pure: no clock, no randomness, nothing played.
 */
export function cuesFor(
  scenarioOf: (id: ScenarioId) => Scenario,
  before: HeardState,
  after: HeardState,
  action: UnknownAction
): readonly CueId[] {
  if (clockWarned.match(action))
    return action.payload === warningSeconds && before.timer !== after.timer ? ["time-warning"] : [];
  const was = before.session;
  const is = after.session;
  if (was === is || was.phase !== "planning") return [];
  if (endTurn.match(action) || timeRanOut.match(action))
    return reportHasBattles(is) ? ["end-turn", "battle"] : ["end-turn"];
  if (is.phase !== "planning" || is.factionId !== was.factionId) return [];
  const cue = planningCue(scenarioOf(was.game.scenarioId), was, is, action);
  return cue === undefined ? [] : [cue];
}
