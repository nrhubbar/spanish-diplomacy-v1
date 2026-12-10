import { requireSubTerritory } from "../lookup";
import { onGroundBoard } from "../units/lookup";
import { incomeFor } from "../economy/income";
import type { Phase, TurnDraft } from "../phases/draft";
import { omit } from "../objects";
import { adjustTreasury } from "../resources";
import type { ActForMeClause, DiplomacyTurnOutcome, FactionId, GameState, ResourceId, Treaty } from "../types";
import { boardOf, withBoard } from "./board";
import { diplomacyOf, withDiplomacy } from "./state";
import { tradeLinked } from "./tradeLink";

/**
 * Step 11, after income is paid: the treaties in force pay. A subsidy pays its amount (a payment
 * the payer cannot make is reported and not made), a trade agreement gives each side a share of
 * the smaller partner's income while they are linked, a paid-on-delivery request releases its held
 * payment to the actor if the action was seen this turn and otherwise gives it back. A treaty past
 * its end turn is then removed. A treaty pays on the turn it was signed and every turn after, up to
 * the turn before its end.
 */

const holds = (board: GameState, factionId: FactionId, resourceId: ResourceId, amount: number): boolean =>
  (board.treasuries[factionId]?.[resourceId] ?? 0) >= amount;

/** The territory a raid flown by the actor hit this turn, read from the air step's outcomes. */
function raided(draft: TurnDraft, clause: ActForMeClause): boolean {
  return draft.events.some(
    (event) =>
      event.kind === "raid" &&
      event.order.factionId === clause.actor &&
      requireSubTerritory(draft.input.scenario, event.subTerritoryId).territoryId === clause.action.territoryId
  );
}

/** Whether the requested action was seen this turn, from the orders and what resolved. */
export function actionSeen(draft: TurnDraft, clause: ActForMeClause): boolean {
  const { actor, action } = clause;
  switch (action.kind) {
    case "attack":
      return draft.orders.advances.some((order) => order.factionId === actor && order.to === action.territoryId);
    case "raid":
      return raided(draft, clause);
    case "stay-out": {
      const entered = draft.orders.valid.some((order) => order.factionId === actor && order.to === action.territoryId);
      const there = Object.values(draft.armies).some(
        (unit) =>
          unit.factionId === actor &&
          unit.territoryId === action.territoryId &&
          onGroundBoard(draft.input.scenario, draft.areaState.raised, unit.id)
      );
      return !entered && !there;
    }
  }
}

export const treatyIncome: Phase = (draft) => {
  const { scenario } = draft.input;
  const rules = scenario.diplomacy;
  const treaties = rules === undefined ? [] : diplomacyOf(draft.areaState).treaties;
  if (rules === undefined || treaties.length === 0) return draft;
  let board = boardOf(draft);
  const turn = board.turnNumber;
  const outcomes: DiplomacyTurnOutcome[] = [];
  const kept: Treaty[] = [];
  for (const treaty of treaties) {
    let held = treaty.held ?? [];
    treaty.clauses.forEach((clause, index) => {
      const paying = turn >= treaty.signedTurn && turn < treaty.endTurn;
      if (clause.type === "subsidy" && paying) {
        if (holds(board, clause.from, clause.resourceId, clause.amount)) {
          board = {
            ...board,
            treasuries: adjustTreasury(
              adjustTreasury(board.treasuries, clause.from, { [clause.resourceId]: -clause.amount }),
              clause.to,
              { [clause.resourceId]: clause.amount }
            )
          };
          outcomes.push({
            amount: clause.amount,
            cause: "subsidy",
            from: clause.from,
            kind: "treaty-payment",
            resourceId: clause.resourceId,
            to: clause.to,
            treatyId: treaty.id
          });
        } else {
          outcomes.push({
            amount: clause.amount,
            from: clause.from,
            kind: "treaty-payment-missed",
            resourceId: clause.resourceId,
            to: clause.to,
            treatyId: treaty.id
          });
        }
      } else if (clause.type === "trade-agreement" && paying && tradeLinked(scenario, board, clause.a, clause.b)) {
        const { percent, resourceId } = rules.trade;
        const smaller = Math.min(
          ...[clause.a, clause.b].map((id) => Math.round((incomeFor(scenario, board, id).paid[resourceId] ?? 0) * 1000))
        );
        const gain = Math.floor((smaller * percent) / 100_000);
        if (gain > 0) {
          for (const side of [clause.a, clause.b]) {
            board = { ...board, treasuries: adjustTreasury(board.treasuries, side, { [resourceId]: gain }) };
            outcomes.push({
              amount: gain,
              cause: "trade-agreement",
              kind: "treaty-payment",
              resourceId,
              to: side,
              treatyId: treaty.id
            });
          }
        }
      } else if (clause.type === "act-for-me" && held.includes(index) && clause.turn <= turn) {
        const delivered = actionSeen(draft, clause);
        const receiver = delivered ? clause.actor : clause.payer;
        board = {
          ...board,
          treasuries: adjustTreasury(board.treasuries, receiver, { [clause.resourceId]: clause.amount })
        };
        held = held.filter((place) => place !== index);
        outcomes.push({
          actor: clause.actor,
          clause: index,
          delivered,
          kind: "treaty-action",
          payer: clause.payer,
          treatyId: treaty.id
        });
        if (delivered)
          outcomes.push({
            amount: clause.amount,
            cause: "act-for-me",
            from: clause.payer,
            kind: "treaty-payment",
            resourceId: clause.resourceId,
            to: clause.actor,
            treatyId: treaty.id
          });
      }
    });
    if (treaty.endTurn <= turn) {
      outcomes.push({ kind: "treaty-ended", parties: treaty.parties, treatyId: treaty.id });
      continue;
    }
    kept.push({
      ...omit(treaty, "held"),
      ...(held.length === 0 ? {} : { held })
    });
  }
  const dip = diplomacyOf(board);
  const next = withBoard(draft, withDiplomacy(board, { ...dip, treaties: kept }));
  return { ...next, events: [...next.events, ...outcomes] };
};
