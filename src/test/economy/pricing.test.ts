import { describe, expect, it } from "vitest";
import {
  DEFAULT_PRICE_CONSTANTS,
  priceConstantsOf,
  PRICED_CLAUSE_TYPES,
  PRICED_EFFECT_TYPES,
  PriceInputError,
  type PriceConstants,
  type PricedItem,
  UnknownPricedTypeError,
  paybackTurns,
  roundPrice,
  suggestedPrice
} from "../../main/engine/economy/pricing";
import { spainScenario } from "../ai/diplomacy/support";

/** Each row is one worked example in project/specs/price-table.md. */
const ctx = { constants: DEFAULT_PRICE_CONSTANTS };
const price = (item: PricedItem, constants: PriceConstants = DEFAULT_PRICE_CONSTANTS): number =>
  suggestedPrice(item, { constants });

describe("price table: standing modifiers (worked examples)", () => {
  it.each<[string, PricedItem, number]>([
    ["roll-modifier: fighter on Air Support, +3", { type: "roll-modifier", points: 3, scope: 1 }, 6],
    ["defence-roll: fortifications, 2 points", { type: "defence-roll", points: 2, scope: 1 }, 4],
    ["command-bonus: one point, all battles", { type: "command-bonus", points: 1, scope: 1 }, 2],
    ["rally: one Manpower restored a turn", { type: "rally", manpowerPerTurn: 1 }, 5],
    [
      "replenish-discount: 25% of 8 Funds a turn",
      { type: "replenish-discount", discount: 0.25, replenishSpendFunds: 8 },
      9
    ],
    ["recruit-slots: one slot, 1 Funds a turn through it", { type: "recruit-slots", slots: 1, spendPerSlotFunds: 1 }, 5]
  ])("%s", (_name, item, expected) => {
    expect(price(item)).toBe(expected);
  });
});

describe("price table: new effect types (worked examples)", () => {
  it.each<[string, PricedItem, number]>([
    ["grant-units: two units at 8 Funds-equivalent", { type: "grant-units", units: [{ count: 2, costFunds: 8 }] }, 16],
    ["grant-stock: 12 Funds now", { type: "grant-stock", funds: 12, manpower: 0 }, 12],
    [
      "grant-building: fortifications in two parts, 5 each",
      { type: "grant-building", sites: 2, buildingCostFunds: 5 },
      10
    ],
    [
      "unlocks-recruit: 10 Funds a turn, 0.75 against 0.667 attack per Fund",
      { type: "unlocks-recruit", spendFundsPerTurn: 10, attackPerFundNew: 0.75, attackPerFundBest: 4 / 6 },
      6
    ],
    [
      "cost-modifier: militia 4 to 3 Funds, one bought a turn",
      { type: "cost-modifier", savingPerUnitFunds: 1, boughtPerTurn: 1 },
      5
    ],
    [
      "battle-grade-modifier: 5 points, 110 Funds a turn, one attack in five",
      { type: "battle-grade-modifier", pointsSaved: 5, armyFundsPerTurn: 110, checkedShare: 0.2 },
      5
    ],
    [
      "manifest-slots: Foreign Office, next item worth 2.2 a turn",
      { type: "manifest-slots", slots: 1, slotValuePerTurn: 2.2 },
      10
    ]
  ])("%s", (_name, item, expected) => {
    expect(price(item)).toBe(expected);
  });
});

describe("price table: clause types (worked examples)", () => {
  it.each<[string, PricedItem, number]>([
    ["funds-or-manpower: 6 Funds and 2 Manpower, face value", { type: "funds-or-manpower", funds: 6, manpower: 2 }, 8],
    ["hand-over-ground: income 3 a turn, 5 turns", { type: "hand-over-ground", incomeFundsPerTurn: 3 }, 15],
    ["give-manifest-item: on plan", { type: "give-manifest-item", itemPrice: 5, onPlan: true }, 5],
    [
      "give-manifest-item: not on plan, half of 5 rounds up",
      { type: "give-manifest-item", itemPrice: 5, onPlan: false },
      3
    ],
    ["passage: threat 2 a turn for 3 turns", { type: "passage", threatFundsPerTurn: 2, turns: 3 }, 6],
    [
      "trade-agreement: smaller partner has 8 Funds, gain 1 a turn",
      { type: "trade-agreement", partnerIncomeFunds: 8 },
      5
    ],
    ["subsidy: 2 Funds a turn", { type: "subsidy", fundsPerTurn: 2 }, 9],
    [
      "non-aggression: threat 6 a turn, 10 turns, trust 50",
      { type: "non-aggression", threatFundsPerTurn: 6, turns: 10, trust: 50 },
      3
    ],
    ["joint-attack: target income 4 a turn", { type: "joint-attack", targetIncomeFunds: 4 }, 10],
    ["act-for-me: action costs the actor 7", { type: "act-for-me", actionCostFunds: 7 }, 7],
    ["leave-pact: pact worth 2 a turn", { type: "leave-pact", pactValueFundsPerTurn: 2 }, 9],
    ["open-books: one Funds a turn", { type: "open-books" }, 5]
  ])("%s", (_name, item, expected) => {
    expect(price(item)).toBe(expected);
  });
});

