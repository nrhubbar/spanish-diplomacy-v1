import { moveOrdersAlong, operationOn, type TargetOffer } from "../../engine/actions";
import type { MoveOrder, Order, Scenario, TerritoryId, UnitId } from "../../engine/types";
import { feedbackText } from "../../presentation/orders/feedback";
import { oddsOf, type Odds } from "../../presentation/orders/forecast";
import { refusalText } from "../../presentation/words/refusals";
import type { ScenarioRegistry } from "../../scenarios/registry";
import type { Session } from "../session";
import { isAircraft } from "./air";
import type { PlanningSession } from "./draft";
import type { UnknownAction } from "@reduxjs/toolkit";
import {
  chooseProposalTarget,
  giveProposal,
  openSubject as openSubjectAction,
  proposeAction,
  restoreDraft,
  toggleUnitChoice
} from "../gameActions";
import { omit } from "./cursor";
import { type DropUndo, entriesFor } from "./dropUndo";
import { planOrders, unitKey } from "./plan";
import { offerFor, proposalTargets } from "./offers";
import { openSubject, propose, toggleUnit } from "./proposal";
import { placeUnitIds } from "./ticks";

/**
 * Units dragged onto a place. `dropVerdict` says what dropping them there
 * would do, by running the same steps a player takes by hand (open the place they stand in, tick
 * them, Move or attack, the place) on a copy of the session: so the label shown while dragging and
 * the order given on release are the ones the card would give. `dropUnits` then takes those steps
 * for real, through the store's own actions, and gives the order at once.
 */

/** The step a drop takes from one place: its units, the action, and the target the engine offers. */
export interface DropGroup {
  readonly action: "move" | "withdraw";
  readonly from: TerritoryId;
  readonly offer: TargetOffer;
  readonly unitIds: readonly UnitId[];
}

export type DropVerdict =
  /** Nothing to do: no units, or every one already stands there. */
  | { readonly kind: "none" }
  | {
      readonly kind: "order";
      readonly groups: readonly DropGroup[];
      readonly odds?: Odds;
      readonly relation: TargetOffer["relation"];
      readonly target: TerritoryId;
    }
  /** `reason` is the game's; none means the place is out of their reach. */
  | { readonly kind: "refused"; readonly reason?: string; readonly target: TerritoryId };

/** The viewer's own units of a list, ground and air, by the place each stands in (in the order met). */
function byPlace(session: PlanningSession, unitIds: readonly UnitId[]): ReadonlyMap<TerritoryId, readonly UnitId[]> {
  const groups = new Map<TerritoryId, UnitId[]>();
  for (const id of new Set(unitIds)) {
    const unit = session.game.state.units[id];
    if (unit?.factionId !== session.factionId) continue;
    groups.set(unit.territoryId, [...(groups.get(unit.territoryId) ?? []), id]);
  }
  return groups;
}

/** The session with exactly these units of a place ticked, as a player ticks them in its card. */
export function tickedIn(
  scenario: Scenario,
  session: PlanningSession,
  from: TerritoryId,
  unitIds: readonly UnitId[]
): PlanningSession {
  let next = openSubject(session, { kind: "place", territoryId: from });
  for (const id of toFlip(scenario, next, unitIds)) next = toggleUnit(scenario, next, id);
  return next;
}

/** The units whose tick must change for exactly these to be ticked in the open place. */
export function toFlip(_scenario: Scenario, session: PlanningSession, unitIds: readonly UnitId[]): readonly UnitId[] {
  const now = placeUnitIds(session);
  return [...now.filter((id) => !unitIds.includes(id)), ...unitIds.filter((id) => !now.includes(id))];
}

type GroupResult = { readonly group: DropGroup } | { readonly reason: string | undefined };

/** One place's units sent to the target by one action, or why not. */
function tryAction(
  scenario: Scenario,
  ticked: PlanningSession,
  from: TerritoryId,
  action: "move" | "withdraw",
  target: TerritoryId
): GroupResult {
  const proposed = propose(scenario, ticked, action);
  if (proposed.draft.cursor.proposal?.action !== action) {
    const said = proposed.draft.feedback;
    return { reason: said === undefined || said === ticked.draft.feedback ? undefined : feedbackText(scenario, said) };
  }
  const offer = offerFor(proposalTargets(scenario, proposed), { kind: "territory", territoryId: target });
  if (offer === undefined) return { reason: undefined };
  if (!offer.availability.ok) return { reason: refusalText(scenario, offer.availability.refusal) };
  return { group: { action, from, offer, unitIds: proposed.draft.cursor.proposal.unitIds } };
}

/** One place's units sent to the target: by Move (an attack is a Move), else by Withdraw. */
function groupFor(
  scenario: Scenario,
  session: PlanningSession,
  from: TerritoryId,
  unitIds: readonly UnitId[],
  target: TerritoryId
): GroupResult {
  const ticked = tickedIn(scenario, session, from, unitIds);
  const moved = tryAction(scenario, ticked, from, "move", target);
  if ("group" in moved) return moved;
  const fellBack = tryAction(scenario, ticked, from, "withdraw", target);
  if ("group" in fellBack) return fellBack;
  return moved.reason === undefined ? fellBack : moved;
}

