import { onGroundBoard } from "../units/lookup";
import { placeAt, replaceArmies, requireArmy } from "../board";
import { classifyMoves } from "../orders";
import type { Phase } from "../phases/draft";
import type {
  FactionId,
  GameState,
  HeldBackCause,
  MoveHeldBackOutcome,
  MoveInterceptedOutcome,
  MoveLeg,
  MoveOrder,
  MoveTransitOutcome,
  Scenario,
  SubTerritoryId,
  SystemOutcome,
  TerritoryId,
  UnitId
} from "../types";
import { hasFighter } from "../units/fighting";
import { armyAllowance, transportOf } from "./allowance";
import { fleetBlocks, isShip } from "./voyage";
import { portLandings, railPlaces } from "./network";
import {
  armyKey,
  describeRoute,
  legsOf,
  type MoveRoute,
  railShortage,
  type RouteCheck,
  routeClaims,
  routeFits
} from "./routes";

/** The movement area's turn-only data (`TurnScratch.movement`). */
export interface MovementScratch {
  /** Each moving unit's route, as checked at reveal. */
  readonly routes: ReadonlyMap<UnitId, MoveRoute>;
  /** Each moving unit's order as submitted, before transit shortened it to its last step. */
  readonly submitted: ReadonlyMap<UnitId, MoveOrder>;
}

export interface Army {
  readonly key: string;
  readonly orders: readonly [MoveOrder, ...MoveOrder[]];
}

/** The valid moves grouped into armies, in the order their first unit was ordered. */
export function armiesOf(scenarioKey: (order: MoveOrder) => string, orders: readonly MoveOrder[]): readonly Army[] {
  const groups = new Map<string, [MoveOrder, ...MoveOrder[]]>();
  for (const order of orders) {
    const key = scenarioKey(order);
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [order]);
    else group.push(order);
  }
  return [...groups].map(([key, group]) => ({ key, orders: group }));
}

/** The route an army's orders take from the start-of-turn state, as checked at reveal. */
export function armyRoute(
  scenario: Scenario,
  state: GameState,
  orders: readonly [MoveOrder, ...MoveOrder[]]
): RouteCheck {
  const [first] = orders;
  const unitIds = orders.map((order) => order.unitId);
  const { allMobile } = transportOf(scenario, state, unitIds);
  return describeRoute(scenario, state, first.factionId, first.from, legsOf(scenario, first), { allMobile, unitIds });
}

/**
 * The route each planned move would take, for a planning estimate that knows how every attacker
 * travels: the moves are grouped into armies and described as at reveal. A move with no
 * route has no entry.
 */
export function routesOfMoves(
  scenario: Scenario,
  state: GameState,
  moves: readonly MoveOrder[]
): ReadonlyMap<UnitId, MoveRoute> {
  const routes = new Map<UnitId, MoveRoute>();
  for (const army of armiesOf((order) => armyKey(scenario, order), moves)) {
    const check = armyRoute(scenario, state, army.orders);
    if (check.ok) for (const order of army.orders) routes.set(order.unitId, check.route);
  }
  return routes;
}

/** One army as step 1 finds it: its route, and why it can't go, if it can't. */
export interface JudgedArmy {
  readonly army: Army;
  readonly cause?: HeldBackCause;
  readonly check: RouteCheck;
}

/**
 * The armies of these moves, judged in the order their first unit was ordered, so each takes the
 * trains, landings and lanes the earlier ones leave. `advancing` names the units whose move is not
 * a reinforcement. `describe` works out an army's route (a planning screen may remember them).
 */
