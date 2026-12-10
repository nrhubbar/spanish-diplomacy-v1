import { initialGameState } from "../../main/engine/resolution";
import { incomeFor, subTerritoryYield } from "../../main/engine/economy/income";
import { slotCount } from "../../main/engine/manifest/slots";
import { victoryThresholds } from "../../main/engine/victory";
import type { FactionId, ManifestItem, Scenario } from "../../main/engine/types";

/**
 * Static affordability and pace of each side's Manifest plan.
 * No game is played: the start position gives the stock and the income, and the plan is walked turn by turn
 * against a budget that is a share of what the side has. Pure arithmetic.
 */

export interface Money {
  readonly funds: number;
  readonly manpower: number;
}

export interface SideStart {
  readonly factionId: string;
  readonly stock: Money;
  readonly income: Money;
  /** What the sub-territories the side holds at the start would pay if every territory they sit in were held whole. */
  readonly potential: Money;
  readonly territories: number;
  readonly slots: number;
}

const money = (record: Readonly<Record<string, number>> | undefined): Money => ({
  funds: record?.["funds"] ?? 0,
  manpower: record?.["manpower"] ?? 0
});

export function sideStarts(scenario: Scenario): readonly SideStart[] {
  const state = initialGameState(scenario);
  return scenario.factions.map((faction) => {
    const stock = money(state.treasuries[faction.id]);
    const income = money(incomeFor(scenario, state, faction.id).paid);
    const territories = scenario.territories.filter((territory) => {
      const control = state.control[territory.id];
      return control?.kind === "controlled" && control.factionId === faction.id;
    }).length;
    const owned = Object.values(state.subTerritories).filter((site) => site.holder === faction.id);
    const potential = owned.reduce<Money>(
      (sum, site) => {
        const paid = money(subTerritoryYield(scenario, site));
        return { funds: sum.funds + paid.funds, manpower: sum.manpower + paid.manpower };
      },
      { funds: 0, manpower: 0 }
    );
    return {
      factionId: faction.id,
      income,
      potential,
      slots: slotCount(scenario, state, faction.id),
      stock,
      territories
    };
  });
}

export const victoryNeed = (scenario: Scenario): number => victoryThresholds(scenario).territories;

export interface PlanRun {
  /** Turn the first plan item can be started (the order turn); undefined if never within the horizon. */
  readonly firstStart: number | undefined;
  /** Turn each plan item lands (the turn its effect stands), in plan order; undefined if not within the horizon. */
  readonly landed: readonly (number | undefined)[];
  /** Turn the whole plan has landed. */
  readonly planDone: number | undefined;
  /** Funds and Manpower the whole plan costs. */
  readonly planCost: Money;
  /** Plan items landed by turn 30. */
  readonly landedBy30: number;
  /** Turns of slot time the plan needs: the sum of its items' turns. */
  readonly slotTime: number;
}

export interface RunOptions {
  /** Share of stock and income the Manifest may spend (the rest goes to armies). */
  readonly share: number;
  /** Turn from which a second slot exists (the slot building costs its price at turn 1); undefined for one slot all game. */
  readonly secondSlotTurn?: number;
  readonly horizon?: number;
}

const priceOf = (item: ManifestItem): Money => money(item.cost);

/** Earliest turn from which an item's turn condition lets it start. */
function earliestTurn(item: ManifestItem): number {
  let turn = 1;
  for (const condition of item.requires) if (condition.kind === "turn-at-least") turn = Math.max(turn, condition.turn);
  return turn;
}

/**
 * Walks one plan. Each turn the budget (share times stock plus income so far) minus what was spent decides what
 * may be started; an item starts when a slot is free, its earlier items have landed, its turn gate is open and
 * the budget covers both prices. Items start in plan order, the first that fits taking the slot.
 */
export function runPlan(
  scenario: Scenario,
  start: SideStart,
  planItems: readonly string[],
  options: RunOptions
): PlanRun {
  const byId = new Map((scenario.manifest?.items ?? []).map((item) => [item.id as string, item]));
  const items = planItems.flatMap((id) => (byId.has(id) ? [byId.get(id) as ManifestItem] : []));
  const horizon = options.horizon ?? 90;
  const slotBuilding = scenario.buildings.find((building) =>
    building.effects.some((effect) => effect.kind === "manifest-slots")
  );
  const buildingCost = money(slotBuilding?.cost);
  let spentFunds = options.secondSlotTurn === undefined ? 0 : buildingCost.funds;
  let spentManpower = options.secondSlotTurn === undefined ? 0 : buildingCost.manpower;
  const landed: (number | undefined)[] = items.map(() => undefined);
  const startedAt: (number | undefined)[] = items.map(() => undefined);
  const running: { index: number; lands: number }[] = [];
  let firstStart: number | undefined;
  for (let turn = 1; turn <= horizon; turn += 1) {
    for (const entry of [...running]) {
      if (entry.lands <= turn) {
        landed[entry.index] = entry.lands;
        running.splice(running.indexOf(entry), 1);
      }
    }
    const slots = options.secondSlotTurn !== undefined && turn >= options.secondSlotTurn ? 2 : 1;
    const budgetFunds = options.share * (start.stock.funds + start.income.funds * (turn - 1));
    const budgetManpower = options.share * (start.stock.manpower + start.income.manpower * (turn - 1));
    for (let index = 0; index < items.length && running.length < slots; index += 1) {
      const item = items[index] as ManifestItem;
      if (startedAt[index] !== undefined || earliestTurn(item) > turn) continue;
      const needed = item.requires.flatMap((condition) =>
        condition.kind === "item-done" ? [condition.itemId as string] : []
      );
      if (
        needed.some((id) => {
          const at = items.findIndex((other) => other.id === id);
          return at >= 0 && landed[at] === undefined;
        })
      )
        continue;
      const price = priceOf(item);
      if (spentFunds + price.funds > budgetFunds + 1e-9 || spentManpower + price.manpower > budgetManpower + 1e-9)
        continue;
      spentFunds += price.funds;
      spentManpower += price.manpower;
      startedAt[index] = turn;
      firstStart ??= turn;
      running.push({ index, lands: turn + item.turns });
    }
  }
  for (const entry of running) landed[entry.index] = entry.lands;
  const planCost = items.reduce<Money>(
    (sum, item) => ({ funds: sum.funds + priceOf(item).funds, manpower: sum.manpower + priceOf(item).manpower }),
    { funds: 0, manpower: 0 }
  );
  const done = landed.every((turn) => turn !== undefined) ? Math.max(...landed) : undefined;
  return {
    firstStart,
    landed,
    landedBy30: landed.filter((turn) => turn !== undefined && turn <= 30).length,
    planCost,
    planDone: done,
    slotTime: items.reduce((sum, item) => sum + item.turns, 0)
  };
}

/** The earliest turn a given price can be paid from `share` of stock and income; undefined if never. */
export function turnAffordable(start: SideStart, price: Money, share: number, horizon = 90): number | undefined {
  for (let turn = 1; turn <= horizon; turn += 1) {
    if (
      share * (start.stock.funds + start.income.funds * (turn - 1)) >= price.funds - 1e-9 &&
      share * (start.stock.manpower + start.income.manpower * (turn - 1)) >= price.manpower - 1e-9
    )
      return turn;
  }
  return undefined;
}

export const priceOfItem = priceOf;
export type { FactionId };
