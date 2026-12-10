import { initialGameState } from "../../main/engine/resolution";
import { incomeFor } from "../../main/engine/economy/income";
import { tradeLinked } from "../../main/engine/diplomacy/tradeLink";
import { Ledger } from "../../main/engine/diplomacy/trust";
import type { FactionId, Scenario, TrustRules } from "../../main/engine/types";

/**
 * The trust and trade numbers of a scenario worked as plain arithmetic (card
 * `balance-tables`): the engine's own `Ledger` is stepped over turns for one pair, and the trade and gift
 * rules are read against each side's start income. No game is played.
 */

/** The friend line the computer's drafting uses (`src/main/ai/diplomacy/draft.ts`: trust 55 or more). */
export const friendLine = 55;

export function rulesOf(scenario: Scenario): TrustRules {
  const rules = scenario.diplomacy?.trust;
  if (rules === undefined) throw new Error(`${String(scenario.id)} has no diplomacy block`);
  return rules;
}

/** One pair's trust turn by turn from `from`, the engine's drift then (when `kept`) the reward for a promise kept. */
export function trustPath(rules: TrustRules, from: number, turns: number, kept: boolean): readonly number[] {
  const ledger = new Ledger(
    { ...rules, start: [{ from: "a" as FactionId, to: "b" as FactionId, value: from }] },
    undefined
  );
  const path: number[] = [from];
  for (let turn = 1; turn <= turns; turn += 1) {
    ledger.drift();
    if (kept) ledger.add("a" as FactionId, "b" as FactionId, rules.kept.amount, rules.kept.cap);
    path.push(ledger.get("a" as FactionId, "b" as FactionId));
  }
  return path;
}

/** Turns until a path first reaches `target` (0 if it starts there); undefined if it never does within the path. */
export const turnsToReach = (path: readonly number[], target: number): number | undefined => {
  const at = path.findIndex((value) => value >= target);
  return at < 0 ? undefined : at;
};

/** What a breach does to the victim's trust in the breaker, from `from`. */
export const afterBreach = (rules: TrustRules, from: number): number => Math.max(0, from - rules.broke.victim);

export interface TradeRow {
  readonly a: string;
  readonly b: string;
  readonly linked: boolean;
  /** Funds each partner gains a turn: the share of the smaller income, rounded down. */
  readonly gain: number;
}

/** Every pair of sides: linked at the start under the scenario's link rule, and what a trade agreement would pay each. */
export function tradeRows(scenario: Scenario): readonly TradeRow[] {
  const rules = scenario.diplomacy;
  if (rules === undefined) return [];
  const state = initialGameState(scenario);
  const incomes = new Map(
    scenario.factions.map((faction) => [
      faction.id as string,
      Math.round((incomeFor(scenario, state, faction.id).paid[rules.trade.resourceId] ?? 0) * 1000)
    ])
  );
  const rows: TradeRow[] = [];
  for (const first of scenario.factions) {
    for (const second of scenario.factions) {
      if (first.id >= second.id) continue;
      const smaller = Math.min(incomes.get(first.id) as number, incomes.get(second.id) as number);
      rows.push({
        a: first.id,
        b: second.id,
        gain: Math.floor((smaller * rules.trade.percent) / 100_000),
        linked: tradeLinked(scenario, state, first.id, second.id)
      });
    }
  }
  return rows;
}

/** The most one side may give in one treaty: the gift cap's turns of its income, rounded down. */
export function giftCapOf(
  scenario: Scenario
): ReadonlyMap<string, { readonly funds: number; readonly manpower: number }> {
  const rules = scenario.diplomacy;
  const state = initialGameState(scenario);
  return new Map(
    scenario.factions.map((faction) => {
      const paid: Readonly<Record<string, number>> = incomeFor(scenario, state, faction.id).paid;
      const turns = rules?.giftCap.turnsOfIncome ?? 0;
      return [
        faction.id,
        { funds: Math.floor(turns * (paid["funds"] ?? 0)), manpower: Math.floor(turns * (paid["manpower"] ?? 0)) }
      ];
    })
  );
}