export function judgeArmies(
  scenario: Scenario,
  state: GameState,
  orders: readonly MoveOrder[],
  advancing: ReadonlySet<UnitId>,
  describe: (orders: Army["orders"]) => RouteCheck = (army) => armyRoute(scenario, state, army)
): readonly JudgedArmy[] {
  const departures = new Map<SubTerritoryId, number>();
  const landings = new Map<string, number>();
  const lanes = new Map<string, number>();
  return armiesOf((order) => armyKey(scenario, order), orders).map((army) => {
    const [first] = army.orders;
    const unitIds = army.orders.map((order) => order.unitId);
    const check = describe(army.orders);
    const places = railPlaces(scenario, state, unitIds);
    const cause = ((): HeldBackCause | undefined => {
      if (!check.ok) return { reason: "allowance" };
      const { route } = check;
      if (fleetBlocks(scenario, state, first.factionId, route, unitIds)) return { reason: "fleet-in-the-way" };
      if (unitIds.some((unitId) => advancing.has(unitId)) && !hasFighter(scenario, state.raised, unitIds))
        return { reason: "cannot-fight" };
      if (
        !routeFits(
          scenario,
          state,
          route,
          armyAllowance(scenario, state, first.factionId, first.from, unitIds),
          unitIds
        )
      )
        return { reason: "allowance" };
      const claims = routeClaims(route);
      const rail = railShortage(scenario, state, { places, route }, { departures });
      if (rail !== undefined) return { rail, reason: "rail-full" };
      // A port lands only its holder's armies, so landings count per port.
      const landingKey = claims.landing;
      if (landingKey !== undefined && (landings.get(landingKey) ?? 0) >= portLandings(scenario, route.sea?.level ?? 0))
        return { reason: "port-landings" };
      const laneKey = claims.amphibious === undefined ? undefined : `${first.factionId}|${claims.amphibious}`;
      if (laneKey !== undefined && (lanes.get(laneKey) ?? 0) >= 1) return { reason: "amphibious-lane" };
      if (claims.departure !== undefined)
        departures.set(claims.departure, (departures.get(claims.departure) ?? 0) + places);
      if (landingKey !== undefined) landings.set(landingKey, (landings.get(landingKey) ?? 0) + 1);
      if (laneKey !== undefined) lanes.set(laneKey, (lanes.get(laneKey) ?? 0) + 1);
      return undefined;
    })();
    return { army, check, ...(cause === undefined ? {} : { cause }) };
  });
}

/**
 * Planned moves judged as step 1 will judge them, from the board as it stands: for the planning
 * screens, so an order is refused when it is given and not at the reveal. Armies are checked only
 * under `allowance`; elsewhere every move stands on its own.
 */
export function judgePlannedMoves(
  scenario: Scenario,
  state: GameState,
  orders: readonly MoveOrder[],
  describe?: (orders: Army["orders"]) => RouteCheck
): readonly JudgedArmy[] {
  if (scenario.rules.movement !== "allowance") return [];
  // Aircraft are set aside before the armies are judged (a rebase flies on its own).
  const ground = orders.filter((order) => onGroundBoard(scenario, state.raised, order.unitId));
  const advancing = new Set(classifyMoves(scenario, state, state.units, ground).advances.map((order) => order.unitId));
  return judgeArmies(scenario, state, ground, advancing, describe);
}

/**
 * Step 1, the `allowance` module's part. Each order's legs were checked on their
 * own; here the moves are grouped into armies and checked as armies: the route must fit the
 * army's allowance, and its boarding capital's trains, landing port or sea lane must have room. The
 * trains take an army whole, a place for each of its units, or not at all. Armies
 * are served in the order their first unit was ordered. An army with no unit that can
 * fight (generals, trucks, anti-air) may not advance; it may only reinforce its own side. Aircraft
 * are left to the air module's part of this step. An army that cannot go stays where it is, with
 * its standing order; nothing is disbanded. The rest are
 * sorted again into reinforcements and advances.
 */
export const checkArmies: Phase = (draft) => {
  const { scenario, start } = draft.input;
  const held: MoveHeldBackOutcome[] = [];
  const routes = new Map<UnitId, MoveRoute>();
  const heldUnits = new Set<UnitId>();
  // Aircraft are set aside at this step (a rebase flies on its own, `setAside`): no army checks.
  // Ships are checked as armies are: their sea moves, and the fleets in their way.
  const ground = draft.orders.valid.filter(
    (order) => onGroundBoard(scenario, start.raised, order.unitId) || isShip(scenario, start.raised, order.unitId)
  );
  const advancing = new Set(classifyMoves(scenario, start, draft.armies, ground).advances.map((order) => order.unitId));
  for (const { army, cause, check } of judgeArmies(scenario, start, ground, advancing)) {
    const [first] = army.orders;
    const unitIds = army.orders.map((order) => order.unitId);
    if (cause === undefined && check.ok) {
      for (const unitId of unitIds) routes.set(unitId, check.route);
    } else {
      for (const unitId of unitIds) heldUnits.add(unitId);
      held.push({
        factionId: first.factionId,
        from: first.from,
        kind: "move-held-back",
        ...(cause ?? { reason: "allowance" as const }),
        to: first.to,
        unitIds
      });
    }
  }
  const valid = draft.orders.valid.filter((order) => !heldUnits.has(order.unitId));
  const { advances, reinforcements } = classifyMoves(scenario, start, draft.armies, valid);
  const origins = new Map([...draft.orders.origins].filter(([unitId]) => !heldUnits.has(unitId)));
  const submitted = new Map(valid.map((order) => [order.unitId, order]));
  return {
    ...draft,
    events: [...draft.events, ...held],
    orders: { ...draft.orders, advances, origins, reinforcements, valid },
    scratch: { ...draft.scratch, movement: { routes, submitted } }
  };
};

