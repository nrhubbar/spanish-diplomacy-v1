import { requireFaction } from "../../engine/lookup";
import { railFullRefusal } from "../../engine/movement/routes";
import type { StandingOrder } from "../../engine/orders";
import type { FactionId, HeldBackCause, Order, Refusal, Scenario, TerritoryId, UnitId } from "../../engine/types";
import { formatList, t } from "../../i18n";
import "../../i18n/en/feedback";
import { refusalsText, refusalText } from "../words/refusals";
import { territoryName, unitName } from "../words/names";

/**
 * What the player is told about a change they made, as data: a code and the ids and numbers it
 * is about. The store keeps these, and `feedbackText` writes the words.
 */
export type Feedback =
  /** The rules refuse it. */
  | { readonly code: "refused"; readonly refusals: readonly Refusal[] }
  /** An army of these moves would be held back at the reveal. */
  | { readonly cause: HeldBackCause; readonly code: "held-back"; readonly from: TerritoryId; readonly to: TerritoryId }
  | { readonly code: "disband-planned"; readonly unitIds: readonly UnitId[] }
  /** Change order took these units' orders back and ticked them; Undo puts them back. */
  | { readonly code: "order-taken-back"; readonly undo?: UndoShape; readonly unitIds: readonly UnitId[] }
  /** An order was given. */
  | {
      /** More aircraft were ticked than count on Air Support there; at most this many fly. */
      readonly capped?: number;
      readonly code: "order-given";
      readonly order: "air-mission" | "move" | "sack" | "withdraw";
      readonly territoryId?: TerritoryId | undefined;
      /** The units' plan entries before the order and those it gave, for an exact Undo. */
      readonly undo?: UndoShape;
      readonly unitIds: readonly UnitId[];
    }
  /** A faction with no player this device can give it. */
  | { readonly code: "player-needed"; readonly factionId: FactionId }
  | { readonly code: "recruit-slots"; readonly slots: number }
  | { readonly code: "replenish-planned"; readonly undo?: UndoShape; readonly units: number }
  /** Dig in: the units keep their standing order, and nothing is recorded. */
  | { readonly code: "stay-planned"; readonly order: StandingOrder; readonly units: number }
  /** Air Support cancelled with the attack it was planned for, after what the change itself had to say. */
  | { readonly before?: Feedback; readonly code: "support-cancelled"; readonly territoryIds: readonly TerritoryId[] }
  | { readonly code: "build-queued" };

/** What Undo needs: the units' plan entries before a change and those it gave (the state layer's `DropUndo`). */
export interface UndoShape {
  readonly before: readonly PlanEntryShape[];
  readonly given: readonly PlanEntryShape[];
}

/** A plan entry's key: a unit's order, or a recruit or build slot (the state layer's `PlanKey`). */
export type PlanKeyShape =
  `unit:${string}` | `recruit:${string}:${number}` | `build:${string}:${number}` | `manifest:${number}`;

/** A plan entry as Undo keeps it: its key and its order (the state layer's `PlanEntry`). */
export interface PlanEntryShape {
  readonly key: PlanKeyShape;
  readonly order: Order;
}

/** One or more refusals of the engine's, as feedback. */
export function refusedFeedback(...refusals: readonly Refusal[]): Feedback {
  return { code: "refused", refusals };
}

/** Why an army can't go, as the reveal would hold it back. */
export function heldBackText(scenario: Scenario, cause: HeldBackCause, to: TerritoryId): string {
  const place = territoryName(scenario, to);
  switch (cause.reason) {
    case "allowance":
      return t("feedback.tooFar", { place });
    case "rail-full":
      return refusalText(scenario, railFullRefusal(cause.rail));
    case "port-landings":
      return t("feedback.portFull", { place });
    case "amphibious-lane":
      return t("feedback.laneUsed", { place });
    case "cannot-fight":
      return t("feedback.notAlone");
    case "fleet-in-the-way":
      return t("feedback.fleetInTheWay", { place });
  }
}

/** The feedback in words. */
export function feedbackText(scenario: Scenario, feedback: Feedback): string {
  switch (feedback.code) {
    case "refused":
      return refusalsText(scenario, feedback.refusals);
    case "held-back":
      return heldBackText(scenario, feedback.cause, feedback.to);
    case "disband-planned":
      return t("feedback.disbandPlanned", { count: feedback.unitIds.length });
    case "order-taken-back":
      return t("feedback.takenBack", {
        count: feedback.unitIds.length,
        unit: unitName(scenario, feedback.unitIds[0] ?? ("" as UnitId))
      });
    case "order-given": {
      const text = orderGivenText(scenario, feedback);
      return feedback.capped === undefined ? text : `${text} ${t("feedback.supportCapped", { max: feedback.capped })}`;
    }
    case "player-needed":
      return t("feedback.playerNeeded", { side: requireFaction(scenario, feedback.factionId).name });
    case "recruit-slots":
      return t("feedback.recruitSlots", { count: feedback.slots });
    case "replenish-planned":
      return t("feedback.replenishPlanned", { count: feedback.units });
    case "stay-planned":
      return feedback.order === "rest"
        ? t("feedback.rest", { count: feedback.units })
        : t("feedback.dugIn", { count: feedback.units });
    case "support-cancelled": {
      const note = t("feedback.supportCancelled", {
        places: formatList(feedback.territoryIds.map((id) => territoryName(scenario, id)))
      });
      return feedback.before === undefined ? note : `${feedbackText(scenario, feedback.before)} ${note}`;
    }
    case "build-queued":
      return t("feedback.buildQueued");
  }
}

function orderGivenText(
  scenario: Scenario,
  { order, territoryId, unitIds }: Extract<Feedback, { readonly code: "order-given" }>
): string {
  const place = territoryId === undefined ? "" : territoryName(scenario, territoryId);
  const [first] = unitIds;
  const unit = first === undefined ? "" : unitName(scenario, first);
  switch (order) {
    case "move":
      return t("feedback.moveGiven", { count: unitIds.length, place });
    case "withdraw":
      return t("feedback.withdrawGiven", { count: unitIds.length, place });
    case "air-mission":
      if (territoryId === undefined) return t("feedback.flyGivenNowhere", { unit });
      return unitIds.length > 1
        ? t("feedback.flyGivenMany", { count: unitIds.length, place })
        : t("feedback.flyGiven", { place, unit });
    case "sack":
      return t("feedback.sackGiven", { unit });
  }
}
