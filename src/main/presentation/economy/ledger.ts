import { subTerritoriesOf, requireSubTerritory } from "../../engine/lookup";
import { tradeBreakdown } from "../../engine/diplomacy/income";
import { carryOf, carryScale } from "../../engine/carry";
import { plannedSpend } from "../../engine/economy/catalogue";
import { holdersIn } from "../../engine/economy/holdings";
import { incomeFor, subTerritoryYield } from "../../engine/economy/income";
import { amountOf, sumResources, treasuryOf } from "../../engine/economy/resources";
import { type UpkeepLine, upkeepLines } from "../../engine/economy/upkeep";
import { priceReplenishments, replenishQuote } from "../../engine/recruitment/replenish";
import { toThousandth } from "../../engine/resources";
import { t } from "../../i18n";
import "../../i18n/en/app";
import { resourceAmount } from "./amounts";
import type {
  FactionId,
  GameState,
  Order,
  ResourceId,
  Resources,
  Scenario,
  TerritoryId,
  UnitState
} from "../../engine/types";

/**
 * The balance view behind the Funds and Manpower chips, one flat list of rows.
 *
 * The accounting (pinned by tests): a chip reads `Funds <now> <next turn>`.
 * - **now** is the balance less this turn's Build and Recruit orders, which are paid when
 *   queued.
 * - **next turn** is this list's total: each territory's yield (a contested one shows its loss
 *   on its own row and pays nothing), less raid cuts, less this turn's Replenish orders, less
 *   upkeep (one line per unit type), and the fractions of a point the carry keeps.
 * Every order is still paid once: `now + next turn` is what the faction has after the turn, to
 * the thousandth (`projectedHoldings`).
 */

/** What one unit type's upkeep takes: "Militia column, 7 at 1.5k". */
export interface LedgerLine {
  readonly key: string;
  readonly label: string;
  readonly value: number;
}

export interface LedgerRow {
  readonly key: string;
  readonly kind: "expense" | "raid" | "territory" | "trade";
  /** A trade row's partner, whose flag it shows. */
  readonly partner?: FactionId;
  /** A trade row's lines, one fact each, opened from the row. */
  readonly details?: readonly string[];
  readonly label: string;
  /** The row's breakdown, opened from the row. */
  readonly lines?: readonly LedgerLine[];
  /** A contested territory's yield it does not receive, as a positive amount. */
  readonly loss: number;
  readonly note?: string;
  /** What the row adds to next turn, after any loss. */
  readonly value: number;
  /** A territory row's place, which the row opens. */
  readonly territoryId?: TerritoryId;
  /** A territory's yield before any loss. */
  readonly yield: number;
}

export interface Ledger {
  /** The chip's first figure: the balance less this turn's Build and Recruit orders. */
  readonly now: number;
  readonly resourceId: ResourceId;
  readonly rows: readonly LedgerRow[];
  /** Whether the scenario trades this resource, so the view has a Trade section (possibly empty). */
  readonly trades: boolean;
  /** What this turn's Build and Recruit orders spend. */
  readonly spent: number;
  readonly held: number;
  /** The chip's second figure: the sum of the rows. */
  readonly total: number;
}

interface TerritoryYield {
  readonly contested: boolean;
  readonly held: number;
  readonly of: number;
  readonly territoryId: TerritoryId;
  readonly name: string;
  readonly yield: Resources;
}

/** Each territory where the viewer holds a sub-territory: the yield of what it holds there. */
function territoryYields(scenario: Scenario, state: GameState, viewer: FactionId): readonly TerritoryYield[] {
  return scenario.territories.flatMap((territory): TerritoryYield[] => {
    const subs = subTerritoriesOf(scenario, territory.id);
    const mine = subs.flatMap((sub) => {
      const site = state.subTerritories[sub.id];
      return site?.holder === viewer ? [site] : [];
    });
    if (mine.length === 0) return [];
    return [
      {
        contested: holdersIn(scenario, state.subTerritories, territory.id).length > 1,
        held: mine.length,
        name: territory.name,
        of: subs.length,
        territoryId: territory.id,
        yield: sumResources(...mine.map((site) => subTerritoryYield(scenario, site)))
      }
    ];
  });
}

