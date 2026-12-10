import { describe, expect, it } from "vitest";
import { shippedRegistry } from "../support/support";
import type { ScenarioId } from "../../main/engine/types";
import { afterBreach, friendLine, giftCapOf, rulesOf, tradeRows, trustPath, turnsToReach } from "./diplomacyArithmetic";
import { sideStarts } from "./pace";

const scenarios = ["spanish-civil-war-1936", "third-coalition-1805"] as const;
const load = (id: string) => shippedRegistry().require(id as ScenarioId).scenario;
const print = process.env["AUDIT_PRINT"] === "1";

describe("trust ledger arithmetic: the engine's own ledger stepped over turns, no game played", () => {
  for (const id of scenarios) {
    const scenario = load(id);
    const rules = rulesOf(scenario);
    const starts = [...new Set(rules.start.map((entry) => entry.value))].sort((a, b) => a - b);

    it(`${id}: drift alone never lifts a pair past the base, so only kept promises make a friend`, () => {
      for (const value of starts) {
        const path = trustPath(rules, value, 60, false);
        expect(Math.max(...path), String(value)).toBeLessThanOrEqual(Math.max(value, rules.base));
        expect(turnsToReach(path, friendLine) === undefined, String(value)).toBe(value < friendLine);
      }
    });

    it(`${id}: from every start value, keeping promises reaches friend (${String(friendLine)}) in 20 turns or fewer and the cap in under 60`, () => {
      for (const value of starts) {
        const path = trustPath(rules, value, 60, true);
        expect(turnsToReach(path, friendLine) ?? 99, String(value)).toBeLessThanOrEqual(20);
        expect(turnsToReach(path, rules.kept.cap) ?? 99, String(value)).toBeLessThan(60);
        expect(Math.max(...path)).toBeLessThanOrEqual(rules.kept.cap);
      }
    });

    it(`${id}: a pair that starts at or under wary is out of it by drift in at most 11 turns`, () => {
      for (const value of starts.filter((entry) => entry <= rules.wary))
        expect(
          turnsToReach(trustPath(rules, value, 60, false), rules.wary + 1) ?? 99,
          String(value)
        ).toBeLessThanOrEqual(11);
    });

    it(`${id}: a breach drops the victim's trust by ${String(rules.broke.victim)}; the way back by drift alone is at most 21 turns, and a friend is never regained without keeping promises`, () => {
      for (const value of starts) {
        const low = afterBreach(rules, value);
        expect(low).toBe(Math.max(0, value - rules.broke.victim));
        expect(turnsToReach(trustPath(rules, low, 60, false), rules.wary + 1) ?? 99, String(value)).toBeLessThanOrEqual(
          21
        );
        expect(turnsToReach(trustPath(rules, low, 60, false), friendLine), String(value)).toBeUndefined();
        expect(turnsToReach(trustPath(rules, low, 60, true), friendLine) ?? 99, String(value)).toBeLessThanOrEqual(21);
      }
    });

    it(`${id}: the gift cap is a whole number of turns of the giver's income, and a side with no income can give nothing`, () => {
      const cap = giftCapOf(scenario);
      for (const start of sideStarts(scenario)) {
        const expected = Math.floor((scenario.diplomacy?.giftCap.turnsOfIncome ?? 0) * start.income.funds);
        expect(cap.get(start.factionId)?.funds, start.factionId).toBe(expected);
        if (start.income.funds === 0) expect(cap.get(start.factionId)?.funds).toBe(0);
      }
    });

    it(`${id}: a trade agreement never pays more than the trade percent of the smaller income, and pays something somewhere`, () => {
      const rows = tradeRows(scenario);
      const percent = scenario.diplomacy?.trade.percent ?? 0;
      const income = new Map(sideStarts(scenario).map((start) => [start.factionId, start.income.funds]));
      for (const row of rows)
        expect(row.gain, `${row.a}/${row.b}`).toBeLessThanOrEqual(
          Math.floor((Math.min(income.get(row.a) ?? 0, income.get(row.b) ?? 0) * percent) / 100 + 1e-9)
        );
      expect(rows.some((row) => row.linked && row.gain > 0)).toBe(true);
    });

    if (print) {
      it(`${id}: prints the trust and trade tables`, () => {
        const out = [
          `## ${id}: wary ${String(rules.wary)}, friend ${String(friendLine)}, kept +${String(rules.kept.amount)} cap ${String(rules.kept.cap)}, breach victim -${String(rules.broke.victim)} others -${String(rules.broke.others)}`
        ];
        for (const value of starts) {
          const kept = trustPath(rules, value, 60, true);
          const drift = trustPath(rules, value, 60, false);
          const low = afterBreach(rules, value);
          const lowKept = trustPath(rules, low, 60, true);
          const lowDrift = trustPath(rules, low, 60, false);
          const t = (path: readonly number[], target: number): string => String(turnsToReach(path, target) ?? "never");
          out.push(
            `start ${String(value)}: out of wary kept ${t(kept, rules.wary + 1)} drift ${t(drift, rules.wary + 1)}; friend kept ${t(kept, friendLine)} drift ${t(drift, friendLine)}; cap kept ${t(kept, rules.kept.cap)} | after a breach ${String(low)}: out of wary kept ${t(lowKept, rules.wary + 1)} drift ${t(lowDrift, rules.wary + 1)}; friend kept ${t(lowKept, friendLine)} drift ${t(lowDrift, friendLine)}`
          );
        }
        const rows = tradeRows(scenario);
        const linked = rows.filter((row) => row.linked);
        const useful = scenario.factions
          .filter((faction) => linked.some((row) => (row.a === faction.id || row.b === faction.id) && row.gain > 0))
          .map((faction) => faction.id as string);
        out.push(
          `trade at ${String(scenario.diplomacy?.trade.percent)}%: ${String(rows.length)} pairs, ${String(linked.length)} linked at the start, ${String(linked.filter((row) => row.gain === 0).length)} of them pay nothing, best ${String(Math.max(...rows.map((row) => row.gain)))} Funds a turn each`
        );
        out.push(`sides with a linked partner that pays: ${useful.join(", ")}`);
        out.push(
          `sides with none: ${scenario.factions
            .map((faction) => faction.id as string)
            .filter((faction) => !useful.includes(faction))
            .join(", ")}`
        );
        const cap = giftCapOf(scenario);
        out.push(
          `gift cap (Funds/Manpower in one treaty): ${sideStarts(scenario)
            .map(
              (start) =>
                `${start.factionId} ${String(cap.get(start.factionId)?.funds)}/${String(cap.get(start.factionId)?.manpower)}`
            )
            .join(", ")}`
        );
        process.stdout.write(`\nTRUST-BEGIN\n${out.join("\n")}\nTRUST-END\n`);
      });
    }
  }
});
