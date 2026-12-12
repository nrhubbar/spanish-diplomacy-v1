import { isSeaZone, neighborsOf } from "../lookup";
import type { FactionId, GameState, Order, Scenario, TerritoryId, TurnOutcome, UnitId } from "../types";

/**
 * What a side sees at sea. Every sea zone is hidden except those where the side has a unit, and
 * those touching a coastal territory where it has a unit or holds a sub-territory. Units in a zone
 * the viewer does not see are left out of its view, and so are the moves and battles there of
 * other sides. With no viewer (the board and report several local players share) every zone is
 * seen, as every army on land is: the sea keeps no more from them than the land does. Land stays
 * public as before.
 */
export function seaSight(
  scenario: Scenario,
  state: GameState,
  viewer: FactionId | undefined
): ReadonlySet<TerritoryId> {
  if (viewer === undefined) return new Set(scenario.seaZones.map((zone) => zone.id));
  const seen = new Set<TerritoryId>();
  if (scenario.seaZones.length === 0) return seen;
  const watch = (place: TerritoryId): void => {
    if (isSeaZone(scenario, place)) {
      seen.add(place);
      return;
    }
    for (const neighbor of neighborsOf(scenario, place))
      if (isSeaZone(scenario, neighbor.territoryId)) seen.add(neighbor.territoryId);
  };
  for (const unit of Object.values(state.units)) if (unit.factionId === viewer) watch(unit.territoryId);
  for (const sub of scenario.subTerritories)
    if (state.subTerritories[sub.id]?.holder === viewer) watch(sub.territoryId);
  return seen;
}

/**
 * The sea zones an order or outcome tells of, with the sides it belongs to (who always see it):
 * the places it names, and where the units it names stand on the board it is read against.
 */
function seaPlaces(
  scenario: Scenario,
  state: GameState,
  item: Order | TurnOutcome
): { readonly factionIds: readonly FactionId[]; readonly zones: readonly TerritoryId[] } | undefined {
  const places: TerritoryId[] = [];
  const factionIds: FactionId[] = [];
  const record = item as unknown as Record<string, unknown>;
  const order = (record["order"] ?? (item.kind === "move" ? item : undefined)) as Order | undefined;
  if (order?.kind === "move") {
    places.push(order.from, order.to, ...(order.legs ?? []).map((leg) => leg.to));
    factionIds.push(order.factionId);
  }
  for (const key of ["from", "to", "stoppedAt", "territoryId"] as const) {
    const value = record[key];
    if (typeof value === "string") places.push(value as TerritoryId);
  }
  const unitIds = [record["unitId"], ...(Array.isArray(record["unitIds"]) ? (record["unitIds"] as unknown[]) : [])];
  for (const id of unitIds) {
    const unit = typeof id === "string" ? state.units[id as UnitId] : undefined;
    if (unit === undefined) continue;
    places.push(unit.territoryId);
    factionIds.push(unit.factionId);
  }
  if (typeof record["factionId"] === "string") factionIds.push(record["factionId"] as FactionId);
  if (item.kind === "battle") {
    if (item.site.kind !== "meeting") places.push(item.site.territoryId);
    factionIds.push(item.attackerFactionId, ...item.defender.armies.map((army) => army.factionId));
  }
  const zones = places.filter((place) => isSeaZone(scenario, place));
  return zones.length === 0 ? undefined : { factionIds, zones };
}

/**
 * Whether the viewer may read an order or outcome at sea: its own, or one whose every zone it sees.
 * One that also names a zone out of sight (a fleet sailing on beyond the viewer's coast) is hidden
 * whole, so nothing tells where it went: the viewer only sees it gone. Land is not judged here.
 */
export function seenAtSea(
  scenario: Scenario,
  state: GameState,
  item: Order | TurnOutcome,
  viewer: FactionId | undefined,
  sight: ReadonlySet<TerritoryId>
): boolean {
  if (scenario.seaZones.length === 0) return true;
  const sea = seaPlaces(scenario, state, item);
  if (sea === undefined) return true;
  if (viewer !== undefined && sea.factionIds.includes(viewer)) return true;
  return sea.zones.every((zone) => sight.has(zone));
}
