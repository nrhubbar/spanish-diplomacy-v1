import { describe, expect, it } from "vitest";
import { shippedRegistry } from "../support/support";
import type { ManifestItem, ScenarioId } from "../../main/engine/types";
import { priceOfItem, runPlan, sideStarts, turnAffordable, victoryNeed, type Money } from "./pace";

const scenarios = ["spanish-civil-war-1936", "third-coalition-1805"] as const;
const load = (id: string) => shippedRegistry().require(id as ScenarioId).scenario;
const print = process.env["AUDIT_PRINT"] === "1";
const shown = (turn: number | undefined): string => (turn === undefined ? "never" : String(turn));

describe("pace: what each side can afford, statically", () => {
  for (const id of scenarios) {
    const scenario = load(id);
    const byId = new Map((scenario.manifest?.items ?? []).map((item) => [item.id as string, item]));
    const starts = sideStarts(scenario);

    it(`${id}: every side starts with stock and a plan of items that exist`, () => {
      expect(starts.length).toBe(scenario.factions.length);
      for (const start of starts) {
        const plans = (scenario.manifest?.plans ?? []).filter((plan) => plan.factionId === start.factionId);
        expect(plans.length, start.factionId).toBeGreaterThanOrEqual(1);
        for (const plan of plans)
          for (const item of plan.items) expect(byId.has(item), `${start.factionId}: ${item}`).toBe(true);
      }
    });

    it(`${id}: every side can start its first plan item within 5 turns, with all its money`, () => {
      for (const start of starts) {
        const plan = (scenario.manifest?.plans ?? []).find((entry) => entry.factionId === start.factionId);
        const run = runPlan(scenario, start, plan?.items ?? [], { share: 1 });
        expect(run.firstStart, start.factionId).toBeDefined();
        expect(run.firstStart ?? 99, start.factionId).toBeLessThanOrEqual(5);
      }
    });

    it(`${id}: no item costs more Manpower than its side can have in a 30-turn game`, () => {
      for (const start of starts) {
        const reach = start.stock.manpower + start.income.manpower * 29;
        for (const item of scenario.manifest?.items ?? []) {
          if (item.factions !== undefined && !item.factions.includes(start.factionId as never)) continue;
          expect(priceOfItem(item).manpower, `${start.factionId}: ${item.id}`).toBeLessThanOrEqual(
            reach + start.potential.manpower * 29
          );
        }
      }
    });

    it(`${id}: a side with no income at all at the start has a stock to start from`, () => {
      for (const start of starts.filter((entry) => entry.income.funds === 0))
        expect(start.stock.funds, start.factionId).toBeGreaterThan(0);
    });

    it(`${id}: the plan's slot time is the sum of its items' turns`, () => {
      for (const start of starts) {
        const plan = (scenario.manifest?.plans ?? []).find((entry) => entry.factionId === start.factionId);
        const items = (plan?.items ?? []).map((item) => byId.get(item) as ManifestItem);
        const one = runPlan(scenario, start, plan?.items ?? [], { share: 1 });
        expect(one.slotTime, start.factionId).toBe(items.reduce((sum, item) => sum + item.turns, 0));
      }
    });

    if (print) {
      it(`${id}: prints the pace table`, () => {
        const rows = [`## ${id}: ${String(victoryNeed(scenario))} territories win`];
        const wait = (start: (typeof starts)[number], price: Money, share: number): string =>
          shown(turnAffordable(start, price, share));
        for (const start of starts) {
          const plan = (scenario.manifest?.plans ?? []).find((entry) => entry.factionId === start.factionId);
          const items = (plan?.items ?? []).map((item) => byId.get(item) as ManifestItem);
          const first = (count: number): Money =>
            items.slice(0, count).reduce(
              (sum, item) => ({
                funds: sum.funds + priceOfItem(item).funds,
                manpower: sum.manpower + priceOfItem(item).manpower
              }),
              { funds: 0, manpower: 0 }
            );
          const all = runPlan(scenario, start, plan?.items ?? [], { share: 1 });
          const part = runPlan(scenario, start, plan?.items ?? [], { share: 0.4 });
          const two = runPlan(scenario, start, plan?.items ?? [], { secondSlotTurn: 3, share: 1 });
          const lifeFunds = start.stock.funds + start.income.funds * 29;
          const lifeManpower = start.stock.manpower + start.income.manpower * 29;
          rows.push(
            [
              start.factionId,
              `terr ${String(start.territories)}`,
              `stock ${String(start.stock.funds)}F/${String(start.stock.manpower)}M`,
              `income ${start.income.funds.toFixed(1)}F/${start.income.manpower.toFixed(1)}M (if its ground were whole ${start.potential.funds.toFixed(1)}F/${start.potential.manpower.toFixed(1)}M)`,
              `first1 ${String(first(1).funds)}F/${String(first(1).manpower)}M t${wait(start, first(1), 1)}/${wait(start, first(1), 0.4)}`,
              `first3 ${String(first(3).funds)}F/${String(first(3).manpower)}M t${wait(start, first(3), 1)}/${wait(start, first(3), 0.4)}`,
              `first5 ${String(first(5).funds)}F/${String(first(5).manpower)}M t${wait(start, first(5), 1)}/${wait(start, first(5), 0.4)}`,
              `plan ${String(items.length)} items ${String(all.planCost.funds)}F/${String(all.planCost.manpower)}M slotTime ${String(all.slotTime)}`,
              `plan cost over 30-turn Funds ${(all.planCost.funds / lifeFunds).toFixed(2)}, Manpower ${(all.planCost.manpower / Math.max(1, lifeManpower)).toFixed(2)}`,
              `done 1 slot all money ${shown(all.planDone)}; 1 slot 40% ${shown(part.planDone)}; 2 slots all money ${shown(two.planDone)}`,
              `landed by turn 30: ${String(all.landedBy30)} with all money, ${String(part.landedBy30)} at 40%, ${String(two.landedBy30)} with two slots`
            ].join(" | ")
          );
        }
        process.stdout.write(`\nPACE-BEGIN\n${rows.join("\n")}\nPACE-END\n`);
      });
    }
  }
});
