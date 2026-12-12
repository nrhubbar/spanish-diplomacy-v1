import { joinsAs } from "../sides";
import {
  suggestedPrice,
  paybackTurns,
  DEFAULT_PRICE_CONSTANTS,
  priceConstantsOf,
  type PriceConstants
} from "../../engine/economy/pricing";
import { aiThresholdsOf } from "./thresholds";
import { stance } from "../../engine/diplomacy/trust";
import { diplomacyOf } from "../../engine/diplomacy/state";
import { tradePercent } from "../../engine/diplomacy/income";
import { itemOf } from "../../engine/manifest/items";
import type {
  AiDiplomacyRules,
  AiMotives,
  Clause,
  FactionId,
  ItemId,
  ResourceId,
  TerritoryId
} from "../../engine/types";
import {
  bordering,
  exposure,
  fearOf,
  groundIncome,
  heldWhole,
  holderOfTerritory,
  resourceIncome,
  strengthOf,
  trustIn,
  wantOf,
  type TreatyView
} from "./facts";
import type { ReasonCode } from "../../engine/types";

/**
 * What each clause is worth to one side, in Funds, read from the board that side can see. The
 * clause kinds with a line in the price table (`engine/economy/pricing.ts`) are priced by it;
 * money is at face value. A value is positive where the side gains. A line that is a promise
 * from another side is marked with the promiser, so the scorer can discount it by trust.
 */

export interface Entry {
  readonly amount: number;
  readonly clause: number;
  readonly code: ReasonCode;
  readonly kind: Clause["type"];
  readonly place?: TerritoryId;
  /** Set where the line is another side's promise to this one. */
  readonly promiser?: FactionId;
}

export interface Terms {
  readonly clauses: readonly Clause[];
  /** Turns the treaty is counted for: its lifetime, up to the scenario's horizon. */
  readonly turns: number;
}

export function constantsOf(view: TreatyView): PriceConstants {
  const rules = view.scenario.ai.diplomacy as AiDiplomacyRules;
  return {
    ...priceConstantsOf(view.scenario),
    promiseBaseWeight: rules.scorer.promiseWeight,
    tradeRate: (view.scenario.diplomacy?.trade.percent ?? DEFAULT_PRICE_CONSTANTS.tradeRate * 100) / 100
  };
}

const price = (view: TreatyView, item: Parameters<typeof suggestedPrice>[0]): number =>
  suggestedPrice(item, { constants: constantsOf(view) });

/** How a side stands toward another: 1 an enemy, down to -0.5 a friend. */
export function hostility(view: TreatyView, from: FactionId, toward: FactionId): number {
  const rules = view.scenario.diplomacy;
  if (rules === undefined) return 0.3;
  const standing = stance(rules.trust, diplomacyOf(view.state), from, toward);
  if (standing === -1) return 1;
  if (standing === 1) return -0.5;
  const trust = trustIn(view, from, toward);
  const { coldTrust, warmTrust } = aiThresholdsOf(view.scenario);
  return trust < coldTrust ? 0.7 : trust >= warmTrust ? -0.3 : 0.3;
}

const rateOf = (view: TreatyView, resourceId: ResourceId): number =>
  resourceId === view.scenario.diplomacy?.trade.resourceId ? 1 : priceConstantsOf(view.scenario).manpowerFunds;

const money = (view: TreatyView, resourceId: ResourceId, amount: number, motives: AiMotives): number => {
  const rules = view.scenario.ai.diplomacy as AiDiplomacyRules;
  return amount * rateOf(view, resourceId) * (1 + rules.scorer.needBoost * motives.treasuryNeed);
};

/** The turns of the treaty counted, and what the side does with its income over them. */
export function entriesFor(view: TreatyView, terms: Terms, party: FactionId, motives: AiMotives): readonly Entry[] {
  const found: Entry[] = [];
  terms.clauses.forEach((clause, index) => {
    for (const entry of clauseEntries(view, terms, clause, party, motives))
      found.push({ ...entry, clause: index, kind: clause.type });
  });
  return found;
}

