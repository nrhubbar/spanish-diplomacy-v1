import { hasMilitaryAccess, hostile } from "../d20/sides";
import { isSeaZone, neighborsOf, subTerritoriesOf } from "../lookup";
import type {
  FactionId,
  GameState,
  MoveLeg,
  MovementRefusal,
  Scenario,
  SubTerritoryId,
  TerritoryId,
  UnitId
} from "../types";
import type { UnreachableCode } from "../network/reach";
import { findTypeOfUnit } from "../units/lookup";
import { connectionBetween, departurePort, seaClosed } from "./network";
import type { MoveRoute, RouteCheck } from "./routes";
import { seaSight } from "../sea/sight";

/**
 * Sea zones: ships and armies at sea (the sea rules of the scenario's `seaZones`).
 *
 * - A voyage is sea legs through zones. It starts in a coastal territory, out of a port the
 *   side holds there (a ship also from an ally's port), or in a zone; each leg enters a zone, and
 *   a ship's last leg may put into a port of its own side's or of a side that grants it Military
 *   Access. An army at sea goes ashore only by the one-leg landing from its zone (`routes.ts`).
 * - Each leg is one move: an army makes `movement.armyAtSea` a turn, a ship its type's
 *   `seaMoves`, a group the slowest of them. The loader requires both wherever there are zones.
 * - A voyage never passes a zone holding a fleet of a side at war with the mover (the fleet
 *   blocks it), and an army never enters one at all: only ships go in to fight it. A fleet the
 *   mover can see (`seaSight`) refuses the order; one it cannot see holds the move back when the
 *   turn resolves (`fleetBlocks`), so the units stay where they were, as a human planning on
 *   their own view would expect.
 * - A voyage passes nowhere an enemy could stop it (its `transit` is empty).
 */

/** Whether the unit is a ship. */
export function isShip(scenario: Scenario, raised: GameState["raised"], unitId: UnitId): boolean {
  return findTypeOfUnit(scenario, raised, unitId)?.kind === "naval";
}

/** Whether any of the units is a ship. */
export function anyShip(scenario: Scenario, state: GameState, unitIds: readonly UnitId[] | undefined): boolean {
  return scenario.seaZones.length > 0 && (unitIds ?? []).some((id) => isShip(scenario, state.raised, id));
}

/** Legs a group makes at sea a turn: its slowest member's (a ship's `seaMoves`, an army's `movement.armyAtSea`). */
export function seaAllowance(scenario: Scenario, state: GameState, unitIds: readonly UnitId[] | undefined): number {
  // Without sea zones nothing goes to sea, and the scenario need not say: no moves then.
  const army = scenario.movement?.armyAtSea ?? 0;
  const speeds = (unitIds ?? []).map((id) => {
    const type = findTypeOfUnit(scenario, state.raised, id);
    return type?.kind === "naval" ? (type.seaMoves ?? 0) : army;
  });
  return speeds.length === 0 ? army : Math.min(...speeds);
}

/** Whether a fleet of a side at war with `factionId` stands in the zone. */
export function hostileFleetIn(
  scenario: Scenario,
  state: Pick<GameState, "diplomacy" | "raised" | "units">,
  factionId: FactionId,
  zoneId: TerritoryId
): boolean {
  return Object.values(state.units).some(
    (unit) =>
      unit.territoryId === zoneId &&
      isShip(scenario, state.raised, unit.id) &&
      hostile(scenario, state, unit.factionId, factionId)
  );
}

/**
 * The port a ship of `factionId` may use in a coastal territory, reached from `zoneId`: the
 * connection's coast (or any port when it names none) with a port of level 1 or more, held by the
 * side itself or by a side that grants it Military Access.
 */
export function shipPort(
  scenario: Scenario,
  state: Pick<GameState, "diplomacy" | "subTerritories" | "turnNumber">,
  factionId: FactionId,
  territoryId: TerritoryId,
  zoneId?: TerritoryId
): SubTerritoryId | undefined {
  const coast = zoneId === undefined ? undefined : connectionBetween(scenario, territoryId, zoneId, "sea")?.coast;
  const candidates = coast === undefined ? subTerritoriesOf(scenario, territoryId).map((sub) => sub.id) : [coast];
  return candidates.find((id) => {
    const sub = state.subTerritories[id];
    if (sub === undefined || sub.port <= 0) return false;
    return sub.holder === factionId || hasMilitaryAccess(state, sub.holder, factionId);
  });
}

type Refusal = Extract<RouteCheck, { readonly ok: false }>;

function refuse(code: UnreachableCode, refusal: MovementRefusal): Refusal {
  return { code, ok: false, refusal };
}

const sights = new WeakMap<GameState, Map<FactionId, ReadonlySet<TerritoryId>>>();

/** The zones the side sees on this board, worked out once per board (the route search asks often). */
function sightOf(scenario: Scenario, state: GameState, factionId: FactionId): ReadonlySet<TerritoryId> {
  const known = sights.get(state) ?? new Map<FactionId, ReadonlySet<TerritoryId>>();
  sights.set(state, known);
  const found = known.get(factionId) ?? seaSight(scenario, state, factionId);
  known.set(factionId, found);
  return found;
}

