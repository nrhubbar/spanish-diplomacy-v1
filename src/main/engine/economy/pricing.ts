/**
 * Price table helper (`project/specs/price-table.md`). A tool for content authors and for a consistency
 * test: the engine never calls it during a game. Pure and deterministic: no clocks, no randomness.
 *
 * A first price is what the item's effect is worth per turn, times the payback turns, rounded to whole
 * Funds-equivalent. Every number lives in `PriceConstants`, passed in as data; `DEFAULT_PRICE_CONSTANTS`
 * mirrors the spec, and a scenario's optional `pricing` block overrides it through `priceConstantsOf`.
 */
import type { Scenario } from "../types";

/** The constants the table is built from. Numbers marked PROPOSED in the spec are here so scenario data can override them. */
export interface PriceConstants {
  /** Average game length the payback rule is set against (proposal: a 30-turn game). */
  readonly gameTurns: number;
  /** Share of the game an item should pay for itself in (proposal tenet: about 15%). */
  readonly paybackShare: number;
  /** Funds-equivalent of one Manpower (the static tables count Manpower as 1). */
  readonly manpowerFunds: number;
  /** PROPOSED: Funds a turn that one roll point is worth to the side it helps. */
  readonly rollPointValuePerTurn: number;
  /** PROPOSED: share of its worth that a one-off grant is priced at (1: a grant costs what it is worth). */
  readonly grantRatio: number;
  /** Proposal: a hand-over of ground is priced at this many turns of the income it changes. */
  readonly groundTurns: number;
  /** Proposal: a trade agreement gives each partner this share of the smaller partner's Funds income, rounded down. */
  readonly tradeRate: number;
  /** PROPOSED: a promise is worth this share of the threat it covers each turn at full trust. */
  readonly promiseBaseWeight: number;
  /** PROPOSED: a promised joint attack is worth this share of the ground it names. */
  readonly jointAttackShare: number;
  /** PROPOSED: Funds a turn that a standing view of a rival's books is worth. */
  readonly openBooksValuePerTurn: number;
  /** PROPOSED: the least price a positive value rounds to. */
  readonly minimumPrice: number;
}

export const DEFAULT_PRICE_CONSTANTS: PriceConstants = Object.freeze({
  gameTurns: 30,
  paybackShare: 0.15,
  manpowerFunds: 1,
  rollPointValuePerTurn: 0.45,
  grantRatio: 1,
  groundTurns: 5,
  tradeRate: 0.15,
  promiseBaseWeight: 0.1,
  jointAttackShare: 0.5,
  openBooksValuePerTurn: 1,
  minimumPrice: 1
});

/** The scenario's price constants: the defaults, the game length from `victory.endTurn`, then its `pricing` block. */
export function priceConstantsOf(scenario: Scenario): PriceConstants {
  return {
    ...DEFAULT_PRICE_CONSTANTS,
    gameTurns: scenario.victory.endTurn ?? DEFAULT_PRICE_CONSTANTS.gameTurns,
    ...scenario.pricing
  };
}

export interface PriceContext {
  readonly constants: PriceConstants;
}

/** Standing modifiers and the seven effect types the proposal adds (Manifesting, "What an item can do"). */
export type PricedEffect =
  | { readonly type: "roll-modifier"; readonly points: number; readonly scope: number }
  | { readonly type: "defence-roll"; readonly points: number; readonly scope: number }
  | { readonly type: "command-bonus"; readonly points: number; readonly scope: number }
  | { readonly type: "rally"; readonly manpowerPerTurn: number }
  | { readonly type: "replenish-discount"; readonly discount: number; readonly replenishSpendFunds: number }
  | { readonly type: "recruit-slots"; readonly slots: number; readonly spendPerSlotFunds: number }
  | { readonly type: "grant-units"; readonly units: readonly { readonly count: number; readonly costFunds: number }[] }
  | { readonly type: "grant-stock"; readonly funds: number; readonly manpower: number }
  | { readonly type: "grant-building"; readonly sites: number; readonly buildingCostFunds: number }
  | {
      readonly type: "unlocks-recruit";
      readonly spendFundsPerTurn: number;
      readonly attackPerFundNew: number;
      readonly attackPerFundBest: number;
    }
  | { readonly type: "cost-modifier"; readonly savingPerUnitFunds: number; readonly boughtPerTurn: number }
  | {
      readonly type: "battle-grade-modifier";
      readonly pointsSaved: number;
      readonly armyFundsPerTurn: number;
      readonly checkedShare: number;
    }
  | { readonly type: "manifest-slots"; readonly slots: number; readonly slotValuePerTurn: number };

