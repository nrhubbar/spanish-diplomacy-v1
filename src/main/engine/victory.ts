import { conditionMet } from "./manifest/conditions";
import type { FactionId, GameState, Goal, Scenario, VictoryCondition, VictoryProgress, VictoryResult } from "./types";

/**
 * Victory. Each side plays for a goal: its own (`victory.goals`), in the condition
 * language of Manifest requirements, or, without one, the share rule (a share of the territories or
 * of the cities that count). The game ends at the end of the first turn a goal that ends it holds,
 * or after `victory.endTurn`; then every side whose goal holds wins, and nobody may.
 */

export function victoryThresholds(scenario: Scenario): { readonly cities: number; readonly territories: number } {
  const territories = scenario.territories.filter((territory) => territory.countsForVictory).length;
  const cities = scenario.cities.filter((city) => city.countsForVictory).length;
  return {
    cities: Math.ceil(cities * scenario.victory.cityShare),
    territories: Math.ceil(territories * scenario.victory.territoryShare)
  };
}

export function victoryProgress(scenario: Scenario, state: GameState): readonly VictoryProgress[] {
  const thresholds = victoryThresholds(scenario);
  const eligibleTerritories = scenario.territories.filter((territory) => territory.countsForVictory);
  const eligibleCities = scenario.cities.filter((city) => city.countsForVictory);

  return scenario.factions.map((faction) => ({
    citiesControlled: eligibleCities.filter((city) => state.cityControl[city.id] === faction.id).length,
    cityThreshold: thresholds.cities,
    factionId: faction.id,
    territoriesControlled: eligibleTerritories.filter((territory) => {
      const control = state.control[territory.id];
      return control?.kind === "controlled" && control.factionId === faction.id;
    }).length,
    territoryThreshold: thresholds.territories
  }));
}

/** The side's own goal; undefined when the share rule is its goal. */
export function goalOf(scenario: Scenario, factionId: FactionId): Goal | undefined {
  return scenario.victory.goals?.[factionId];
}

/** Whether the goal ends the game when it holds. The share rule always does. */
export function goalEnds(scenario: Scenario, factionId: FactionId): boolean {
  return goalOf(scenario, factionId)?.ends ?? true;
}

/** The share rule: the side meets either threshold. */
export function meetsShare(entry: VictoryProgress): boolean {
  return entry.citiesControlled >= entry.cityThreshold || entry.territoriesControlled >= entry.territoryThreshold;
}

/** Whether the side's goal holds on the board: every condition of its own, or else the share rule. */
export function goalHolds(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  progress: readonly VictoryProgress[] = victoryProgress(scenario, state)
): boolean {
  const goal = goalOf(scenario, factionId);
  if (goal !== undefined)
    return goal.requires.every((condition) => conditionMet(scenario, state, factionId, condition));
  const entry = progress.find((candidate) => candidate.factionId === factionId);
  return entry !== undefined && meetsShare(entry);
}

function score(entry: VictoryProgress | undefined, condition: VictoryCondition): number {
  return entry === undefined ? 0 : condition === "cities" ? entry.citiesControlled : entry.territoriesControlled;
}

/**
 * Step 12's judgement at the end of a turn. Undefined while the game goes on. When it ends, the
 * winners are every side whose goal holds, listed by the tie-break order (the most cities first,
 * say) and then the scenario's order; none at the last turn is a draw.
 */
export function evaluateVictory(
  scenario: Scenario,
  state: GameState,
  progress: readonly VictoryProgress[] = victoryProgress(scenario, state)
): VictoryResult | undefined {
  const holding = scenario.factions
    .map((faction) => faction.id)
    .filter((factionId) => goalHolds(scenario, state, factionId, progress));
  const byGoal = holding.some((factionId) => goalEnds(scenario, factionId));
  const { endTurn, tieBreak } = scenario.victory;
  if (!byGoal && (endTurn === undefined || state.turnNumber < endTurn)) return undefined;
  const entryOf = (factionId: FactionId): VictoryProgress | undefined =>
    progress.find((entry) => entry.factionId === factionId);
  const order = (a: FactionId, b: FactionId): number => {
    for (const condition of tieBreak) {
      const difference = score(entryOf(b), condition) - score(entryOf(a), condition);
      if (difference !== 0) return difference;
    }
    return 0;
  };
  return { ended: byGoal ? "goal" : "end-turn", factionIds: [...holding].sort(order) };
}
