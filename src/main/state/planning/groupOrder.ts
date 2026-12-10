import type { UnknownAction } from "@reduxjs/toolkit";
import { moveOrdersAlong, type TargetRef } from "../../engine/actions";
import type { Order, Scenario, UnitId, UnitOrder } from "../../engine/types";
import type { ScenarioRegistry } from "../../scenarios/registry";
import {
  chooseProposalTarget,
  proposeAction,
  restoreDraft,
  takeBackUnitOrders,
  toggleUnitChoice
} from "../gameActions";
import type { Session } from "../session";
import type { PlanningSession } from "./draft";
import { unitKey } from "./plan";
import { offerFor, proposalTargets } from "./offers";
import { placeUnitIds } from "./ticks";
import { entriesFor } from "./dropUndo";
import { toFlip } from "./dragOrder";
export { takeBackOrders } from "./takeBack";

/**
 * A place's units grouped by their orders. Change order (the
 * swap button) takes a unit's order back and ticks it in No order yet, ready for another, with
 * Undo; a unit dragged onto another group is given that group's order, by the same steps a player
 * takes by hand.
 */

/** The action that gives an order like this one, and the target it is given at, if it has one. */
export function stepsFor(order: UnitOrder): { readonly action: string; readonly target?: TargetRef } {
  switch (order.kind) {
    case "move":
    case "withdraw":
      return { action: order.kind, target: { kind: "territory", territoryId: order.to } };
    case "air-mission": {
      const { mission } = order;
      return {
        action: mission.kind,
        target:
          mission.kind === "raid"
            ? { kind: "district", subTerritoryId: mission.subTerritoryId }
            : { kind: "territory", territoryId: mission.territoryId }
      };
    }
    default:
      return { action: order.kind };
  }
}

/** Whether a unit's order is the same as a group's: the same kind, place, route or mission. */
export function sameOrder(order: Order | undefined, sample: UnitOrder): boolean {
  if (order?.kind !== sample.kind) return false;
  switch (sample.kind) {
    case "move":
      return (
        order.kind === "move" &&
        order.to === sample.to &&
        JSON.stringify(order.legs ?? []) === JSON.stringify(sample.legs ?? [])
      );
    case "withdraw":
      return order.kind === "withdraw" && order.to === sample.to;
    case "air-mission":
      return order.kind === "air-mission" && JSON.stringify(order.mission) === JSON.stringify(sample.mission);
    default:
      return true;
  }
}

/** The route of the open Move whose orders follow the group's own route, if it is offered. */
function routeOf(
  session: PlanningSession,
  scenario: Scenario,
  sample: UnitOrder,
  target: TargetRef
): number | undefined {
  if (sample.kind !== "move") return undefined;
  const routes = offerFor(proposalTargets(scenario, session), target)?.routes ?? [];
  const at = routes.findIndex((choice) =>
    sameOrder(moveOrdersAlong(session.factionId, [sample.unitId], choice.route)[0], sample)
  );
  return at < 0 ? undefined : at;
}

interface Extra {
  readonly registry: Pick<ScenarioRegistry, "require">;
}

/**
 * Units dropped on an order group of their place's card. On No order yet, their orders are taken
 * back (Change order). On a group with an order, exactly they are ticked and given the same order,
 * by the steps a player takes by hand: Move or attack and the place by the group's own route,
 * Withdraw, the mission and its target, Replenish. The card says what was given, with an Undo that
 * puts back the orders they had. Disband and Sack open their forecast, and nothing changes until it
 * is confirmed. A drop refused, or not given whole, leaves the draft as it was and says why. The
 * player's other ticks stay ticked either way.
 */
export function giveGroupOrder(unitIds: readonly UnitId[], sample: UnitOrder | undefined) {
  return (
    dispatch: (action: UnknownAction) => unknown,
    getState: () => { readonly game: { readonly session: Session } },
    { registry }: Extra
  ): void => {
    const planning = (): PlanningSession | undefined => {
      const { session } = getState().game;
      return session.phase === "planning" ? session : undefined;
    };
    const before = planning();
    if (before === undefined) return;
    if (sample === undefined) {
      dispatch(takeBackUnitOrders(unitIds));
      return;
    }
    const scenario = registry.require(before.game.scenarioId).scenario;
    const others = placeUnitIds(before).filter((id) => !unitIds.includes(id));
    const now = (): PlanningSession => planning() ?? before;
    for (const id of toFlip(scenario, now(), unitIds)) dispatch(toggleUnitChoice(id));
    const { action, target } = stepsFor(sample);
    dispatch(proposeAction(action as Parameters<typeof proposeAction>[0]));
    const proposed = now();
    if (proposed.draft.cursor.proposal !== undefined && (sample.kind === "disband" || sample.kind === "sack")) {
      // The forecast asks first; backing out of it finds the other ticks as they were.
      dispatch(restoreDraft({ ...proposed.draft, cursor: { ...proposed.draft.cursor, chosenUnitIds: others } }));
      return;
    }
    if (proposed.draft.cursor.proposal !== undefined && target !== undefined) {
      const index = routeOf(proposed, scenario, sample, target);
      dispatch(index === undefined ? chooseProposalTarget(target) : chooseProposalTarget(target, index));
    }
    const after = now();
    const said = after.draft.feedback;
    const keys = unitIds.map(unitKey);
    if (
      !unitIds.every((id) =>
        sameOrder(after.draft.plan.entries.find((entry) => entry.key === unitKey(id))?.order, sample)
      )
    ) {
      // Not given whole: nothing changes, and the game's reason stays.
      dispatch(
        restoreDraft({
          ...before.draft,
          ...(said === undefined || said === before.draft.feedback ? {} : { feedback: said })
        })
      );
      return;
    }
    const undo = {
      before: before.draft.plan.entries.filter(
        (entry) => keys.includes(entry.key) || !after.draft.plan.entries.some((each) => each.key === entry.key)
      ),
      given: entriesFor(after.draft.plan, keys)
    };
    const feedback = said?.code === "order-given" || said?.code === "replenish-planned" ? { ...said, undo } : said;
    dispatch(
      restoreDraft({
        cursor: { ...after.draft.cursor, chosenUnitIds: others },
        plan: after.draft.plan,
        ...(feedback === undefined ? {} : { feedback })
      })
    );
  };
}