type Partial_ = Omit<Entry, "clause" | "kind">;

function clauseEntries(
  view: TreatyView,
  terms: Terms,
  clause: Clause,
  party: FactionId,
  motives: AiMotives
): readonly Partial_[] {
  const rules = view.scenario.ai.diplomacy as AiDiplomacyRules;
  const { scorer } = rules;
  const turns = terms.turns;
  switch (clause.type) {
    case "transfer":
      return flow(clause, party, money(view, clause.resourceId, clause.amount, motives), 1);
    case "subsidy":
      return flow(clause, party, money(view, clause.resourceId, clause.amount, motives), turns);
    case "hand-ground": {
      const worth = price(view, {
        incomeFundsPerTurn: groundIncome(view, clause.territoryId),
        type: "hand-over-ground"
      });
      const want = wantOf(view.scenario, motives, party, clause.territoryId);
      if (clause.to === party)
        return [
          { amount: worth, code: "clause" },
          ...(want === 0 ? [] : [{ amount: want, code: "want" as const, place: clause.territoryId }])
        ];
      if (clause.from === party)
        return [
          { amount: -worth, code: "clause" },
          ...(want === 0 ? [] : [{ amount: -want, code: "want" as const, place: clause.territoryId }])
        ];
      return [];
    }
    case "give-item": {
      // A tradeable Manifest item: priced by the table (full on the receiver's plan, half if not). The giver keeps it, so it costs the giver only the edge it hands over.
      const item = itemOf(view.scenario, clause.itemId as ItemId);
      if (item === undefined) return [];
      const authored = Object.entries(item.cost).reduce(
        (sum, [resource, amount]) => sum + amount * rateOf(view, resource as ResourceId),
        0
      );
      const planned = (view.scenario.manifest?.plans ?? []).some(
        (plan) => plan.factionId === clause.to && plan.items.includes(item.id)
      );
      const worth = price(view, { itemPrice: authored, onPlan: planned, type: "give-manifest-item" });
      if (clause.to === party) return [{ amount: worth, code: "clause" }];
      return clause.from === party
        ? [{ amount: -0.25 * worth * (1 + Math.max(0, hostility(view, party, clause.to))), code: "clause" }]
        : [];
    }
    case "passage": {
      if (clause.from === party) {
        const scale = Math.min(1, heldWhole(view, party).length / 4);
        const threat =
          fearOf(motives, clause.to) *
          (exposure(view, clause.to, party) + scorer.unitThreat * strengthOf(view, clause.to) * scale);
        // Access covers its whole country: a seat or objective inside it costs what the side wants it for, once, on top of the threat.
        const entry = view.scenario.index.factions.get(party);
        const vital = new Set([
          ...(entry?.objectiveTerritoryIds ?? []),
          ...(entry?.seatTerritoryId === undefined ? [] : [entry.seatTerritoryId])
        ]);
        const premium = heldWhole(view, party)
          .filter((id) => vital.has(id))
          .reduce((sum, id) => sum + wantOf(view.scenario, motives, party, id), 0);
        return [
          { amount: -price(view, { threatFundsPerTurn: threat, turns, type: "passage" }) - premium, code: "clause" }
        ];
      }
      if (clause.to !== party) return [];
      const wanted = heldWhole(view, clause.from).reduce(
        (sum, id) => sum + wantOf(view.scenario, motives, party, id),
        0
      );
      return [{ amount: scorer.passageUse * turns + wanted * 0.2, code: "clause" }];
    }
    case "trade-agreement": {
      if (clause.a !== party && clause.b !== party) return [];
      // Each side earns its percent of the partner's income (`engine/diplomacy/income.ts`).
      const paid = view.scenario.diplomacy?.trade.resourceId as ResourceId;
      const partner = clause.a === party ? clause.b : clause.a;
      const rate = tradePercent(view.scenario, view.state, party, partner) / 100;
      const gain = Math.floor(rate * resourceIncome(view, partner, paid) + 1e-9);
      return [{ amount: gain * turns, code: "clause" }];
    }
    case "non-aggression":
      return nonAggression(view, terms, clause, party, motives);
    case "joint-attack":
      return jointAttack(view, clause, party, motives);
    case "act-for-me":
      return actForMe(view, clause, party, motives);
    case "leave-pact": {
      const pact = diplomacyOf(view.state).pacts?.find((candidate) => candidate.id === clause.pactId);
      const others = Math.max(0, (pact?.members.length ?? 2) - 1);
      const lost = scorer.pactValue * others * turns;
      return clause.party === party ? [{ amount: -lost, code: "clause" }] : [];
    }
    case "open-books": {
      const worth = (price(view, { type: "open-books" }) * turns) / paybackTurns(constantsOf(view));
      if (clause.viewer === party) return [{ amount: worth, code: "clause" }];
      return clause.shown === party ? [{ amount: -worth * (1 + fearOf(motives, clause.viewer)), code: "clause" }] : [];
    }
  }
}

