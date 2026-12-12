import { compareIds } from "../../engine/board";
import { hostile } from "../../engine/d20/sides";
import { upkeepProblem } from "../../engine/economy/upkeep";
import { isSeaZone, neighborsOf, requireAiProfile } from "../../engine/lookup";
import { recruitPrice } from "../../engine/manifest/effects";
import { moveRoutes } from "../../engine/movement/routes";
import { isShip } from "../../engine/movement/voyage";
import { recruitSiteProblem, recruitSlots } from "../../engine/recruitment/sites";
import { recruitableTypes, shipyards, typeLock } from "../../engine/recruitment/typeLocks";
import { canAfford, subtractResources } from "../../engine/resources";
import { onGroundBoard, requireTypeOfUnit } from "../../engine/units/lookup";
import type {
  FactionId,
  GameState,
  MoveOrder,
  RecruitOrder,
  Scenario,
  TerritoryId,
  UnitState,
  UnitTypeDefinition
} from "../../engine/types";
import type { OrderPlanner, PlanningContext } from "./planner";
import { balanceLeft, starves } from "./spending";

/**
 * The computer at sea, in a scenario with sea zones (it plans nothing, and draws nothing, in one
 * without). It reads only its own view, so a fleet it cannot see does not exist for it until it
 * shows; a move the hidden fleet blocks is refused when the turn resolves, as a human's would be.
 *
 * - Ships (`planShips`): where it holds a shipyard it keeps at least as many ships as the rival
 *   ships it sees, plus one per shipyard, raising the strongest type for its price it may.
 * - Fleets (`planSeaMoves`): each fleet (a side's ships in one place) sails where it scores best:
 *   a weaker rival fleet it can reach (to fight for the zone), rival armies at sea (to sink
 *   them), its own armies at sea with no ship beside them (to escort them), else a zone off a
 *   rival coast (to block the armies that would sail from it), else it stays.
 * - Armies: idle armies in a port put to sea where one of its fleets will stand off a rival
 *   coast; the move planner lands armies at sea like any other attack (`legalMoves`). An army
 *   at sea the move planner gave nothing to do comes home (`homeward`): it lands in a territory
 *   of its own side it can reach, else sails toward the nearest one, so none waits at sea for ever.
 * - A unit another planner already moves this turn gets no second order.
 */

/** Each own fleet: its ships, by the place they stand, in id order. */
function fleetsOf(scenario: Scenario, state: GameState, factionId: FactionId): readonly (readonly UnitState[])[] {
  const byPlace = new Map<TerritoryId, UnitState[]>();
  for (const unit of Object.values(state.units).sort((left, right) => compareIds(left.id, right.id))) {
    if (unit.factionId !== factionId || !isShip(scenario, state.raised, unit.id)) continue;
    byPlace.set(unit.territoryId, [...(byPlace.get(unit.territoryId) ?? []), unit]);
  }
  return [...byPlace.entries()].sort(([left], [right]) => compareIds(left, right)).map(([, ships]) => ships);
}

/** A group's weight at sea: its types' attack (or defence) times its men. */
function weight(scenario: Scenario, state: GameState, units: readonly UnitState[], role: "attack" | "defence"): number {
  return units.reduce((sum, unit) => sum + requireTypeOfUnit(scenario, state.raised, unit.id)[role] * unit.strength, 0);
}

/** Whether a coastal territory touching the zone is held, in a port or at all, by a side at war with the faction. */
function offRivalCoast(scenario: Scenario, state: GameState, factionId: FactionId, zoneId: TerritoryId): boolean {
  return neighborsOf(scenario, zoneId).some((neighbor) => {
    if (isSeaZone(scenario, neighbor.territoryId)) return false;
    const control = state.control[neighbor.territoryId];
    return control?.kind === "controlled" && hostile(scenario, state, factionId, control.factionId);
  });
}

/** Units of other sides at war with the faction in a zone, ships or armies. */
function rivalsIn(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  zoneId: TerritoryId,
  ships: boolean
): readonly UnitState[] {
  return Object.values(state.units).filter(
    (unit) =>
      unit.territoryId === zoneId &&
      hostile(scenario, state, factionId, unit.factionId) &&
      (ships ? isShip(scenario, state.raised, unit.id) : onGroundBoard(scenario, state.raised, unit.id))
  );
}

/** What a fleet gains by ending the turn in a zone; 0 is nothing to do there. */
function zoneScore(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  fleet: readonly UnitState[],
  zoneId: TerritoryId,
  escorted: ReadonlySet<TerritoryId>,
  armiesEnd: ReadonlySet<TerritoryId>
): number {
  const rivalFleet = rivalsIn(scenario, state, factionId, zoneId, true);
  if (rivalFleet.length > 0)
    return weight(scenario, state, fleet, "attack") > weight(scenario, state, rivalFleet, "defence") ? 4 : 0;
  if (rivalsIn(scenario, state, factionId, zoneId, false).length > 0) return 3;
  if (armiesEnd.has(zoneId) && !escorted.has(zoneId)) return 2;
  return offRivalCoast(scenario, state, factionId, zoneId) ? 1 : 0;
}