/** The orders a drop gives: each group along its best route. */
export function dropOrders(
  session: PlanningSession,
  groups: readonly DropGroup[],
  target: TerritoryId
): readonly Order[] {
  const { factionId } = session;
  return groups.flatMap((group): readonly Order[] => {
    if (group.action === "withdraw")
      return group.unitIds.map((unitId) => ({ factionId, from: group.from, kind: "withdraw", to: target, unitId }));
    const [best] = group.offer.routes;
    return best === undefined
      ? group.unitIds.map((unitId): MoveOrder => ({ factionId, from: group.from, kind: "move", to: target, unitId }))
      : moveOrdersAlong(factionId, group.unitIds, best.route);
  });
}

/**
 * What dropping these units on a place would do: the order (what it is and its odds), or why not. Aircraft go only with the ground units they are ticked
 * with when they can, as a ticked aircraft in a place's Move does.
 */
export function dropVerdict(
  scenario: Scenario,
  session: PlanningSession,
  unitIds: readonly UnitId[],
  target: TerritoryId
): DropVerdict {
  const places = [...byPlace(session, unitIds)].filter(([from]) => from !== target);
  if (places.length === 0) return { kind: "none" };
  const groups: DropGroup[] = [];
  for (const [from, ids] of places) {
    // A place's aircraft are left out when ground units go with them: they rebase on their own.
    const ground = ids.filter((id) => !isAircraft(scenario, session.game.state, id));
    const result = groupFor(scenario, session, from, ground.length > 0 ? ground : ids, target);
    if (!("group" in result))
      return { kind: "refused", ...(result.reason === undefined ? {} : { reason: result.reason }), target };
    groups.push(result.group);
  }
  const [first] = groups as [DropGroup, ...DropGroup[]];
  const fights = groups.some((group) => group.offer.relation === "attack" || group.offer.relation === "join-battle");
  const odds = fights
    ? oddsOf(
        operationOn(
          scenario,
          session.game.state,
          session.factionId,
          target,
          planOrders(session.draft.plan),
          dropOrders(session, groups, target)
        )?.estimate
      )
    : undefined;
  return { groups, kind: "order", ...(odds === undefined ? {} : { odds }), relation: first.offer.relation, target };
}

/**
 * What a drop did: the order given (with what Undo needs), or why not. A drop is given whole or
 * not at all: when a place's units could not be ordered, the draft is put back as it was and
 * `places` says how many of the places had been ordered before it stopped.
 */
export type DropResult =
  | { readonly kind: "none" }
  | { readonly count: number; readonly kind: "given"; readonly undo: DropUndo }
  | {
      readonly kind: "refused";
      readonly reason?: string;
      readonly rolledBack?: { readonly ordered: number; readonly places: number };
    };

/** What the thunk is handed by the store: its registry (`createAppStore`'s extra argument). */
interface DropExtra {
  readonly registry: Pick<ScenarioRegistry, "require">;
}

/**
 * Drops the units on the place. Each place's units are ticked in its card, Move
 * or attack (or Withdraw) chosen and the place picked, through the store's own actions, as by
 * hand; the order is given at once (unless picking the place already gave it). Says what was
 * given, with the plan keys Undo takes back, or why not.
 */
export function dropUnits(unitIds: readonly UnitId[], target: TerritoryId) {
  return (
    dispatch: (action: UnknownAction) => unknown,
    getState: () => { readonly game: { readonly session: Session } },
    { registry }: DropExtra
  ): DropResult => {
    const planning = (): PlanningSession | undefined => {
      const { session } = getState().game;
      return session.phase === "planning" ? session : undefined;
    };
    const before = planning();
    if (before === undefined) return { kind: "none" };
    const scenario = registry.require(before.game.scenarioId).scenario;
    const verdict = dropVerdict(scenario, before, unitIds, target);
    if (verdict.kind === "none") return verdict;
    if (verdict.kind === "refused") return verdict;
    const keys = verdict.groups.flatMap((group) => group.unitIds.map(unitKey));
    const orderedThere = (session: PlanningSession, group: DropGroup): boolean =>
      group.unitIds.every((id) => {
        const order = session.draft.plan.entries.find((entry) => entry.key === unitKey(id))?.order;
        return (order?.kind === "move" || order?.kind === "withdraw") && order.to === target;
      });
    let ordered = 0;
    for (const group of verdict.groups) {
      dispatch(openSubjectAction({ kind: "place", territoryId: group.from }));
      for (const id of toFlip(scenario, planning() ?? before, group.unitIds)) dispatch(toggleUnitChoice(id));
      dispatch(proposeAction(group.action));
      dispatch(chooseProposalTarget({ kind: "territory", territoryId: target }));
      if (planning()?.draft.cursor.proposal?.target !== undefined) dispatch(giveProposal());
      const now = planning() ?? before;
      if (!orderedThere(now, group)) {
        // Given whole or not at all: no proposal left open, ticks and orders as they were.
        dispatch(restoreDraft(before.draft));
        const said = now.draft.feedback;
        return {
          kind: "refused",
          ...(said === undefined || said === before.draft.feedback ? {} : { reason: feedbackText(scenario, said) }),
          rolledBack: { ordered, places: verdict.groups.length }
        };
      }
      ordered += 1;
    }
    const given = planning() ?? before;
    // One status line for a drop: the drag layer's, with its Undo for every place; the card's own line (and Undo) is left out.
    dispatch(restoreDraft(omit(given.draft, "feedback")));
    const after = planning() ?? before;
    return {
      count: keys.length,
      kind: "given",
      undo: { before: entriesFor(before.draft.plan, keys), given: entriesFor(after.draft.plan, keys) }
    };
  };
}