/** The eleven clause types (Diplomacy, "Clauses"). */
export type PricedClause =
  | { readonly type: "funds-or-manpower"; readonly funds: number; readonly manpower: number }
  | { readonly type: "hand-over-ground"; readonly incomeFundsPerTurn: number }
  | { readonly type: "give-manifest-item"; readonly itemPrice: number; readonly onPlan: boolean }
  | { readonly type: "passage"; readonly threatFundsPerTurn: number; readonly turns: number }
  | { readonly type: "trade-agreement"; readonly partnerIncomeFunds: number }
  | { readonly type: "subsidy"; readonly fundsPerTurn: number }
  | {
      readonly type: "non-aggression";
      readonly threatFundsPerTurn: number;
      readonly turns: number;
      readonly trust: number;
    }
  | { readonly type: "joint-attack"; readonly targetIncomeFunds: number }
  | { readonly type: "act-for-me"; readonly actionCostFunds: number }
  | { readonly type: "leave-pact"; readonly pactValueFundsPerTurn: number }
  | { readonly type: "open-books" };

export type PricedItem = PricedEffect | PricedClause;

export const PRICED_EFFECT_TYPES: readonly PricedEffect["type"][] = [
  "roll-modifier",
  "defence-roll",
  "command-bonus",
  "rally",
  "replenish-discount",
  "recruit-slots",
  "grant-units",
  "grant-stock",
  "grant-building",
  "unlocks-recruit",
  "cost-modifier",
  "battle-grade-modifier",
  "manifest-slots"
];

export const PRICED_CLAUSE_TYPES: readonly PricedClause["type"][] = [
  "funds-or-manpower",
  "hand-over-ground",
  "give-manifest-item",
  "passage",
  "trade-agreement",
  "subsidy",
  "non-aggression",
  "joint-attack",
  "act-for-me",
  "leave-pact",
  "open-books"
];

/** Refused: a type the table does not know. Thrown, never priced at zero. */
export class UnknownPricedTypeError extends Error {
  constructor(readonly typeName: string) {
    super(`unknown-priced-type:${typeName}`);
    this.name = "UnknownPricedTypeError";
  }
}

/** Refused: an input outside its range (not a finite number, or out of bounds). */
export class PriceInputError extends Error {
  constructor(
    readonly field: string,
    readonly value: unknown
  ) {
    super(`out-of-range:${field}`);
    this.name = "PriceInputError";
  }
}

/** Absorbs binary floating-point error before a tie is rounded or a floor is taken. Not a tuning number. */
const FLOAT_EPSILON = 1e-9;

/**
 * Rounding, stated once: a value of zero or less is priced at 0. A positive value rounds half up to a whole
 * Funds-equivalent (4.5 becomes 5, 2.5 becomes 3), and never below `minimumPrice`.
 */
export function roundPrice(value: number, constants: PriceConstants = DEFAULT_PRICE_CONSTANTS): number {
  if (value <= 0) return 0;
  return Math.max(constants.minimumPrice, Math.floor(value + 0.5 + FLOAT_EPSILON));
}

function requireNumber(field: string, value: number, low: number, high: number): number {
  if (!Number.isFinite(value) || value < low || value > high) throw new PriceInputError(field, value);
  return value;
}

const nonNegative = (field: string, value: number): number => requireNumber(field, value, 0, Number.POSITIVE_INFINITY);
const share = (field: string, value: number): number => requireNumber(field, value, 0, 1);
/** Scope of a roll modifier: it must touch some battles, so zero is refused. */
const scopeOf = (field: string, value: number): number => requireNumber(field, value, Number.MIN_VALUE, 1);

/** Payback turns: the share of the game an item should pay for itself in, from the constants. */
export function paybackTurns(constants: PriceConstants): number {
  return constants.gameTurns * constants.paybackShare;
}

/**
 * The first price of an item, in Funds-equivalent, from the payback rule (see the spec). Flow effects are priced
 * at (value per turn) x (payback turns); one-off grants at their worth x `grantRatio`; clauses by their own term.
 * Throws on an unknown type or an out-of-range input.
 */