/** A payment between two sides: the receiver's gain is the giver's promise when it is paid over turns. */
function flow(
  clause: Extract<Clause, { type: "subsidy" | "transfer" }>,
  party: FactionId,
  perTurn: number,
  turns: number
): readonly Partial_[] {
  const amount = perTurn * turns;
  if (clause.to === party)
    return clause.type === "subsidy"
      ? [{ amount, code: "clause", promiser: clause.from }]
      : [{ amount, code: "clause" }];
  return clause.from === party ? [{ amount: -amount, code: "clause" }] : [];
}

function nonAggression(
  view: TreatyView,
  terms: Terms,
  clause: Extract<Clause, { type: "non-aggression" }>,
  party: FactionId,
  motives: AiMotives
): readonly Partial_[] {
  const { scorer } = view.scenario.ai.diplomacy as AiDiplomacyRules;
  if (!clause.members.includes(party)) return [];
  const found: Partial_[] = [];
  const turns = terms.turns;
  for (const other of clause.members.filter((member) => member !== party)) {
    const threat = fearOf(motives, other) * exposure(view, other, party);
    const received = price(view, { threatFundsPerTurn: threat, trust: 100, turns, type: "non-aggression" });
    const given = scorer.temptation * exposure(view, party, other) * turns;
    // A pact is worth more against a shared enemy: sides both hostile toward one that is not in it.
    const enemies = view.scenario.factions.filter(
      (faction) =>
        !clause.members.includes(faction.id) &&
        hostility(view, party, faction.id) >= aiThresholdsOf(view.scenario).enemyLevel &&
        hostility(view, other, faction.id) >= aiThresholdsOf(view.scenario).enemyLevel
    );
    const together =
      scorer.pactValue * turns * (0.3 + enemies.reduce((sum, faction) => sum + fearOf(motives, faction.id), 0));
    found.push({ amount: received + together, code: "clause", promiser: other }, { amount: -given, code: "clause" });
    if (given > 0) {
      const coveted = view.scenario.territories.reduce(
        (sum, territory) =>
          holderOfTerritory(view, territory.id) === other
            ? sum + wantOf(view.scenario, motives, party, territory.id)
            : sum,
        0
      );
      if (coveted > 0) found.push({ amount: -scorer.temptation * coveted, code: "want" });
    }
    // A defensive pact is a duty to march to a member's help: three times as heavy for a side that cannot reach it.
    if (clause.pact === "defensive")
      found.push(
        { amount: scorer.pactValue * turns, code: "clause", promiser: other },
        { amount: -0.5 * scorer.pactValue * turns * (bordering(view, party, other) ? 1 : 3), code: "clause" }
      );
  }
  if (clause.pact === "coalition") found.push({ amount: scorer.visionValue * turns, code: "clause" });
  return found;
}

