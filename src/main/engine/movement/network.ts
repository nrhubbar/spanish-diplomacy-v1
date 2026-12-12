import { findTypeOfUnit, onGroundBoard } from "../units/lookup";
import { passageOpen } from "../diplomacy/passage";
import { capitalOf, isSeaZone, neighborsOf, requireBuilding, subTerritoriesOf } from "../lookup";
import { linksOf, railOn, railRank, territoryOfSub } from "../network/links";
import { holdsWhole as partitionHoldsWhole } from "../partition/holders";
import { isSeaRouteClosed } from "../weather";
import {
  type ConnectionDefinition,
  type FactionId,
  type GameState,
  railLevels,
  type Scenario,
  type SubTerritoryId,
  type TerritoryId,
  type UnitId
} from "../types";

/**
 * The ground a move crosses: which territories a faction holds whole, its rail
 * network and its ports. Every answer reads the given state, so rail and port levels and holders
 * built or taken in play count at once.
 */

/** A ground unit (an army), as the ground rules and the computer player's ground view see the board. */
function isArmyUnit(scenario: Scenario, state: GameState, unitId: UnitId): boolean {
  return (findTypeOfUnit(scenario, state.raised, unitId)?.kind ?? "ground") === "ground";
}

/** The holder of a sub-territory in the given state. */
function holderOf(state: GameState, subTerritoryId: SubTerritoryId): FactionId | undefined {
  return state.subTerritories[subTerritoryId]?.holder;
}

/** The faction holds every sub-territory of the territory. */
export function holdsWhole(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  territoryId: TerritoryId
): boolean {
  return partitionHoldsWhole(scenario, state, territoryId, factionId);
}

/** Another faction has an army in the territory: ground units and generals; aircraft never hold or contest ground. */
export function enemyArmyIn(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  territoryId: TerritoryId
): boolean {
  return Object.values(state.units).some(
    (unit) =>
      unit.territoryId === territoryId && unit.factionId !== factionId && onGroundBoard(scenario, state.raised, unit.id)
  );
}

/** Friendly ground a move may pass through, or a rail ride end in: held whole, with no other faction's army. */
export function isFriendlyGround(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  territoryId: TerritoryId
): boolean {
  // A treaty's passage opens the grantor's ground to the grantee's marches (`engine/diplomacy/passage.ts`).
  return (
    (holdsWhole(scenario, state, factionId, territoryId) && !enemyArmyIn(scenario, state, factionId, territoryId)) ||
    passageOpen(scenario, state, factionId, territoryId)
  );
}

/** The connection between two territories of the given kind, if any. */
export function connectionBetween(
  scenario: Scenario,
  from: TerritoryId,
  to: TerritoryId,
  kind?: "land" | "sea"
): ConnectionDefinition | undefined {
  return scenario.connections.find(
    (connection) =>
      (kind === undefined || connection.kind === kind) &&
      ((connection.between[0] === from && connection.between[1] === to) ||
        (connection.between[0] === to && connection.between[1] === from))
  );
}

/** The sub-territory a step from `from` into `to` enters. */
export function entrySubTerritory(
  scenario: Scenario,
  from: TerritoryId,
  to: TerritoryId,
  kind?: "land" | "sea"
): SubTerritoryId | undefined {
  const connection = connectionBetween(scenario, from, to, kind);
  if (connection?.entry === undefined) return undefined;
  return connection.between[0] === to ? connection.entry[0] : connection.entry[1];
}

export function landNeighbors(scenario: Scenario, territoryId: TerritoryId): readonly TerritoryId[] {
  return neighborsOf(scenario, territoryId)
    .filter((neighbor) => neighbor.kind === "land")
    .map((neighbor) => neighbor.territoryId);
}

/* ---------------------------------------------------------------- rail */

/** A station's level now: it sets its rail capacity, lowered by damage and raised by repairs, never above its best link. */
function railLevel(state: GameState, subTerritoryId: SubTerritoryId): number {
  return state.subTerritories[subTerritoryId]?.rail ?? 0;
}

/**
 * Units that may board at a capital per turn: the scenario's `unitsPerLevel` for each of
 * its station's levels, plus each building's `rail-capacity`. A closed station, or a scenario with
 * no rail rules, boards none.
 */
export function railCapacity(scenario: Scenario, state: GameState, capital: SubTerritoryId): number {
  const sub = state.subTerritories[capital];
  const rail = scenario.linkModifiers.rail;
  if (sub === undefined || sub.rail <= 0 || rail === undefined) return 0;
  const extra = sub.buildings.reduce(
    (sum, buildingId) =>
      sum +
      requireBuilding(scenario, buildingId).effects.reduce(
        (inner, effect) => inner + (effect.kind === "rail-capacity" ? effect.units : 0),
        0
      ),
    0
  );
  return sub.rail * rail.unitsPerLevel + extra;
}

/**
 * The places an army takes on a train: one for each of its ground units, trucks and cavalry
 * included. Generals ride with their army and aircraft never march, so neither takes one.
 */