export function suggestedPrice(item: PricedItem, context: PriceContext): number {
  const c = context.constants;
  const payback = paybackTurns(c);
  const flow = (valuePerTurn: number): number => roundPrice(valuePerTurn * payback, c);
  switch (item.type) {
    case "roll-modifier":
    case "defence-roll":
    case "command-bonus":
      return flow(nonNegative("points", item.points) * c.rollPointValuePerTurn * scopeOf("scope", item.scope));
    case "rally":
      return flow(nonNegative("manpowerPerTurn", item.manpowerPerTurn) * c.manpowerFunds);
    case "replenish-discount":
      return flow(share("discount", item.discount) * nonNegative("replenishSpendFunds", item.replenishSpendFunds));
    case "recruit-slots":
      return flow(nonNegative("slots", item.slots) * nonNegative("spendPerSlotFunds", item.spendPerSlotFunds));
    case "grant-units": {
      const worth = item.units.reduce(
        (sum, unit) => sum + nonNegative("count", unit.count) * nonNegative("costFunds", unit.costFunds),
        0
      );
      return roundPrice(worth * c.grantRatio, c);
    }
    case "grant-stock":
      return roundPrice(
        (nonNegative("fundsGranted", item.funds) + nonNegative("manpowerGranted", item.manpower) * c.manpowerFunds) *
          c.grantRatio,
        c
      );
    case "grant-building":
      return roundPrice(
        nonNegative("sites", item.sites) * nonNegative("buildingCostFunds", item.buildingCostFunds) * c.grantRatio,
        c
      );
    case "unlocks-recruit": {
      const spend = nonNegative("spendFundsPerTurn", item.spendFundsPerTurn);
      const newRatio = nonNegative("attackPerFundNew", item.attackPerFundNew);
      const bestRatio = requireNumber(
        "attackPerFundBest",
        item.attackPerFundBest,
        Number.MIN_VALUE,
        Number.POSITIVE_INFINITY
      );
      // A unit no better than the best one already recruitable adds nothing.
      return flow(Math.max(0, spend * (newRatio / bestRatio - 1)));
    }
    case "cost-modifier":
      return flow(
        nonNegative("savingPerUnitFunds", item.savingPerUnitFunds) * nonNegative("boughtPerTurn", item.boughtPerTurn)
      );
    case "battle-grade-modifier":
      return flow(
        (requireNumber("pointsSaved", item.pointsSaved, 0, 100) / 100) *
          nonNegative("armyFundsPerTurn", item.armyFundsPerTurn) *
          share("checkedShare", item.checkedShare)
      );
    case "manifest-slots":
      return flow(nonNegative("slots", item.slots) * nonNegative("slotValuePerTurn", item.slotValuePerTurn));
    case "funds-or-manpower":
      return roundPrice(
        nonNegative("fundsGranted", item.funds) + nonNegative("manpowerGranted", item.manpower) * c.manpowerFunds,
        c
      );
    case "hand-over-ground":
      return roundPrice(nonNegative("incomeFundsPerTurn", item.incomeFundsPerTurn) * c.groundTurns, c);
    case "give-manifest-item": {
      const price = nonNegative("itemPrice", item.itemPrice);
      return roundPrice(item.onPlan ? price : price / 2, c);
    }
    case "passage":
      return roundPrice(
        nonNegative("threatFundsPerTurn", item.threatFundsPerTurn) * nonNegative("turns", item.turns),
        c
      );
    case "trade-agreement": {
      // The gain is rounded down before it is paid out over the payback turns.
      const gain = Math.floor(c.tradeRate * nonNegative("partnerIncomeFunds", item.partnerIncomeFunds) + FLOAT_EPSILON);
      return flow(gain);
    }
    case "subsidy":
      return flow(nonNegative("fundsPerTurn", item.fundsPerTurn));
    case "non-aggression":
      return roundPrice(
        (c.promiseBaseWeight *
          nonNegative("threatFundsPerTurn", item.threatFundsPerTurn) *
          nonNegative("turns", item.turns) *
          requireNumber("trust", item.trust, 0, 100)) /
          100,
        c
      );
    case "joint-attack":
      return roundPrice(
        nonNegative("targetIncomeFunds", item.targetIncomeFunds) * c.groundTurns * c.jointAttackShare,
        c
      );
    case "act-for-me":
      return roundPrice(nonNegative("actionCostFunds", item.actionCostFunds), c);
    case "leave-pact":
      return flow(nonNegative("pactValueFundsPerTurn", item.pactValueFundsPerTurn));
    case "open-books":
      return flow(c.openBooksValuePerTurn);
    default: {
      const unknown: { readonly type?: unknown } = item;
      throw new UnknownPricedTypeError(String(unknown.type));
    }
  }
}
