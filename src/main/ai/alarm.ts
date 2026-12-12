import { citiesIn, requireTerritory, subTerritoriesOf } from "../engine/lookup";
import { conditionMet, countScope, hasGroundIn, wholeCount } from "../engine/manifest/conditions";
import { holdsWhole } from "../engine/partition/holders";
import type {
  AiProfile,
  FactionId,
  GameState,
  ManifestCondition,
  ManifestLeaf,
  Scenario,
  SubTerritoryState,
  TerritoryId,
  VictoryProgress
} from "../engine/types";
import { goalHolds, goalOf, victoryProgress } from "../engine/victory";

/** How many captures short of victory a faction is: territories, or cities, of which a territory taken often brings two. */
export function stepsShort(entry: VictoryProgress): number {
  return Math.min(
    entry.territoryThreshold - entry.territoriesControlled,
    Math.ceil((entry.cityThreshold - entry.citiesControlled) / 2)
  );
}

/** What a rival this many steps short of victory adds to the stakes of its ground, as a share of them. */
export function alarmAt(profile: AiProfile, steps: number): number {
  return Math.max(0, profile.victoryAlarm.steps - steps) * profile.victoryAlarm.perStep;
}

/** A side's standing toward its goal, as a computer player reads it. */
export interface GoalStanding {
  readonly factionId: FactionId;
  /** Whether its goal holds now. */
  readonly holds: boolean;
  /** Its share-rule counts (what a side without a goal plays for). */
  readonly progress: VictoryProgress;
  /** Captures short of the goal, at least; infinite for a goal that never ends the game. */
  readonly stepsShort: number;
}

/**
 * Captures one unmet leaf needs, at least: ground to take or to take away. A leaf one capture can
 * close (a territory, a city, an airfield, a building somewhere) counts one. Time closes a
 * `turn-at-least` by itself, so it needs none. A leaf no capture closes (a treaty, trust, an item
 * done or closed, a unit type unlocked, a passed `turn-at-most`, a side to keep alive, an enemy at
 * the seat) counts infinitely many, so the goal raises no alarm until it is met another way. The
 * choice is deliberate (chosen on review): an alarm would mark the side as pressing every turn
 * while nothing a computer takes could stop it.
 */
function leafSteps(scenario: Scenario, state: GameState, factionId: FactionId, leaf: ManifestLeaf): number {
  switch (leaf.kind) {
    case "holds-count":
      return Math.max(0, leaf.count - wholeCount(scenario, state, factionId, leaf.of));
    case "holds-territory":
    case "holds-city":
    case "holds-airfield":
    case "has-building":
      return 1;
    case "side-holds-at-most":
      return Math.max(0, wholeCount(scenario, state, leaf.faction, leaf.of) - leaf.count);
    case "side-gone":
      return scenario.territories.filter((territory) => hasGroundIn(scenario, state, leaf.faction, territory.id))
        .length;
    case "turn-at-least":
      return 0;
    default:
      return Number.POSITIVE_INFINITY;
  }
}

/** Captures an unmet condition needs, at least: an any-of needs the fewest of its leaves (infinite only when no leaf can be taken). */
function conditionSteps(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  condition: ManifestCondition
): number {
  return condition.kind === "any-of"
    ? Math.min(...condition.of.map((leaf) => leafSteps(scenario, state, factionId, leaf)))
    : leafSteps(scenario, state, factionId, condition);
}

/**
 * Every side's standing toward its goal. "Steps short" counts the captures its unmet ground
 * conditions need, at least (the largest of them, since one capture may serve several: Madrid
 * counts toward ten territories too). An unmet condition capture cannot close makes it infinite:
 * no alarm. A side without a goal is as many steps short of the share rule as before.
 */
export function goalStandings(scenario: Scenario, state: GameState): readonly GoalStanding[] {
  const progress = victoryProgress(scenario, state);
  return progress.map((entry) => {
    const goal = goalOf(scenario, entry.factionId);
    const holds = goalHolds(scenario, state, entry.factionId, progress);
    if (goal === undefined)
      return { factionId: entry.factionId, holds, progress: entry, stepsShort: stepsShort(entry) };
    // A goal that never ends the game (survive, hold out) is no race to stop: no alarm.
    if (!goal.ends) return { factionId: entry.factionId, holds, progress: entry, stepsShort: Number.POSITIVE_INFINITY };
    const unmet = goal.requires.filter((condition) => !conditionMet(scenario, state, entry.factionId, condition));
    return {
      factionId: entry.factionId,
      holds,
      progress: entry,
      stepsShort: holds
        ? 0
        : Math.max(0, ...unmet.map((condition) => conditionSteps(scenario, state, entry.factionId, condition)))
    };
  });
}

/** The board as it would be with the territories taken whole by the faction: every part and every city in them its own. */
export function withTaken(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  taken: readonly TerritoryId[]
): GameState {
  const control = { ...state.control };
  const cityControl = { ...state.cityControl };
  const subTerritories: Record<string, SubTerritoryState> = { ...state.subTerritories };
  for (const territoryId of taken) {
    control[territoryId] = { factionId, kind: "controlled" };
    for (const city of citiesIn(scenario, territoryId)) cityControl[city.id] = factionId;
    for (const sub of subTerritoriesOf(scenario, territoryId)) {
      const before = subTerritories[sub.id];
      if (before !== undefined) subTerritories[sub.id] = { ...before, holder: factionId };
    }
  }
  return { ...state, cityControl, control, subTerritories: subTerritories };
}