export function railPlaces(scenario: Scenario, state: GameState, unitIds: readonly UnitId[]): number {
  return unitIds.filter((unitId) => isArmyUnit(scenario, state, unitId)).length;
}

/** One rail ride from a territory's capital to another's. */
export interface RailRide {
  /** The boarding capital. */
  readonly boarding: SubTerritoryId;
  /** Territory borders the ride crosses; at most `range`. */
  readonly crossings: number;
  readonly end: TerritoryId;
  /** The weakest rail link on the route, which sets the range: 1 single, 2 main (`railRank`). */
  readonly level: number;
  readonly range: number;
  /** Every station from the boarding capital to the end capital, in order. */
  readonly stations: readonly SubTerritoryId[];
  readonly start: TerritoryId;
  /** Territories the ride passes through between its start and its end, in order. */
  readonly through: readonly TerritoryId[];
}

/**
 * Every territory an army in `from` can reach by rail this turn. It boards at
 * `from`'s capital, rides along rail links through stations its faction holds (a station
 * wrecked to level 0 is closed), in territories where no other faction's army stands (contested ground with no enemy army may be passed), and leaves the train at another
 * territory's capital in friendly ground. The weakest link on the route sets the range in
 * territory borders crossed (the scenario's `rail.rangeByLevel`). For each level from main down,
 * a search over the links with at least that level finds the routes it allows; the first level
 * that reaches a territory gives its ride, so a ride always uses the best line.
 */
export function railReach(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  from: TerritoryId
): ReadonlyMap<TerritoryId, RailRide> {
  return railSearch(scenario, state, factionId, from).rides;
}

interface RailSearch {
  readonly rides: ReadonlyMap<TerritoryId, RailRide>;
  /** Every station the search reached within range, at any level: the network the army can ride. */
  readonly stations: ReadonlySet<SubTerritoryId>;
}

// States are never changed in place, so a search is remembered per state, scenario and start.
const reachMemo = new WeakMap<GameState, WeakMap<Scenario, Map<string, RailSearch>>>();

function railSearch(scenario: Scenario, state: GameState, factionId: FactionId, from: TerritoryId): RailSearch {
  const byState = reachMemo.get(state) ?? new WeakMap<Scenario, Map<string, RailSearch>>();
  reachMemo.set(state, byState);
  const byKey = byState.get(scenario) ?? new Map<string, RailSearch>();
  byState.set(scenario, byKey);
  const key = `${factionId}|${from}`;
  const known = byKey.get(key);
  if (known !== undefined) return known;
  const search = computeRailReach(scenario, state, factionId, from);
  byKey.set(key, search);
  return search;
}

function computeRailReach(scenario: Scenario, state: GameState, factionId: FactionId, from: TerritoryId): RailSearch {
  const rides = new Map<TerritoryId, RailRide>();
  const reached = new Set<SubTerritoryId>();
  const boarding = capitalOf(scenario, from);
  const ranges = scenario.linkModifiers.rail?.rangeByLevel;
  if (
    boarding === undefined ||
    ranges === undefined ||
    holderOf(state, boarding) !== factionId ||
    railLevel(state, boarding) <= 0
  )
    return { rides, stations: reached };
  // A train runs only through territories where no other faction's army (ground
  // units; aircraft at their bases and generals are not armies) stands at the start of the turn.
  const blocked = new Set<TerritoryId>();
  for (const unit of Object.values(state.units)) {
    if (unit.factionId !== factionId && unit.territoryId !== from && isArmyUnit(scenario, state, unit.id))
      blocked.add(unit.territoryId);
  }
  const station = (id: SubTerritoryId): boolean => {
    const territoryId = territoryOfSub(scenario, id);
    return (
      holderOf(state, id) === factionId &&
      railLevel(state, id) > 0 &&
      (territoryId === undefined || !blocked.has(territoryId))
    );
  };
  for (const level of [...railLevels].reverse()) {
    const rank = railRank(level);
    const range = ranges[level];
    // 0-1 breadth-first search: crossing a territory border costs 1, a station inside one costs 0.
    const distance = new Map<SubTerritoryId, number>([[boarding, 0]]);
    const previous = new Map<SubTerritoryId, SubTerritoryId>();
    const queue: SubTerritoryId[] = [boarding];
    while (queue.length > 0) {
      const current = queue.shift() as SubTerritoryId;
      const here = distance.get(current) ?? 0;
      for (const { link, to: next } of linksOf(scenario, current)) {
        if (railRank(railOn(state, link)) < rank || !station(next)) continue;
        const cost = here + (territoryOfSub(scenario, next) === territoryOfSub(scenario, current) ? 0 : 1);
        if (cost > range || cost >= (distance.get(next) ?? Number.POSITIVE_INFINITY)) continue;
        distance.set(next, cost);
        previous.set(next, current);
        if (cost === here) queue.unshift(next);
        else queue.push(next);
      }
    }
    if (distance.size > 1) for (const reachedStation of distance.keys()) reached.add(reachedStation);
    for (const territory of scenario.territories) {
      const end = territory.id;
      const capital = territory.capitalSubTerritoryId;
      if (end === from || rides.has(end) || capital === undefined) continue;
      const crossings = distance.get(capital);
      if (crossings === undefined || !isFriendlyGround(scenario, state, factionId, end)) continue;
      const stations: SubTerritoryId[] = [capital];
      for (let at = previous.get(capital); at !== undefined; at = previous.get(at)) stations.unshift(at);
      const through: TerritoryId[] = [];
      for (const each of stations) {
        const territoryId = territoryOfSub(scenario, each);
        if (territoryId !== undefined && territoryId !== from && territoryId !== end && !through.includes(territoryId))
          through.push(territoryId);
      }
      rides.set(end, { boarding, crossings, end, level: rank, range, start: from, stations, through });
    }
  }
  return { rides, stations: reached };
}