/** Fleet moves and the armies that put to sea with them. */
export const planSeaMoves: OrderPlanner<MoveOrder> = ({ factionId, planned, scenario, state }) => {
  if (scenario.seaZones.length === 0) return [];
  const orders: MoveOrder[] = [];
  const moving = new Set(planned.flatMap((order) => (order.kind === "move" ? [order.unitId] : [])));
  const home = homeward(scenario, state, factionId, moving);
  // Zones where the side's armies end the turn at sea: those staying, and those sailing there.
  const armiesEnd = new Set<TerritoryId>([
    ...Object.values(state.units)
      .filter(
        (unit) =>
          unit.factionId === factionId &&
          !moving.has(unit.id) &&
          !home.some((order) => order.unitId === unit.id) &&
          isSeaZone(scenario, unit.territoryId) &&
          onGroundBoard(scenario, state.raised, unit.id)
      )
      .map((unit) => unit.territoryId),
    ...[...planned, ...home].flatMap((order) =>
      order.kind === "move" && isSeaZone(scenario, order.to) && onGroundBoard(scenario, state.raised, order.unitId)
        ? [order.to]
        : []
    )
  ]);
  // Zones an own ship will stand in at the end of the turn.
  const escorted = new Set<TerritoryId>();
  for (const all of fleetsOf(scenario, state, factionId)) {
    const fleet = all.filter((ship) => !moving.has(ship.id));
    const [lead] = fleet;
    if (lead === undefined) continue;
    const ids = fleet.map((ship) => ship.id);
    const routes = moveRoutes(scenario, state, factionId, lead.territoryId, ids);
    const here = isSeaZone(scenario, lead.territoryId)
      ? zoneScore(scenario, state, factionId, fleet, lead.territoryId, escorted, armiesEnd)
      : 0;
    const best = [...routes.entries()]
      .filter(([to]) => isSeaZone(scenario, to))
      .map(([to, route]) => ({
        route,
        score: zoneScore(scenario, state, factionId, fleet, to, escorted, armiesEnd),
        to
      }))
      .filter((option) => option.score > here)
      .sort(
        (left, right) =>
          right.score - left.score || left.route.steps - right.route.steps || compareIds(left.to, right.to)
      )[0];
    if (best === undefined) {
      escorted.add(lead.territoryId);
      continue;
    }
    escorted.add(best.to);
    for (const ship of fleet)
      orders.push({
        factionId,
        from: ship.territoryId,
        kind: "move",
        legs: best.route.legs,
        to: best.to,
        unitId: ship.id
      });
  }
  // Idle armies in a port put to sea to stand with a fleet off a rival coast, one an army's own place.
  const launched = new Set<TerritoryId>();
  const armies = Object.values(state.units)
    .filter(
      (unit) =>
        unit.factionId === factionId &&
        !moving.has(unit.id) &&
        !unit.morale.demoralized &&
        !isSeaZone(scenario, unit.territoryId) &&
        onGroundBoard(scenario, state.raised, unit.id)
    )
    .sort((left, right) => compareIds(left.id, right.id));
  for (const army of armies) {
    if (launched.has(army.territoryId)) continue;
    // Never the last army of a place.
    const others = armies.filter((unit) => unit.territoryId === army.territoryId && unit.id !== army.id);
    if (others.length === 0) continue;
    const routes = moveRoutes(scenario, state, factionId, army.territoryId, [army.id]);
    const zone = [...routes.entries()]
      .filter(([to]) => escorted.has(to) && offRivalCoast(scenario, state, factionId, to))
      .sort(([left], [right]) => compareIds(left, right))[0];
    if (zone === undefined) continue;
    const [to, route] = zone;
    launched.add(army.territoryId);
    orders.push({ factionId, from: army.territoryId, kind: "move", legs: route.legs, to, unitId: army.id });
  }
  return [...orders, ...home];
};

/** How many zones each zone lies from a coast where the faction holds the territory (0: off one). */
function homeDistances(scenario: Scenario, state: GameState, factionId: FactionId): ReadonlyMap<TerritoryId, number> {
  const own = (id: TerritoryId): boolean => {
    const control = state.control[id];
    return control?.kind === "controlled" && control.factionId === factionId;
  };
  const distance = new Map<TerritoryId, number>();
  let frontier = scenario.seaZones
    .map((zone) => zone.id)
    .filter((id) => neighborsOf(scenario, id).some((neighbor) => own(neighbor.territoryId)));
  for (let step = 0; frontier.length > 0; step += 1) {
    for (const id of frontier) distance.set(id, step);
    frontier = [
      ...new Set(
        frontier.flatMap((id) =>
          neighborsOf(scenario, id)
            .map((neighbor) => neighbor.territoryId)
            .filter((next) => isSeaZone(scenario, next) && !distance.has(next))
        )
      )
    ].sort(compareIds);
  }
  return distance;
}