function jointAttack(
  view: TreatyView,
  clause: Extract<Clause, { type: "joint-attack" }>,
  party: FactionId,
  motives: AiMotives
): readonly Partial_[] {
  const { scorer } = view.scenario.ai.diplomacy as AiDiplomacyRules;
  const holder = holderOfTerritory(view, clause.territoryId);
  const worth = price(view, { targetIncomeFunds: groundIncome(view, clause.territoryId), type: "joint-attack" });
  const aim = holder === undefined ? 0.3 : hostility(view, party, holder);
  if (holder === party) return [{ amount: -2 * worth - scorer.veto / 10, code: "clause", place: clause.territoryId }];
  const attackers = clause.attackers;
  const want = wantOf(view.scenario, motives, party, clause.territoryId);
  const benefit = aim * (worth + want);
  if (!attackers.includes(party))
    return aim > 0 ? [{ amount: 0.5 * benefit, code: "clause", place: clause.territoryId }] : [];
  const others = attackers.filter((member) => member !== party);
  // Sides at war with each other do not combine: each would fight only its share, so the promise adds nothing to its attack.
  if (joinsAs(view.scenario, view.state, party, others) === "split")
    return [{ amount: -scorer.jointCost, code: "clause" }];
  const found: Partial_[] = others.map((other): Partial_ => ({
    amount: benefit / others.length,
    code: "clause",
    place: clause.territoryId,
    promiser: other
  }));
  found.push({ amount: -scorer.jointCost, code: "clause" });
  return found;
}

function actForMe(
  view: TreatyView,
  clause: Extract<Clause, { type: "act-for-me" }>,
  party: FactionId,
  motives: AiMotives
): readonly Partial_[] {
  const { scorer } = view.scenario.ai.diplomacy as AiDiplomacyRules;
  const pay = money(view, clause.resourceId, clause.amount, motives);
  const { territoryId } = clause.action;
  const holder = holderOfTerritory(view, territoryId);
  const income = groundIncome(view, territoryId);
  if (clause.action.kind === "stay-out") {
    const threat = exposure(view, clause.actor, clause.payer, [territoryId]);
    if (clause.payer === party)
      return [
        {
          amount: price(view, { threatFundsPerTurn: threat, trust: 100, turns: 2, type: "non-aggression" }) - pay,
          code: "clause",
          promiser: clause.actor,
          place: territoryId
        }
      ];
    return clause.actor === party
      ? [
          {
            amount: pay - scorer.temptation * income * 2 - 0.2 * wantOf(view.scenario, motives, party, territoryId),
            code: "clause",
            place: territoryId
          }
        ]
      : [];
  }
  const share = clause.action.kind === "raid" ? 0.4 : 1;
  if (clause.payer === party) {
    const aim = holder === undefined ? 0.3 : hostility(view, party, holder);
    const worth = price(view, { targetIncomeFunds: income, type: "joint-attack" }) * share * Math.max(0, aim);
    return [
      { amount: worth, code: "clause", promiser: clause.actor, place: territoryId },
      { amount: -pay, code: "clause" }
    ];
  }
  if (clause.actor !== party) return [];
  const defence = holder === undefined ? 0 : standingK(view, holder, territoryId);
  const cost = price(view, { actionCostFunds: scorer.actionCost * defence * share, type: "act-for-me" });
  const rueful = holder === undefined ? 0 : Math.max(0, -hostility(view, party, holder)) * (income * 2 + 2);
  return [
    { amount: pay, code: "clause", place: territoryId },
    { amount: -cost - rueful, code: "clause", place: territoryId }
  ];
}

const standingK = (view: TreatyView, factionId: FactionId, territoryId: TerritoryId): number =>
  Object.values(view.state.units)
    .filter((unit) => unit.factionId === factionId && unit.territoryId === territoryId)
    .reduce((sum, unit) => sum + unit.strength, 0) / 1000;
