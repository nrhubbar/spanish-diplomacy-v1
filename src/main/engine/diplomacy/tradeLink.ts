import { holdsWhole } from "../partition/holders";
import type { FactionId, GameState, Scenario, TerritoryId } from "../types";
import { neighborsOf } from "../lookup";

const heldCache = new WeakMap<GameState, Map<FactionId, ReadonlySet<TerritoryId>>>();

/** Territories a faction holds whole, worked out once for each faction on a board. */
function heldTerritories(scenario: Scenario, state: GameState, factionId: FactionId): ReadonlySet<TerritoryId> {
  const byFaction = heldCache.get(state) ?? new Map<FactionId, ReadonlySet<TerritoryId>>();
  heldCache.set(state, byFaction);
  const known = byFaction.get(factionId);
  if (known !== undefined) return known;
  const held = new Set(
    scenario.territories
      .filter((territory) => holdsWhole(scenario, state, territory.id, factionId))
      .map((territory) => territory.id)
  );
  byFaction.set(factionId, held);
  return held;
}

/** Both hold a port: a sub-territory with a port each. */
function bothHoldPorts(state: GameState, a: FactionId, b: FactionId): boolean {
  const ports = Object.values(state.subTerritories).filter((site) => site.port > 0);
  return ports.some((site) => site.holder === a) && ports.some((site) => site.holder === b);
}

/**
 * Whether two sides are linked for a trade agreement: under `any` always, under `border-or-port`
 * when they share a land border (each holds whole a territory that touches one of the other's)
 * or both hold a port. Read from the board as it stands.
 */
export function tradeLinked(scenario: Scenario, state: GameState, a: FactionId, b: FactionId): boolean {
  const rule = scenario.diplomacy?.trade.link ?? "any";
  if (rule === "any") return true;
  if (bothHoldPorts(state, a, b)) return true;
  const mine = heldTerritories(scenario, state, a);
  const theirs = heldTerritories(scenario, state, b);
  return [...mine].some((territoryId) =>
    neighborsOf(scenario, territoryId).some((neighbor) => neighbor.kind === "land" && theirs.has(neighbor.territoryId))
  );
}