/** Every link with a railway now, with its level (1 single, 2 main), in link order; a line with a wrecked station at either end is closed and left out. */
export function railLinks(
  scenario: Scenario,
  state: GameState
): readonly { readonly a: SubTerritoryId; readonly b: SubTerritoryId; readonly level: number }[] {
  return scenario.links.flatMap((link) => {
    const level = railRank(railOn(state, link));
    return level > 0 && railLevel(state, link.a) > 0 && railLevel(state, link.b) > 0
      ? [{ a: link.a, b: link.b, level }]
      : [];
  });
}

/** The sub-territories an army in `from` can ride through this turn: every station its rail search reaches within range. */
export function rideableNetwork(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  from: TerritoryId
): ReadonlySet<SubTerritoryId> {
  return railSearch(scenario, state, factionId, from).stations;
}

/* ---------------------------------------------------------------- sea */

/** The faction's best port in a territory: the highest level among the sub-territories it holds (for connections that name no ports). */
function friendlyPort(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  territoryId: TerritoryId
): { readonly level: number; readonly subTerritoryId: SubTerritoryId } | undefined {
  let best: { readonly level: number; readonly subTerritoryId: SubTerritoryId } | undefined;
  for (const { id } of subTerritoriesOf(scenario, territoryId)) {
    const sub = state.subTerritories[id];
    if (sub === undefined || sub.holder !== factionId || sub.port <= 0) continue;
    if (best === undefined || sub.port > best.level) best = { level: sub.port, subTerritoryId: id };
  }
  return best;
}

/** Armies a friendly port lands per turn. */
export function portLandings(scenario: Scenario, level: number): number {
  return level * (scenario.movement?.landingsPerPortLevel ?? 1);
}

/** The sea between two territories is closed this turn (winter Rain on a touching coastal zone). */
export function seaClosed(scenario: Scenario, state: GameState, from: TerritoryId, to: TerritoryId): boolean {
  return isSeaRouteClosed(scenario, state, from, to);
}

/**
 * The port a sea connection names at one end, its `entry` sub-territory there.
 * Undefined when the connection names no entry (the faction's best port at that end serves then).
 */
export function seaEndPort(
  scenario: Scenario,
  from: TerritoryId,
  to: TerritoryId,
  end: TerritoryId
): SubTerritoryId | undefined {
  // A connection to a sea zone names its coast, the sub-territory of the land end.
  const coast = connectionBetween(scenario, from, to, "sea")?.coast;
  if (coast !== undefined) return isSeaZone(scenario, end) ? undefined : coast;
  return end === to ? entrySubTerritory(scenario, from, to, "sea") : entrySubTerritory(scenario, to, from, "sea");
}

function heldPort(
  state: GameState,
  factionId: FactionId,
  subTerritoryId: SubTerritoryId
): { readonly level: number; readonly subTerritoryId: SubTerritoryId } | undefined {
  const sub = state.subTerritories[subTerritoryId];
  return sub !== undefined && sub.holder === factionId && sub.port > 0
    ? { level: sub.port, subTerritoryId }
    : undefined;
}

/**
 * The port a sea leg from `from` to `to` sails from: the connection's port at the
 * origin end, which the faction must hold. A connection without an `entry` pair sails from the
 * faction's best port in the origin.
 */
export function departurePort(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  from: TerritoryId,
  to: TerritoryId
): { readonly level: number; readonly subTerritoryId: SubTerritoryId } | undefined {
  const named = seaEndPort(scenario, from, to, from);
  return named === undefined ? friendlyPort(scenario, state, factionId, from) : heldPort(state, factionId, named);
}

/**
 * How a sea leg from `from` lands in `to`: in the connection's port at that end
 * when the faction holds it (a port landing), otherwise as an amphibious assault on it. A
 * connection without an `entry` pair lands in the faction's best port there, if any.
 */
export function landingAt(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  from: TerritoryId,
  to: TerritoryId
):
  | { readonly kind: "port"; readonly level: number; readonly subTerritoryId: SubTerritoryId }
  | { readonly kind: "amphibious" } {
  const named = seaEndPort(scenario, from, to, to);
  const port = named === undefined ? friendlyPort(scenario, state, factionId, to) : heldPort(state, factionId, named);
  return port === undefined ? { kind: "amphibious" } : { kind: "port", ...port };
}

/** A key for an undirected connection. */
export function connectionKey(a: TerritoryId, b: TerritoryId): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}
