import { caseTurns, hasCase, holdersOf, requestCase } from "../../engine/diplomacy/consent";
import { diplomacyOf } from "../../engine/diplomacy/state";
import { atWar } from "../../engine/diplomacy/trust";
import { isSeaZone, neighborsOf, requireAiProfile } from "../../engine/lookup";
import type { FactionId, GameState, ManifestCondition, Scenario, TerritoryId } from "../../engine/types";

/**
 * A computer player's cases for war (the consent rule). It makes one case at a time, and only
 * against a side that borders it (by land, or across one sea zone) and stands in its way: a side holding ground its goal names, a
 * side its goal must keep small, or a rival. It never makes one against a fellow pact member. A
 * computer that holds back (`stance: "hold"`) begins its case only so that it is made by the turn
 * it stops holding, and one that holds until attacked never begins one: being attacked makes it.
 */

/** The territories a goal names, and the sides it must keep small. */
function goalTargets(conditions: readonly ManifestCondition[]): {
  readonly places: ReadonlySet<TerritoryId>;
  readonly sides: ReadonlySet<FactionId>;
} {
  const places = new Set<TerritoryId>();
  const sides = new Set<FactionId>();
  const leaves = conditions.flatMap((condition) => (condition.kind === "any-of" ? condition.of : [condition]));
  for (const leaf of leaves) {
    if (leaf.kind === "holds-territory") places.add(leaf.territoryId);
    if (leaf.kind === "holds-count") for (const id of leaf.of ?? []) places.add(id);
    if (leaf.kind === "side-holds-at-most" || leaf.kind === "side-gone") sides.add(leaf.faction);
    if (leaf.kind === "side-holds-at-most") for (const id of leaf.of ?? []) places.add(id);
  }
  return { places, sides };
}

/** Whether the computer may begin a case this turn, given how long it holds back. */
function readyToBegin(scenario: Scenario, state: GameState, factionId: FactionId): boolean {
  const profile = requireAiProfile(scenario, factionId);
  if (profile.stance !== "hold") return true;
  const turn = profile.holdUntil?.turn;
  return turn !== undefined && state.turnNumber + caseTurns(scenario, factionId) >= turn;
}

/** The territories beside one: its land neighbours, and the coasts across each sea zone it touches. */
function bordering(scenario: Scenario, id: TerritoryId): readonly TerritoryId[] {
  const across = new Set<TerritoryId>();
  for (const { territoryId } of neighborsOf(scenario, id)) {
    if (!isSeaZone(scenario, territoryId)) across.add(territoryId);
    else
      for (const coast of neighborsOf(scenario, territoryId))
        if (!isSeaZone(scenario, coast.territoryId) && coast.territoryId !== id) across.add(coast.territoryId);
  }
  return [...across];
}

/** The side the computer would make its case against, or none. */
export function caseTarget(scenario: Scenario, state: GameState, factionId: FactionId): FactionId | undefined {
  const settings = scenario.diplomacy;
  if (settings?.consent === undefined || !readyToBegin(scenario, state, factionId)) return undefined;
  const rules = settings.consent;
  const diplomacy = diplomacyOf(state);
  const making = (diplomacy.cases ?? []).some(
    (entry) => entry.by === factionId && entry.made < caseTurns(scenario, factionId)
  );
  const asked = (diplomacy.caseRequests ?? []).some((request) => request.by === factionId);
  if (making || asked) return undefined;
  const purse = state.treasuries[factionId] ?? {};
  if (!Object.entries(rules.cost).every(([id, amount]) => (purse[id as keyof typeof purse] ?? 0) >= amount))
    return undefined;
  const goal = scenario.victory.goals?.[factionId];
  const { places, sides } = goalTargets(goal?.requires ?? []);
  const partners = new Set(
    (diplomacy.pacts ?? []).filter((pact) => pact.members.includes(factionId)).flatMap((pact) => pact.members)
  );
  const rivals = new Set(
    settings.trust.rivals.flatMap(([a, b]) => (a === factionId ? [b] : b === factionId ? [a] : []))
  );
  const own = scenario.territories.filter((territory) => holdersOf(scenario, state, territory.id).includes(factionId));
  const score = new Map<FactionId, number>();
  for (const territory of own) {
    for (const neighbor of bordering(scenario, territory.id)) {
      for (const holder of holdersOf(scenario, state, neighbor)) {
        if (holder === factionId || partners.has(holder)) continue;
        if (atWar(diplomacy, factionId, holder) || hasCase(scenario, state, factionId, holder)) continue;
        const worth = (places.has(neighbor) ? 3 : 0) + (sides.has(holder) ? 2 : 0) + (rivals.has(holder) ? 2 : 0);
        if (worth > 0) score.set(holder, (score.get(holder) ?? 0) + worth);
      }
    }
  }
  const ranked = [...score].sort(([a, x], [b, y]) => y - x || a.localeCompare(b));
  return ranked[0]?.[0];
}

/** Queues each computer's case request, through the same command a person sends. */
export function planCases(scenario: Scenario, state: GameState, computers: readonly FactionId[]): GameState {
  if (scenario.diplomacy?.consent === undefined) return state;
  let next = state;
  for (const factionId of computers) {
    const target = caseTarget(scenario, next, factionId);
    if (target === undefined) continue;
    const queued = requestCase(scenario, next, factionId, target, false, false);
    if (queued.ok) next = queued.state;
  }
  return next;
}