/**
 * Whether taking these territories whole, together, would carry the side to its goal from short of
 * it. A side without a goal: to either share threshold, counted as before.
 */
export function reachesWith(
  scenario: Scenario,
  state: GameState,
  standing: GoalStanding,
  taken: readonly TerritoryId[]
): boolean {
  if (standing.holds) return false;
  if (goalOf(scenario, standing.factionId) === undefined) {
    const entry = standing.progress;
    const territories = taken.filter(
      (id) => requireTerritory(scenario, id).countsForVictory && !holdsWhole(scenario, state, id, entry.factionId)
    ).length;
    const cities = taken
      .flatMap((id) => citiesIn(scenario, id))
      .filter((city) => city.countsForVictory && state.cityControl[city.id] !== entry.factionId).length;
    const short = (held: number, threshold: number, gain: number): boolean =>
      held < threshold && held + gain >= threshold;
    return (
      short(entry.territoriesControlled, entry.territoryThreshold, territories) ||
      short(entry.citiesControlled, entry.cityThreshold, cities)
    );
  }
  // Only ground the goal reads can change whether it holds; a side short of it stays short without any.
  const ground = goalGround(scenario, standing.factionId);
  const relevant = ground === "all" ? taken : taken.filter((id) => ground.has(id));
  // Each capture moves at most one step, so a side further short cannot get there with these.
  if (relevant.length === 0 || standing.stepsShort > relevant.length) return false;
  const after = withTaken(scenario, state, standing.factionId, relevant);
  const goal = goalOf(scenario, standing.factionId);
  return (
    goal !== undefined &&
    goal.requires.every((condition) => conditionMet(scenario, after, standing.factionId, condition))
  );
}

const groundMemo = new WeakMap<Scenario, Map<FactionId, ReadonlySet<TerritoryId> | "all">>();

/**
 * The territories whose capture can change whether the side's goal holds: those its ground
 * conditions read. "all" when a condition reads the whole map (a side alive or gone, an enemy at
 * the seat, a building anywhere). Conditions on items, unlocks, turns, treaties and trust read no ground.
 */
export function goalGround(scenario: Scenario, factionId: FactionId): ReadonlySet<TerritoryId> | "all" {
  const memo = groundMemo.get(scenario) ?? new Map<FactionId, ReadonlySet<TerritoryId> | "all">();
  groundMemo.set(scenario, memo);
  const hit = memo.get(factionId);
  if (hit !== undefined) return hit;
  const goal = goalOf(scenario, factionId);
  const leaves = (goal?.requires ?? []).flatMap((condition) =>
    condition.kind === "any-of" ? condition.of : [condition]
  );
  const ground = new Set<TerritoryId>();
  let all = false;
  for (const leaf of leaves) {
    const read = leafGround(scenario, leaf);
    if (read === "all") all = true;
    else for (const id of read) ground.add(id);
  }
  const result = all ? "all" : ground;
  memo.set(factionId, result);
  return result;
}

function leafGround(scenario: Scenario, leaf: ManifestLeaf): readonly TerritoryId[] | "all" {
  switch (leaf.kind) {
    case "holds-territory":
      return [leaf.territoryId];
    case "holds-city": {
      const city = scenario.index.cities.get(leaf.cityId);
      return city === undefined ? [] : [city.territoryId];
    }
    case "holds-airfield":
    case "has-building":
      return leaf.territoryId === undefined ? "all" : [leaf.territoryId];
    case "holds-count":
    case "side-holds-at-most":
      return countScope(scenario, leaf.of);
    case "side-alive":
    case "side-gone":
    case "enemy-next-to-seat":
      return "all";
    case "item-done":
    case "item-excluded":
    case "unlocked":
    case "turn-at-least":
    case "turn-at-most":
    case "treaty-in-force":
    case "trust-at-least":
      return [];
  }
}

/** The ground a side's goal names: territories it must hold, a city's territory, the list of a count. A share rule, or a goal that never ends the game, names none. */
export function namedGround(scenario: Scenario, factionId: FactionId): ReadonlySet<TerritoryId> {
  const named = new Set<TerritoryId>();
  const goal = goalOf(scenario, factionId);
  if (goal?.ends !== true) return named;
  const leaves = goal.requires.flatMap((condition) => (condition.kind === "any-of" ? condition.of : [condition]));
  for (const leaf of leaves) {
    if (leaf.kind === "holds-territory") named.add(leaf.territoryId);
    if (leaf.kind === "holds-city") {
      const city = scenario.index.cities.get(leaf.cityId);
      if (city !== undefined) named.add(city.territoryId);
    }
    if (leaf.kind === "holds-count" && leaf.of !== undefined)
      for (const id of countScope(scenario, leaf.of)) named.add(id);
  }
  return named;
}

/** The rivals near enough to victory that the faction spends to stop them: `victoryAlarm.spendSteps` short, or fewer. */
export function pressingRivals(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  profile: AiProfile
): ReadonlySet<FactionId> {
  return new Set(
    goalStandings(scenario, state)
      .filter((entry) => entry.factionId !== factionId && entry.stepsShort <= profile.victoryAlarm.spendSteps)
      .map((entry) => entry.factionId)
  );
}