/** The legs of a route cut short at `stop`: up to the leg that ends there, or a ride cut at a territory the train passes. */
function legsTo(route: MoveRoute, stop: TerritoryId): readonly MoveLeg[] {
  const legs: MoveLeg[] = [];
  for (const leg of route.legs) {
    if (leg.kind === "rail" && route.rail?.through.includes(stop) === true)
      return [...legs, { kind: "rail", to: stop }];
    legs.push(leg);
    if (leg.to === stop) return legs;
  }
  return legs;
}

/**
 * Step 3, the `allowance` module's part.
 * - An army whose route stops in a territory (`transit`) that another faction's army is
 *   entering this turn stops at the first such territory and defends it as a reinforcement.
 *   A rail ride is stopped at any territory the train passes as well as at its end.
 * - Every other move that is not a reinforcement goes to the territory its last leg starts
 *   from, and from there it is an ordinary one-step move for the meeting and territory battles
 *   (steps 4 and 5): a bounced army returns there.
 * - Reinforcements arrive.
 * Frostbite is the weather module's step-9 part.
 */
export const moveAlongRoutes: Phase = (draft) => {
  const { scenario } = draft.input;
  const routes = draft.scratch.movement?.routes ?? new Map<UnitId, MoveRoute>();
  const entering = new Map<TerritoryId, Set<FactionId>>();
  for (const order of draft.orders.valid) {
    const set = entering.get(order.to) ?? new Set<FactionId>();
    set.add(order.factionId);
    entering.set(order.to, set);
  }
  const reinforcing = new Set(draft.orders.reinforcements.map((order) => order.unitId));
  const replaced = new Map<UnitId, MoveOrder>();
  const intercepted = new Set<UnitId>();
  const staged = new Map<UnitId, TerritoryId>();
  const events: SystemOutcome[] = [];
  const interceptions = new Map<string, MoveInterceptedOutcome>();
  const transits = new Map<string, MoveTransitOutcome>();

  for (const order of draft.orders.valid) {
    const route = routes.get(order.unitId);
    if (route === undefined || route.transit.length === 0) continue;
    const key = armyKey(scenario, order);
    const stop = route.transit.find((territoryId) =>
      [...(entering.get(territoryId) ?? [])].some((factionId) => factionId !== order.factionId)
    );
    if (stop !== undefined) {
      replaced.set(order.unitId, { ...order, legs: legsTo(route, stop), to: stop });
      intercepted.add(order.unitId);
      const by = [...(entering.get(stop) ?? [])].filter((factionId) => factionId !== order.factionId).sort();
      const outcome = interceptions.get(key);
      interceptions.set(key, {
        byFactionIds: by,
        factionId: order.factionId,
        from: order.from,
        kind: "move-intercepted",
        stoppedAt: stop,
        to: order.to,
        unitIds: [...(outcome?.unitIds ?? []), order.unitId]
      });
      continue;
    }
    if (route.legs.length === 1) continue;
    const transit = transits.get(key);
    transits.set(key, {
      factionId: order.factionId,
      from: order.from,
      kind: "move-transit",
      legs: route.legs,
      to: order.to,
      unitIds: [...(transit?.unitIds ?? []), order.unitId]
    });
    if (!reinforcing.has(order.unitId)) {
      const last = route.legs[route.legs.length - 1];
      if (last === undefined) continue;
      replaced.set(order.unitId, { ...order, from: route.staging, legs: [last] });
      staged.set(order.unitId, route.staging);
    }
  }
  events.push(...transits.values(), ...interceptions.values());

  const swap = (order: MoveOrder): MoveOrder => replaced.get(order.unitId) ?? order;
  const valid = draft.orders.valid.map(swap);
  const advances = draft.orders.advances.filter((order) => !intercepted.has(order.unitId)).map(swap);
  const reinforcements = [
    ...draft.orders.reinforcements.map(swap),
    ...draft.orders.advances.filter((order) => intercepted.has(order.unitId)).map(swap)
  ];
  const origins = new Map(draft.orders.origins);
  for (const [unitId, staging] of staged) origins.set(unitId, staging);

  let armies = draft.armies;
  armies = replaceArmies(
    armies,
    [...staged].map(([unitId, staging]) => placeAt(requireArmy(armies, unitId), staging))
  );
  armies = replaceArmies(
    armies,
    reinforcements.map((order) => placeAt(requireArmy(armies, order.unitId), order.to))
  );

  return {
    ...draft,
    armies,
    events: [...draft.events, ...events],
    orders: { ...draft.orders, advances, origins, reinforcements, valid }
  };
};