describe("price table: every type is covered", () => {
  it("lists the seven new effects and the six standing modifiers", () => {
    expect(PRICED_EFFECT_TYPES).toHaveLength(13);
    expect(PRICED_CLAUSE_TYPES).toHaveLength(11);
  });
});

describe("payback and constants", () => {
  it("derives 4.5 payback turns from the 15% tenet over a 30-turn game", () => {
    expect(paybackTurns(DEFAULT_PRICE_CONSTANTS)).toBeCloseTo(4.5);
  });

  it("takes every number from the constants passed in", () => {
    const tuned = { ...DEFAULT_PRICE_CONSTANTS, rollPointValuePerTurn: 0.9 };
    expect(price({ type: "roll-modifier", points: 3, scope: 1 }, tuned)).toBe(12);
    expect(price({ type: "open-books" }, { ...DEFAULT_PRICE_CONSTANTS, openBooksValuePerTurn: 2 })).toBe(9);
  });

  it("is frozen so the default cannot drift at runtime", () => {
    expect(Object.isFrozen(DEFAULT_PRICE_CONSTANTS)).toBe(true);
  });

  it("accepts the context object as data", () => {
    expect(suggestedPrice({ type: "subsidy", fundsPerTurn: 2 }, ctx)).toBe(9);
  });
});

describe("rounding", () => {
  it("prices zero and negative values at 0", () => {
    expect(roundPrice(0)).toBe(0);
    expect(roundPrice(-3)).toBe(0);
  });

  it("rounds a tie half up, and anything below it down", () => {
    expect(roundPrice(4.5)).toBe(5);
    expect(roundPrice(2.5)).toBe(3);
    expect(roundPrice(4.4999)).toBe(4);
  });

  it("never prices a positive value below the minimum", () => {
    expect(roundPrice(0.2)).toBe(1);
    expect(price({ type: "funds-or-manpower", funds: 0.4, manpower: 0 })).toBe(1);
  });

  it("rounds down the trade gain before paying it over the payback turns", () => {
    expect(price({ type: "trade-agreement", partnerIncomeFunds: 6 })).toBe(0);
    expect(price({ type: "trade-agreement", partnerIncomeFunds: 7 })).toBe(5);
  });

  it("resolves float error at a tie (9.9 and 4.95 are not split)", () => {
    expect(price({ type: "manifest-slots", slots: 1, slotValuePerTurn: 2.2 })).toBe(10);
    expect(price({ type: "battle-grade-modifier", pointsSaved: 5, armyFundsPerTurn: 110, checkedShare: 0.2 })).toBe(5);
  });

  it("prices an unlock no better than the best recruitable unit at 0", () => {
    expect(
      price({ type: "unlocks-recruit", spendFundsPerTurn: 10, attackPerFundNew: 0.5, attackPerFundBest: 0.667 })
    ).toBe(0);
  });
});

describe("monotonicity: a stronger effect never costs less", () => {
  const sweeps: [string, (n: number) => PricedItem][] = [
    ["roll-modifier", (n) => ({ type: "roll-modifier", points: n, scope: 1 })],
    ["defence-roll", (n) => ({ type: "defence-roll", points: n, scope: 1 })],
    ["command-bonus", (n) => ({ type: "command-bonus", points: n, scope: 1 })],
    ["rally", (n) => ({ type: "rally", manpowerPerTurn: n })],
    [
      "replenish-discount",
      (n) => ({ type: "replenish-discount", discount: Math.min(n, 10) / 10, replenishSpendFunds: 8 })
    ],
    ["recruit-slots", (n) => ({ type: "recruit-slots", slots: n, spendPerSlotFunds: 1 })],
    ["grant-units", (n) => ({ type: "grant-units", units: [{ count: n, costFunds: 8 }] })],
    ["grant-stock", (n) => ({ type: "grant-stock", funds: n, manpower: 0 })],
    ["grant-building", (n) => ({ type: "grant-building", sites: n, buildingCostFunds: 5 })],
    [
      "unlocks-recruit",
      (n) => ({ type: "unlocks-recruit", spendFundsPerTurn: n, attackPerFundNew: 0.75, attackPerFundBest: 4 / 6 })
    ],
    ["cost-modifier", (n) => ({ type: "cost-modifier", savingPerUnitFunds: n, boughtPerTurn: 1 })],
    [
      "battle-grade-modifier",
      (n) => ({ type: "battle-grade-modifier", pointsSaved: n, armyFundsPerTurn: 110, checkedShare: 0.2 })
    ],
    ["manifest-slots", (n) => ({ type: "manifest-slots", slots: 1, slotValuePerTurn: n })],
    ["funds-or-manpower", (n) => ({ type: "funds-or-manpower", funds: n, manpower: 0 })],
    ["hand-over-ground", (n) => ({ type: "hand-over-ground", incomeFundsPerTurn: n })],
    ["passage", (n) => ({ type: "passage", threatFundsPerTurn: n, turns: 3 })],
    ["trade-agreement", (n) => ({ type: "trade-agreement", partnerIncomeFunds: n })],
    ["subsidy", (n) => ({ type: "subsidy", fundsPerTurn: n })],
    ["non-aggression", (n) => ({ type: "non-aggression", threatFundsPerTurn: n, turns: 10, trust: 50 })],
    ["joint-attack", (n) => ({ type: "joint-attack", targetIncomeFunds: n })],
    ["act-for-me", (n) => ({ type: "act-for-me", actionCostFunds: n })],
    ["leave-pact", (n) => ({ type: "leave-pact", pactValueFundsPerTurn: n })]
  ];

  it.each(sweeps)("%s", (_name, make) => {
    let last = -1;
    for (let n = 0; n <= 40; n += 1) {
      const current = price(make(n));
      expect(current).toBeGreaterThanOrEqual(last);
      last = current;
    }
  });
});

