import { requireSubTerritory } from "../lookup";
import { onGroundBoard } from "../units/lookup";
import { incomeFor } from "../economy/income";
import type { Phase, TurnDraft } from "../phases/draft";
import { omit } from "../objects";
import { adjustTreasury } from "../resources";
import type {
  ActForMeClause,
  DiplomacyTurnOutcome,
  FactionId,
  GameState,
  ResourceId,
  Scenario,
  Treaty
} from "../types";
import { boardOf, withBoard } from "./board";
import { diplomacyOf, turnsLeft, withDiplomacy } from "./state";
import { commercialPort, type TradeLink, tradeLinkOf } from "./tradeLink";

/**
 * Step 11, after income is paid: the treaties in force pay. A subsidy pays its amount (a payment
 * the payer cannot make is reported and not made), a trade agreement gives each side a share of
 * the other's income while they are linked, a paid-on-delivery request releases its held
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

/**
 * What one side of a trade agreement earns this turn, or nothing while the sides are not linked:
 * `percent` of the partner's paid income (O1), each side on the other's, so the poorer side gains
 * more. A side linked by sea through its own commercial port earns the commercial percent
 * (`commercialPort`); a border link keeps the scenario's.
 */
function tradeTerms(
  scenario: Scenario,
  board: GameState,
  earner: FactionId,
  partner: FactionId
):
  | {
      readonly basis: number;
      readonly gain: number;
      readonly link?: TradeLink;
      readonly percent: number;
    }
  | undefined {
  const rules = scenario.diplomacy;
  const link = tradeLinkOf(scenario, board, earner, partner);
  if (rules === undefined || link === null) return undefined;
  const { resourceId } = rules.trade;
  const commercial = commercialPort(scenario, board, earner, partner);
  const percent = commercial === undefined ? rules.trade.percent : commercial.percent;
  const income = Math.round((incomeFor(scenario, board, partner).paid[resourceId] ?? 0) * 1000);
  return {
    basis: income / 1000,
    gain: Math.floor((income * percent) / 100_000),
    ...(link === undefined ? {} : { link }),
    percent
  };
}

/** The whole percent a side earns of a trade partner's income: the commercial percent through its commercial port, else the scenario's. */
export function tradePercent(scenario: Scenario, board: GameState, earner: FactionId, partner: FactionId): number {
  const rules = scenario.diplomacy?.trade;
  if (rules === undefined) return 0;
  return commercialPort(scenario, board, earner, partner)?.percent ?? rules.percent;
}

/** One trade partner's share, as the next income step will pay it. */
export interface TradePartner {
  /** The income the percent is taken of: the partner's paid income. */
  readonly basis: number;
  /** Whose income that is: the partner. */
  readonly basisOf: FactionId;
  /** Turns left, this one included (as the treaty screen counts them); absent when the treaty has no end. */
  readonly expiresInTurns?: number;
  readonly gain: number;
  readonly link?: TradeLink;
  readonly partner: FactionId;
  readonly percent: number;
  readonly treatyId: string;
}

/** Each trade agreement the faction is paid by at the next income step, read by the same terms the payment uses. */
export function tradeBreakdown(scenario: Scenario, state: GameState, factionId: FactionId): readonly TradePartner[] {
  if (scenario.diplomacy === undefined) return [];
  const turn = state.turnNumber;
  return diplomacyOf(state).treaties.flatMap((treaty): TradePartner[] => {
    if (!(turn >= treaty.signedTurn && turn < treaty.endTurn)) return [];
    return treaty.clauses.flatMap((clause): TradePartner[] => {
      if (clause.type !== "trade-agreement" || (clause.a !== factionId && clause.b !== factionId)) return [];
      const partner = clause.a === factionId ? clause.b : clause.a;
      const terms = tradeTerms(scenario, state, factionId, partner);
      if (terms === undefined) return [];
      return [
        {
          basis: terms.basis,
          basisOf: partner,
          ...(Number.isFinite(treaty.endTurn) ? { expiresInTurns: turnsLeft(treaty, state) } : {}),
          gain: terms.gain,
          ...(terms.link === undefined ? {} : { link: terms.link }),
          partner,
          percent: terms.percent,
          treatyId: treaty.id
        }
      ];
    });
  });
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
      } else if (clause.type === "trade-agreement" && paying) {
        const { resourceId } = rules.trade;
        // Each side's gain is read from the board as it stood before either was paid.
        const paidFrom = board;
        const gains = [clause.a, clause.b].map(
          (side) =>
            [side, tradeTerms(scenario, paidFrom, side, side === clause.a ? clause.b : clause.a)?.gain ?? 0] as const
        );
        for (const [side, gain] of gains) {
          if (gain > 0) {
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
