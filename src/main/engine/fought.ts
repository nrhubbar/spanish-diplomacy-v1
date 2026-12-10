import type { FactionId, GameState, Scenario, TurnOutcome } from "./types";

/**
 * Who has fought whom: every pair of sides with armies on opposite sides of a resolved battle,
 * each pair once, in scenario order. Public, like the reports of the battles. Read by Manifest
 * setback items, which open only against a hostile side.
 */
export function foughtAfter(
  scenario: Scenario,
  start: Pick<GameState, "fought">,
  outcomes: readonly TurnOutcome[]
): Pick<GameState, "fought"> {
  const order = (id: FactionId): number => scenario.factions.findIndex((faction) => faction.id === id);
  const key = (pair: readonly [FactionId, FactionId]): string => `${pair[0]}|${pair[1]}`;
  const pairs = new Map<string, readonly [FactionId, FactionId]>((start.fought ?? []).map((pair) => [key(pair), pair]));
  for (const outcome of outcomes) {
    if (outcome.kind !== "battle") continue;
    for (const attacker of new Set(outcome.attacker.armies.map((army) => army.factionId))) {
      for (const defender of new Set(outcome.defender.armies.map((army) => army.factionId))) {
        if (attacker === defender) continue;
        const pair: readonly [FactionId, FactionId] =
          order(attacker) <= order(defender) ? [attacker, defender] : [defender, attacker];
        pairs.set(key(pair), pair);
      }
    }
  }
  return pairs.size === 0 ? {} : { fought: [...pairs.values()] };
}

/** Whether the two sides have fought each other, either way. */
export function haveFought(state: Pick<GameState, "fought">, a: FactionId, b: FactionId): boolean {
  return (state.fought ?? []).some(([x, y]) => (x === a && y === b) || (x === b && y === a));
}