/** Armies at sea with no order: ashore in their own side's territory if they can reach one, else nearer to one. */
function homeward(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  moving: ReadonlySet<UnitState["id"]>
): readonly MoveOrder[] {
  const adrift = Object.values(state.units)
    .filter(
      (unit) =>
        unit.factionId === factionId &&
        !moving.has(unit.id) &&
        isSeaZone(scenario, unit.territoryId) &&
        onGroundBoard(scenario, state.raised, unit.id)
    )
    .sort((left, right) => compareIds(left.id, right.id));
  if (adrift.length === 0) return [];
  const distances = homeDistances(scenario, state, factionId);
  const far = (id: TerritoryId): number => distances.get(id) ?? Number.POSITIVE_INFINITY;
  return adrift.flatMap((army): MoveOrder[] => {
    const routes = [...moveRoutes(scenario, state, factionId, army.territoryId, [army.id]).entries()].sort(
      ([left, a], [right, b]) => a.steps - b.steps || compareIds(left, right)
    );
    const ashore = routes.find(([to]) => {
      const control = state.control[to];
      return !isSeaZone(scenario, to) && control?.kind === "controlled" && control.factionId === factionId;
    });
    const nearer = routes
      .filter(([to]) => isSeaZone(scenario, to) && far(to) < far(army.territoryId))
      .sort(([left], [right]) => far(left) - far(right))[0];
    const choice = ashore ?? nearer;
    if (choice === undefined) return [];
    const [to, route] = choice;
    return [{ factionId, from: army.territoryId, kind: "move", legs: route.legs, to, unitId: army.id }];
  });
}

/** The naval types the faction may raise in the territory now, the best value for its price first. */
function navalTypes(context: PlanningContext, territoryId: TerritoryId): readonly UnitTypeDefinition[] {
  const { factionId, scenario, state } = context;
  const profile = requireAiProfile(scenario, factionId);
  const price = (type: UnitTypeDefinition): number =>
    Object.values(recruitPrice(scenario, state, factionId, type.id)).reduce((sum, amount) => sum + amount, 0);
  const value = (type: UnitTypeDefinition): number => (type.attack + type.defence) / Math.max(1, price(type));
  return recruitableTypes(scenario)
    .filter(
      (type) =>
        type.kind === "naval" &&
        profile.recruits.typeWorth?.[type.id] !== 0 &&
        typeLock(scenario, state, factionId, territoryId, type).refusals.length === 0
    )
    .sort((left, right) => value(right) - value(left) || compareIds(left.id, right.id));
}

/** Ships from the faction's shipyards, while it has fewer than the rival ships it sees plus one a shipyard. */
export const planShips: OrderPlanner<RecruitOrder> = (context) => {
  const { factionId, planned, scenario, state } = context;
  if (scenario.seaZones.length === 0 || scenario.recruitment === undefined) return [];
  const yards = scenario.territories
    .map((territory) => territory.id)
    .filter(
      (id) =>
        shipyards(scenario, state, factionId, id).length > 0 &&
        recruitSiteProblem(scenario, state, factionId, id) === undefined
    );
  if (yards.length === 0) return [];
  const ships = Object.values(state.units).filter((unit) => isShip(scenario, state.raised, unit.id));
  const own = ships.filter((unit) => unit.factionId === factionId).length;
  const rival = ships.filter((unit) => hostile(scenario, state, factionId, unit.factionId)).length;
  let wanted = rival + yards.length - own;
  let balance = balanceLeft(context);
  const orders: RecruitOrder[] = [];
  for (const territoryId of yards) {
    const slots =
      recruitSlots(scenario, state, territoryId) -
      planned.filter((order) => order.kind === "recruit" && order.territoryId === territoryId).length;
    for (let slot = 0; slot < slots && wanted > 0; slot++) {
      const choice = navalTypes(context, territoryId).find((type) => {
        const order: RecruitOrder = { factionId, kind: "recruit", territoryId, unitTypeId: type.id };
        const all = [...planned, ...orders, order];
        return (
          canAfford(balance, recruitPrice(scenario, state, factionId, type.id)) &&
          upkeepProblem(scenario, state, factionId, all) === undefined &&
          !starves(context, [...planned, ...orders], order)
        );
      });
      if (choice === undefined) break;
      balance = subtractResources(balance, recruitPrice(scenario, state, factionId, choice.id));
      orders.push({ factionId, kind: "recruit", territoryId, unitTypeId: choice.id });
      wanted -= 1;
    }
  }
  return orders;
};