/** One ledger per resource, in the scenario's order. */
export function ledgersFor(
  scenario: Scenario,
  state: GameState,
  viewer: FactionId,
  planned: readonly Order[]
): readonly Ledger[] {
  const income = incomeFor(scenario, state, viewer);
  const territories = territoryYields(scenario, state, viewer);
  const balance = treasuryOf(state, viewer);
  const upfront = plannedSpend(scenario, planned, state);
  const queued =
    Object.values(state.subTerritories)
      .flatMap((site) => site.queue)
      .filter((item) => item.factionId === viewer).length + planned.filter((order) => order.kind === "build").length;
  const replenishing = planned.flatMap((order): UnitState[] => {
    const unit = order.kind === "replenish" ? state.units[order.unitId] : undefined;
    return unit === undefined ? [] : [unit];
  });
  // Replenish takes whole points and leaves the fraction it owes in the carry.
  const replenishPaid = priceReplenishments(scenario, state, viewer, replenishing).total;
  const replenishOwed = sumResources(
    ...replenishing.flatMap((unit) => replenishQuote(scenario, state, unit)?.owed ?? [])
  );
  const paying = upkeepLines(
    scenario,
    state,
    viewer,
    planned.filter((order) => order.kind === "disband" || order.kind === "recruit")
  );
  return scenario.resources.map((resource): Ledger => {
    const id = resource.id;
    const places = territories
      .map((place) => ({ ...place, amount: amountOf(place.yield, id) }))
      .filter((place) => place.amount !== 0 || place.contested)
      .map((place): LedgerRow => ({
        key: place.territoryId,
        kind: "territory",
        label: place.name,
        loss: place.contested ? place.amount : 0,
        ...(place.contested ? { note: t("app.ledger.districtsHeld", { held: place.held, of: place.of }) } : {}),
        territoryId: place.territoryId,
        value: place.contested ? 0 : place.amount,
        yield: place.amount
      }))
      .sort((a, b) => b.value - a.value || b.loss - a.loss);
    const cut = amountOf(income.cut, id);
    const replenish = amountOf(replenishPaid, id);
    const carried = toThousandth(
      replenish - (amountOf(replenishOwed, id) + amountOf(carryOf(state, viewer), id)) / carryScale
    );
    const trade = scenario.diplomacy?.trade.resourceId === id ? tradeRows(scenario, state, viewer) : undefined;
    const rows: readonly LedgerRow[] = [
      ...places,
      ...(trade ?? []),
      ...(cut === 0 ? [] : [expense("raids", t("app.ledger.raids"), t("app.ledger.raidsNote"), -cut, "raid")]),
      ...(carried === 0 ? [] : [expense("carried", t("app.ledger.carried"), t("app.ledger.carriedNote"), carried)]),
      expense("builds", t("app.ledger.builds"), t(queued === 0 ? "app.ledger.buildsNone" : "app.ledger.buildsPaid"), 0),
      expense(
        "replenish",
        t("app.ledger.replenish"),
        t("app.ledger.replenishNote", { count: replenishing.length }),
        -replenish
      ),
      upkeepRow(scenario, id, paying)
    ];
    const held = amountOf(balance, id);
    const spent = amountOf(upfront, id);
    return {
      held,
      now: held - spent,
      resourceId: id,
      rows,
      trades: trade !== undefined,
      spent,
      total: toThousandth(rows.reduce((sum, row) => sum + row.value, 0))
    };
  });
}

/** One row per trade partner, summing its treaties, with the lines that say where the amount comes from. */
function tradeRows(scenario: Scenario, state: GameState, viewer: FactionId): readonly LedgerRow[] {
  const nameOf = (id: FactionId): string => scenario.factions.find((faction) => faction.id === id)?.name ?? id;
  const byPartner = new Map<FactionId, ReturnType<typeof tradeBreakdown>[number][]>();
  for (const entry of tradeBreakdown(scenario, state, viewer))
    byPartner.set(entry.partner, [...(byPartner.get(entry.partner) ?? []), entry]);
  return [...byPartner].map(([partner, entries]): LedgerRow => {
    const details = entries.flatMap((entry): string[] => {
      const { link } = entry;
      return [
        // The share is always of the partner's income.
        t("app.ledger.tradeLine", { gain: entry.gain, name: nameOf(entry.basisOf), percent: entry.percent }),
        entry.expiresInTurns === undefined
          ? t("app.ledger.tradeNoEnd")
          : t("app.ledger.tradeExpires", { turns: entry.expiresInTurns }),
        ...(link === undefined
          ? []
          : [
              link.kind === "border"
                ? t("app.ledger.tradeBorder", {
                    territory:
                      scenario.territories.find((place) => place.id === link.territoryId)?.name ?? link.territoryId
                  })
                : t("app.ledger.tradeSea", { port: requireSubTerritory(scenario, link.subTerritoryId).name })
            ])
      ];
    });
    return {
      details,
      key: `trade-${partner}`,
      kind: "trade",
      label: nameOf(partner),
      loss: 0,
      partner,
      value: entries.reduce((sum, entry) => sum + entry.gain, 0),
      yield: 0
    };
  });
}

/** The Upkeep row of one resource: how many units pay it, the sum, and a line per type, the dearest first. */
function upkeepRow(scenario: Scenario, id: ResourceId, paying: readonly UpkeepLine[]): LedgerRow {
  const own = paying.filter(({ type }) => type.upkeep[id] !== undefined);
  const count = own.reduce((sum, line) => sum + line.count, 0);
  const lines = own
    .map((line): LedgerLine => ({
      key: line.type.id,
      label: t("app.ledger.upkeepLine", {
        amount: resourceAmount(scenario, id, amountOf(line.type.upkeep, id)),
        count: line.count,
        type: line.type.name
      }),
      value: -toThousandth(line.count * amountOf(line.type.upkeep, id))
    }))
    .sort((a, b) => a.value - b.value);
  const note = scenario.upkeep === undefined ? t("app.ledger.upkeepNone") : t("app.ledger.upkeepNote", { count });
  return {
    ...expense("upkeep", t("app.ledger.upkeep"), note, toThousandth(lines.reduce((sum, line) => sum + line.value, 0))),
    ...(lines.length === 0 ? {} : { lines })
  };
}

function expense(
  key: string,
  label: string,
  note: string,
  value: number,
  kind: LedgerRow["kind"] = "expense"
): LedgerRow {
  return { key, kind, label, loss: 0, note, value, yield: 0 };
}