/**
 * Whether a fleet the mover could not see blocks a voyage: one at war with it in a zone the
 * voyage passes, or in the zone it ends in when an army goes. The move is held back.
 */
export function fleetBlocks(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  route: MoveRoute,
  unitIds: readonly UnitId[]
): boolean {
  if (route.shape !== "voyage") return false;
  const ships = unitIds.every((id) => isShip(scenario, state.raised, id));
  return route.legs.some(
    (leg, index) =>
      isSeaZone(scenario, leg.to) &&
      (index < route.legs.length - 1 || !ships) &&
      hostileFleetIn(scenario, state, factionId, leg.to)
  );
}

/** Whether the legs make a voyage for the units (see the file comment), and the route it is. */
export function voyageRoute(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  from: TerritoryId,
  legs: readonly MoveLeg[],
  unitIds: readonly UnitId[] | undefined
): RouteCheck {
  const ships = (unitIds ?? []).length > 0 && (unitIds ?? []).every((id) => isShip(scenario, state.raised, id));
  const visited = new Set<TerritoryId>([from]);
  let at = from;
  for (const [index, leg] of legs.entries()) {
    const final = index === legs.length - 1;
    if (leg.kind !== "sea" || connectionBetween(scenario, at, leg.to, "sea") === undefined)
      return refuse("not-connected", { code: "not-connected" });
    if (visited.has(leg.to)) return refuse("not-connected", { code: "route-repeats-territory" });
    if (seaClosed(scenario, state, at, leg.to)) return refuse("sea-closed", { code: "sea-closed" });
    const refused = isSeaZone(scenario, leg.to)
      ? zoneLeg(scenario, state, factionId, leg.to, final, ships)
      : portLeg(scenario, state, factionId, at, leg.to, final, ships);
    if (refused !== undefined) return refused;
    if (index === 0 && !isSeaZone(scenario, from)) {
      const port = ships
        ? shipPort(scenario, state, factionId, from, leg.to)
        : departurePort(scenario, state, factionId, from, leg.to)?.subTerritoryId;
      if (port === undefined) return refuse("no-port", { code: "lane-port-not-held" });
    }
    visited.add(leg.to);
    at = leg.to;
  }
  const last = legs[legs.length - 1];
  if (last === undefined) return refuse("not-connected", { code: "route-shape" });
  const route: MoveRoute = {
    cost: legs.length,
    from,
    legs,
    mode: "sea",
    path: [],
    rough: [],
    shape: "voyage",
    staging: legs.length > 1 ? (legs[legs.length - 2]?.to ?? from) : from,
    steps: legs.length,
    to: last.to,
    transit: []
  };
  return { ok: true, route };
}

/** A leg into a zone: past a hostile fleet no voyage goes, and into one no army. */
function zoneLeg(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  zoneId: TerritoryId,
  final: boolean,
  ships: boolean
): Refusal | undefined {
  // Only a fleet the side can see refuses the order; one it cannot see holds it back at resolution.
  if (!sightOf(scenario, state, factionId).has(zoneId) || !hostileFleetIn(scenario, state, factionId, zoneId))
    return undefined;
  if (!final) return refuse("enemy-ground", { code: "hostile-fleet-on-the-way" });
  return ships ? undefined : refuse("enemy-ground", { code: "hostile-fleet-in-zone" });
}

/** A leg into a coastal territory: only a ship's last, into a port it may use. */
function portLeg(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  from: TerritoryId,
  to: TerritoryId,
  final: boolean,
  ships: boolean
): Refusal | undefined {
  if (!ships || !final) return refuse("not-connected", { code: "route-shape" });
  if (!isSeaZone(scenario, from)) return refuse("not-connected", { code: "route-shape" });
  return shipPort(scenario, state, factionId, to, from) === undefined
    ? refuse("no-port", { code: "ship-needs-port" })
    : undefined;
}

/**
 * The voyages to offer from a place, each the shortest (first found, in neighbour order) to its
 * end: every zone within `allowance` legs and, for ships, every coastal territory one leg on.
 */
export function voyages(
  scenario: Scenario,
  from: TerritoryId,
  allowance: number,
  ships: boolean
): readonly (readonly MoveLeg[])[] {
  if (scenario.seaZones.length === 0) return [];
  const found: MoveLeg[][] = [];
  const seen = new Set<TerritoryId>([from]);
  let frontier: { readonly at: TerritoryId; readonly legs: readonly MoveLeg[] }[] = [{ at: from, legs: [] }];
  for (let depth = 1; depth <= allowance && frontier.length > 0; depth++) {
    const next: typeof frontier = [];
    for (const { at, legs } of frontier) {
      for (const neighbor of neighborsOf(scenario, at)) {
        if (neighbor.kind !== "sea" || seen.has(neighbor.territoryId)) continue;
        const zone = isSeaZone(scenario, neighbor.territoryId);
        // Out of a land territory only into a zone; out of a zone ashore only as a ship's last leg.
        if (!zone && (!ships || !isSeaZone(scenario, at))) continue;
        const path = [...legs, { kind: "sea" as const, to: neighbor.territoryId }];
        seen.add(neighbor.territoryId);
        found.push(path);
        if (zone) next.push({ at: neighbor.territoryId, legs: path });
      }
    }
    frontier = next;
  }
  return found;
}
