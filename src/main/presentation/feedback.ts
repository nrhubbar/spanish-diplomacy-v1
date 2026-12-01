import { requireFaction } from "../engine/lookup";
import { railFullRefusal } from "../engine/movement/routes";
import type { StandingOrder } from "../engine/orders";
import type { FactionId, HeldBackCause, Refusal, Scenario, TerritoryId, UnitId } from "../engine/types";
import { formatList, t } from "../i18n";
import "../i18n/en/feedback";
import { refusalsText, refusalText } from "./refusals";
import { territoryName, unitName } from "./text";

/**
 * What the player is told about a change they made, as data: a code and the ids and numbers it
 * is about. The store keeps these, and `feedbackText` writes the words.
 */
export type Feedback =
  /** The rules refuse it. */
  | { readonly code: "refused"; readonly refusals: readonly Refusal[] }
  /** N3: an army of these moves would be held back at the reveal. */
  | { readonly cause: HeldBackCause; readonly code: "held-back"; readonly from: TerritoryId; readonly to: TerritoryId }
  | { readonly code: "disband-planned"; readonly unitIds: readonly UnitId[] }
  /** Contract 2.1: an order was given. */
  | { readonly code: "order-given"; readonly order: "air-mission" | "move" | "sack" | "withdraw"; readonly territoryId?: TerritoryId | undefined; readonly unitIds: readonly UnitId[] }
  /** B12: a faction with no player this device can give it. */
  | { readonly code: "player-needed"; readonly factionId: FactionId }
  | { readonly code: "recruit-slots"; readonly slots: number }
  | { readonly code: "replenish-planned"; readonly units: number }
  /** Dig in (U-16): the units keep their standing order, and nothing is recorded. */
  | { readonly code: "stay-planned"; readonly order: StandingOrder; readonly units: number }
  /** N3: Ground Support cancelled with the attack it was planned for, after what the change itself had to say. */
  | { readonly before?: Feedback; readonly code: "support-cancelled"; readonly territoryIds: readonly TerritoryId[] }
  | { readonly code: "build-queued" };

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
    case "order-given":
      return orderGivenText(scenario, feedback);
    case "player-needed":
      return t("feedback.playerNeeded", { side: requireFaction(scenario, feedback.factionId).name });
    case "recruit-slots":
      return t("feedback.recruitSlots", { count: feedback.slots });
    case "replenish-planned":
      return t("feedback.replenishPlanned", { count: feedback.units });
    case "stay-planned":
      return feedback.order === "rest" ? t("feedback.rest", { count: feedback.units }) : t("feedback.dugIn", { count: feedback.units });
    case "support-cancelled": {
      const note = t("feedback.supportCancelled", { places: formatList(feedback.territoryIds.map((id) => territoryName(scenario, id))) });
      return feedback.before === undefined ? note : `${feedbackText(scenario, feedback.before)} ${note}`;
    }
    case "build-queued":
      return t("feedback.buildQueued");
  }
}

function orderGivenText(scenario: Scenario, { order, territoryId, unitIds }: Extract<Feedback, { readonly code: "order-given" }>): string {
  const place = territoryId === undefined ? "" : territoryName(scenario, territoryId);
  const [first] = unitIds;
  const unit = first === undefined ? "" : unitName(scenario, first);
  switch (order) {
    case "move":
      return t("feedback.moveGiven", { count: unitIds.length, place });
    case "withdraw":
      return t("feedback.withdrawGiven", { count: unitIds.length, place });
    case "air-mission":
      return territoryId === undefined ? t("feedback.flyGivenNowhere", { unit }) : t("feedback.flyGiven", { place, unit });
    case "sack":
      return t("feedback.sackGiven", { unit });
  }
}