describe("refusals", () => {
  it("refuses an unknown type rather than pricing it at zero", () => {
    expect(() => suggestedPrice({ type: "teleport" } as unknown as PricedItem, ctx)).toThrow(UnknownPricedTypeError);
  });

  it.each<[string, PricedItem]>([
    ["negative points", { type: "roll-modifier", points: -1, scope: 1 }],
    ["zero scope", { type: "roll-modifier", points: 1, scope: 0 }],
    ["scope above one", { type: "defence-roll", points: 1, scope: 1.5 }],
    ["NaN rally", { type: "rally", manpowerPerTurn: Number.NaN }],
    ["discount above one", { type: "replenish-discount", discount: 1.5, replenishSpendFunds: 1 }],
    ["negative slots", { type: "recruit-slots", slots: -1, spendPerSlotFunds: 1 }],
    ["negative unit count", { type: "grant-units", units: [{ count: -1, costFunds: 1 }] }],
    ["negative stock", { type: "grant-stock", funds: -1, manpower: 0 }],
    ["negative sites", { type: "grant-building", sites: -1, buildingCostFunds: 1 }],
    ["zero best ratio", { type: "unlocks-recruit", spendFundsPerTurn: 1, attackPerFundNew: 1, attackPerFundBest: 0 }],
    ["negative saving", { type: "cost-modifier", savingPerUnitFunds: -1, boughtPerTurn: 1 }],
    [
      "points saved above 100",
      { type: "battle-grade-modifier", pointsSaved: 101, armyFundsPerTurn: 1, checkedShare: 0.5 }
    ],
    [
      "checked share above one",
      { type: "battle-grade-modifier", pointsSaved: 5, armyFundsPerTurn: 1, checkedShare: 2 }
    ],
    ["negative manifest slots", { type: "manifest-slots", slots: -1, slotValuePerTurn: 1 }],
    ["negative funds", { type: "funds-or-manpower", funds: -1, manpower: 0 }],
    ["negative income", { type: "hand-over-ground", incomeFundsPerTurn: -1 }],
    ["negative item price", { type: "give-manifest-item", itemPrice: -1, onPlan: true }],
    ["negative passage turns", { type: "passage", threatFundsPerTurn: 1, turns: -1 }],
    ["negative trade income", { type: "trade-agreement", partnerIncomeFunds: -1 }],
    ["negative subsidy", { type: "subsidy", fundsPerTurn: -1 }],
    ["trust above 100", { type: "non-aggression", threatFundsPerTurn: 1, turns: 1, trust: 101 }],
    ["negative joint-attack target", { type: "joint-attack", targetIncomeFunds: -1 }],
    ["negative action cost", { type: "act-for-me", actionCostFunds: -1 }],
    ["negative pact value", { type: "leave-pact", pactValueFundsPerTurn: -1 }]
  ])("refuses %s", (_name, item) => {
    expect(() => price(item)).toThrow(PriceInputError);
  });
});

describe("a scenario's price constants", () => {
  const scenario = spainScenario();
  it("take the game length from the end turn and let a pricing block override the rest", () => {
    const base = priceConstantsOf(scenario);
    expect(base.gameTurns).toBe(30);
    expect(base.minimumPrice).toBe(DEFAULT_PRICE_CONSTANTS.minimumPrice);
    const tuned = priceConstantsOf({
      ...scenario,
      pricing: { paybackShare: 0.3 },
      victory: { ...scenario.victory, endTurn: 20 }
    });
    expect(tuned.gameTurns).toBe(20);
    expect(paybackTurns(tuned)).toBeCloseTo(6);
    const open = { ...scenario.victory } as { endTurn?: number } & typeof scenario.victory;
    delete open.endTurn;
    expect(priceConstantsOf({ ...scenario, victory: open }).gameTurns).toBe(30);
  });
});
