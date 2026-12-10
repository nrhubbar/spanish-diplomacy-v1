import { subTerritoriesOf } from "../lookup";
import { hookedIncome } from "../hooks";
import { toThousandth } from "../resources";
import type {
  FactionId,
  GameState,
  ResourceId,
  Resources,
  Scenario,
  SubTerritoryId,
  SubTerritoryState,
  TerritoryId
} from "../types";
import { territoriesHeldWhole, wholeHolder } from "./holdings";
import { sumResources, subtractResources } from "./resources";

/**
 * Income is the sum of the development of the sub-territories in the territories a
 * faction holds whole. A contested territory pays nobody. Raid cuts come through the
 * `incomeDelta` hook, so the turn's payout and the header's preview are the same function.
 */

/** One sub-territory's yield per turn: each development level times its track's yield. */
export function subTerritoryYield(scenario: Scenario, site: Pick<SubTerritoryState, "development">): Resources {
  const total: Record<ResourceId, number> = {};
  for (const track of scenario.development) {
    const level = site.development[track.id] ?? 0;
    if (level > 0) total[track.resource] = toThousandth((total[track.resource] ?? 0) + level * track.yieldPerLevel);
  }
  return total;
}

/** What a territory pays a turn, every resource added up, to the one faction that holds it whole; nothing where none does. */
export function territoryIncome(scenario: Scenario, state: GameState, territoryId: TerritoryId): number {
  if (wholeHolder(scenario, state.subTerritories, territoryId) === undefined) return 0;
  const yields = subTerritoriesOf(scenario, territoryId).flatMap((sub) => {
    const site = state.subTerritories[sub.id];
    return site === undefined ? [] : [subTerritoryYield(scenario, site)];
  });
  return Object.values(sumResources(...yields)).reduce((sum, amount) => sum + amount, 0);
}

export interface IncomeBreakdown {
  /** Income after every hook's change (raid cuts), never below zero. */
  readonly paid: Resources;
  /** What the hooks took away. */
  readonly cut: Resources;
  /** Income before the hooks. */
  readonly gross: Resources;
  /** The paying sub-territories: those of the territories held whole. */
  readonly subTerritoryIds: readonly SubTerritoryId[];
  /** Paying sub-territories with a raid cut recorded for this turn. */
  readonly cutSubTerritoryIds: readonly SubTerritoryId[];
}

/** A faction's income in a state, before and after the hooks. */
export function incomeFor(scenario: Scenario, state: GameState, factionId: FactionId): IncomeBreakdown {
  const subTerritoryIds = territoriesHeldWhole(scenario, state.subTerritories, factionId).flatMap((territoryId) =>
    subTerritoriesOf(scenario, territoryId).map((sub) => sub.id)
  );
  const gross = sumResources(
    ...subTerritoryIds.flatMap((id) => {
      const site = state.subTerritories[id];
      return site === undefined ? [] : [subTerritoryYield(scenario, site)];
    })
  );
  const paid = hookedIncome({ factionId, income: gross, scenario, state });
  const cut = Object.fromEntries(Object.entries(subtractResources(gross, paid)).filter(([, value]) => value !== 0));
  const cutIds = new Set(
    state.raidCuts
      .filter((cut) => cut.turnNumber === state.turnNumber && cut.factionId === factionId)
      .map((cut) => cut.subTerritoryId)
  );
  return { cut, cutSubTerritoryIds: subTerritoryIds.filter((id) => cutIds.has(id)), gross, paid, subTerritoryIds };
}
