import { onGroundBoard } from "../units/lookup";
import { hookedOrderVerdict } from "../hooks";
import { isNeighbor, isSeaZone, neighborsOf, requireSubTerritory, subTerritoriesOf } from "../lookup";
import { hasLinks } from "../network/links";
import { allFoot, marchCrossing, motorPath, startSubTerritories } from "../network/paths";
import type { LinkStep, MoveMode, UnreachableCode } from "../network/reach";
import { isContested } from "../partition/holders";
import type {
  FactionId,
  GameState,
  MoveLeg,
  MovementRefusal,
  MoveOrder,
  RailShortage,
  Scenario,
  SubTerritoryId,
  TerritoryId,
  UnitId
} from "../types";
import { hasFighter } from "../units/fighting";
import { armyAllowance, fitsAllowance, transportOf } from "./allowance";
import { anyShip, seaAllowance, voyageRoute, voyages } from "./voyage";
import {
  connectionBetween,
  connectionKey,
  departurePort,
  enemyArmyIn,
  entrySubTerritory,
  isFriendlyGround,
  landingAt,
  landNeighbors,
  portLandings,
  railCapacity,
  railPlaces,
  railReach,
  type RailRide,
  seaClosed,
  seaEndPort
} from "./network";

/**
 * The shapes a move may take, and the one route the game offers for each destination.
 * The reveal check, the planning screen and the computer player all read moves through this
 * file, so they agree on every leg.
 *
 * - `step`: one land step, anywhere (it may attack): the March, across a link with a road or,
 *   for foot units, any link.
 * - `march`: two or more land steps within the allowance: the Motor, along roads trucks may use,
 *   never over a pass or into contested ground, at most the road rules' `motorRange`, with no
 *   rough-ground cost on the roads; every step but the last ends in friendly ground.
 * - `rail`: a ride from the territory's capital to another capital in friendly ground.
 * - `step-rail`: one step into friendly ground, then a ride from its capital.
 * - `rail-step`: a ride, then one step that may attack.
 * - `sea`: one sea leg from the lane's port at the origin end, which the faction holds, landing
 *   in the lane's port at the other end when the faction holds it, else assaulting it (
 *   Each sea connection's `entry` pair names its ports). An army at sea lands this way from the
 *   sea zone it stands in, with no port to sail from.
 * - `voyage`: sea legs through sea zones (`movement/voyage.ts`): out of a port the faction holds
 *   into a zone, from zone to zone, and for ships into a port of their own side or an ally's.
 */
export const routeShapes = ["step", "sea", "voyage", "rail", "march", "step-rail", "rail-step"] as const;
export type RouteShape = (typeof routeShapes)[number];

/** How a sea leg lands. */
export interface SeaLanding {
  /** The friendly port the army sails from; absent when it lands from a sea zone. */
  readonly departure?: SubTerritoryId;
  readonly kind: "port" | "amphibious";
  /** The landing port and its level, for a port landing. */
  readonly level?: number;
  readonly port?: SubTerritoryId;
}

/** One way to move, with everything the rules and the screens need to know about it. */
export interface MoveRoute {
  /** Allowance the steps use: 1 a step, plus 1 for each mountain or swamp entry. */
  readonly cost: number;
  readonly from: TerritoryId;
  readonly legs: readonly MoveLeg[];
  /** How the army moves: March (one land step), Motor (a road march), Rail (any route with a ride) or Sea. */
  readonly mode: MoveMode;
  /**
   * The links the route crosses, sub-territory to sub-territory, in order. A sea leg is one
   * step from port to landing. Empty in a scenario without links.
   */
  readonly path: readonly LinkStep[];
  /** The ride, when the route uses rail. */
  readonly rail?: RailRide;
  /** Mountain or swamp sub-territories the steps enter, in order. */
  readonly rough: readonly SubTerritoryId[];
  /** The landing, when the route crosses the sea. */
  readonly sea?: SeaLanding;
  readonly shape: RouteShape;
  /** Where the last leg starts. */
  readonly staging: TerritoryId;
  /** Land and sea steps; rail legs are not steps. */
  readonly steps: number;
  readonly to: TerritoryId;
  /** Territories the route passes before its destination (leg ends and the territories a train runs through), where an enemy arrival stops it. */
  readonly transit: readonly TerritoryId[];
}

export type RouteCheck =
  | { readonly ok: true; readonly route: MoveRoute }
  | { readonly code: UnreachableCode; readonly ok: false; readonly refusal: MovementRefusal };

function refuse(code: UnreachableCode, refusal: MovementRefusal): RouteCheck {
  return refused(code, refusal);
}

function refused(code: UnreachableCode, refusal: MovementRefusal): Refused {
  return { code, ok: false, refusal };
}

/** The move mode a route shape is. */
export function modeOf(shape: RouteShape): MoveMode {
  switch (shape) {
    case "step":
      return "march";
    case "march":
      return "motor";
    case "sea":
    case "voyage":
      return "sea";
    case "rail":
    case "step-rail":
    case "rail-step":
      return "rail";
  }
}

/** The sub-territory is mountain or swamp, which costs a step one more. */
function isRough(scenario: Scenario, subTerritoryId: SubTerritoryId): boolean {
  const terrain = requireSubTerritory(scenario, subTerritoryId).terrain;
  return terrain === "mountain" || terrain === "swamp";
}

/** The legs of an order; absent means one step along the connection (land first). */
export function legsOf(scenario: Scenario, order: Pick<MoveOrder, "from" | "legs" | "to">): readonly MoveLeg[] {
  if (order.legs !== undefined && order.legs.length > 0) return order.legs;
  const kind =
    connectionBetween(scenario, order.from, order.to, "land") === undefined &&
    connectionBetween(scenario, order.from, order.to, "sea") !== undefined
      ? "sea"
      : "land";
  return [{ kind, to: order.to }];
}

/** An army is every unit of one faction leaving one territory along the same legs. */
export function armyKey(scenario: Scenario, order: Pick<MoveOrder, "factionId" | "from" | "legs" | "to">): string {
  return `${order.factionId}|${order.from}|${legsOf(scenario, order)
    .map((leg) => `${leg.kind}:${leg.to}`)
    .join(">")}`;
}

function shapeOf(scenario: Scenario, legs: readonly MoveLeg[]): RouteShape | undefined {
  const kinds = legs.map((leg) => leg.kind).join(",");
  if (kinds === "land") return "step";
  if (legs.length > 0 && legs.every((leg) => leg.kind === "sea")) {
    const zones = legs.filter((leg) => isSeaZone(scenario, leg.to)).length;
    // A landing from the zone the army stands in is a sea leg; anything else through a zone is a voyage.
    if (zones === 0 && legs.length === 1) return "sea";
    return zones === 0 ? undefined : "voyage";
  }
  if (kinds === "rail") return "rail";
  if (kinds === "land,rail") return "step-rail";
  if (kinds === "rail,land") return "rail-step";
  if (legs.length > 1 && legs.every((leg) => leg.kind === "land")) return "march";
  return undefined;
}

type Rides = (from: TerritoryId) => ReadonlyMap<TerritoryId, RailRide>;

function ridesFor(scenario: Scenario, state: GameState, factionId: FactionId): Rides {
  const cache = new Map<TerritoryId, ReadonlyMap<TerritoryId, RailRide>>();
  return (from) => {
    let rides = cache.get(from);
    if (rides === undefined) {
      rides = railReach(scenario, state, factionId, from);
      cache.set(from, rides);
    }
    return rides;
  };
}

/** How a route is checked: for an army of motor units or not, with the faction's rail rides, for these units. */
export interface RouteOptions {
  /** Every unit is motorised, so rough ground costs no extra step. */
  readonly allMobile?: boolean;
  /** The faction's rail rides, shared across many checks. */
  readonly rides?: Rides;
  /** The units that move; without them, the army is foot standing in all its side's ground there. */
  readonly unitIds?: readonly UnitId[];
}

/** A route as it is walked leg by leg. */
interface RouteWalk {
  /** The territory the next leg leaves from. */
  at: TerritoryId;
  cost: number;
  readonly path: LinkStep[];
  rail?: RailRide;
  readonly rough: SubTerritoryId[];
  sea?: SeaLanding;
  steps: number;
  /** The sub-territories the next land leg may leave from. */
  subs: readonly SubTerritoryId[];
  readonly transit: TerritoryId[];
  readonly visited: Set<TerritoryId>;
}

/** What every leg of one route shares. */
interface RouteContext {
  readonly allMobile: boolean;
  readonly factionId: FactionId;
  readonly foot: boolean;
  readonly linked: boolean;
  readonly rides: Rides;
  readonly scenario: Scenario;
  readonly shape: RouteShape;
  readonly state: GameState;
}

type Refused = Extract<RouteCheck, { readonly ok: false }>;

/**
 * Whether the legs make a legal route from `from` for the faction, and what it is,
 * with the links it crosses. The allowance and the per-turn capacities are the army's and
 * are checked by the caller; the cost here assumes the army is `allMobile` or not. `unitIds`
 * are the units that move: March reads whether they are all foot units, and every land route
 * leaves from their pocket. Without them, the army is taken to be foot and to stand in all
 * its side's ground there.
 */
export function describeRoute(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  from: TerritoryId,
  legs: readonly MoveLeg[],
  options: RouteOptions = {}
): RouteCheck {
  const shape = shapeOf(scenario, legs);
  const last = legs[legs.length - 1];
  if (shape === undefined || last === undefined) return refuse("not-connected", { code: "route-shape" });
  // Ships keep to the sea: they only sail voyages, and a ship's one leg from a zone puts into a port.
  const ships = anyShip(scenario, state, options.unitIds);
  if (shape === "voyage" || (ships && shape === "sea" && isSeaZone(scenario, from)))
    return voyageRoute(scenario, state, factionId, from, legs, options.unitIds);
  if (ships) return refuse("not-connected", { code: "ships-keep-to-the-sea" });
  const linked = hasLinks(scenario);
  const start = linked ? startSubTerritories(scenario, state, factionId, from, options.unitIds) : [];
  const roads = scenario.linkModifiers.road;
  if (shape === "march" && linked && roads !== undefined && legs.length > roads.motorRange)
    return refuse("too-far", { code: "motor-too-far", territories: roads.motorRange });
  const context: RouteContext = {
    allMobile: options.allMobile ?? false,
    factionId,
    foot: allFoot(scenario, state, options.unitIds),
    linked,
    rides: options.rides ?? ridesFor(scenario, state, factionId),
    scenario,
    shape,
    state
  };
  const walk: RouteWalk = {
    at: from,
    cost: 0,
    path: [],
    rough: [],
    steps: 0,
    subs: start,
    transit: [],
    visited: new Set([from])
  };
  for (const [index, leg] of legs.entries()) {
    const refused = walkLeg(context, walk, leg, index === legs.length - 1);
    if (refused !== undefined) return refused;
  }
  if (shape === "march" && linked) {
    const refused = motorLinks(context, walk, start, legs);
    if (refused !== undefined) return refused;
  }
  const staging = legs.length > 1 ? (legs[legs.length - 2]?.to ?? from) : from;
  const { cost, path, rail, rough, sea, steps, transit } = walk;
  return {
    ok: true,
    route: {
      cost,
      from,
      legs,
      mode: modeOf(shape),
      path,
      ...(rail === undefined ? {} : { rail }),
      rough,
      ...(sea === undefined ? {} : { sea }),
      shape,
      staging,
      steps,
      to: last.to,
      transit
    }
  };
}

/** One leg of the route; only the last may enter enemy or contested ground. */
function walkLeg(context: RouteContext, walk: RouteWalk, leg: MoveLeg, final: boolean): Refused | undefined {
  const { factionId, linked, scenario, state } = context;
  if (walk.visited.has(leg.to)) return refused("not-connected", { code: "route-repeats-territory" });
  const refusedLeg = legByKind(context, walk, leg);
  if (refusedLeg !== undefined) return refusedLeg;
  if (!final) {
    if (!isFriendlyGround(scenario, state, factionId, leg.to))
      return refused("enemy-ground", { code: "enemy-ground-on-the-way", factionId });
    walk.transit.push(leg.to);
  }
  walk.visited.add(leg.to);
  walk.at = leg.to;
  // A later leg leaves from ground held whole (a ride ends and every leg but the last stops
  // only in friendly ground), so the army's pocket there is the whole territory.
  walk.subs = linked ? subTerritoriesOf(scenario, leg.to).map((sub) => sub.id) : [];
  return undefined;
}

function legByKind(context: RouteContext, walk: RouteWalk, leg: MoveLeg): Refused | undefined {
  switch (leg.kind) {
    case "rail":
      return railLeg(context, walk, leg);
    case "land":
      return landLeg(context, walk, leg);
    case "sea":
      return seaLeg(context, walk, leg);
  }
}

/** A ride to a capital; the territories the train passes are on the way too, and an enemy entering one stops it there. */
function railLeg(context: RouteContext, walk: RouteWalk, leg: MoveLeg): Refused | undefined {
  const ride = context.rides(walk.at).get(leg.to);
  if (ride === undefined) return refused("no-rail", { code: "no-rail-to-capital" });
  walk.rail = ride;
  for (const [stop, station] of ride.stations.slice(1).entries())
    walk.path.push({ from: ride.stations[stop] as SubTerritoryId, mode: "rail", to: station });
  for (const passed of ride.through) {
    if (walk.visited.has(passed)) return refused("not-connected", { code: "route-repeats-territory" });
    walk.visited.add(passed);
    walk.transit.push(passed);
  }
  return undefined;
}

/** A step over land: by its link when the map has links (Motor's are found for the whole route later). */
function landLeg(context: RouteContext, walk: RouteWalk, leg: MoveLeg): Refused | undefined {
  const { linked, scenario, shape, state } = context;
  if (connectionBetween(scenario, walk.at, leg.to, "land") === undefined)
    return refused("not-connected", { code: "not-connected" });
  if (linked && shape === "march") {
    walk.cost += 1;
    walk.steps += 1;
    return undefined;
  }
  if (!linked) {
    enter(context, walk, entrySubTerritory(scenario, walk.at, leg.to, "land"));
    return undefined;
  }
  const crossing = marchCrossing(scenario, state, walk.subs, leg.to, context.foot);
  if (!crossing.ok) return crossing;
  walk.path.push(crossing.step);
  enter(context, walk, crossing.step.to);
  return undefined;
}

/** A step: one more, and one more again into mountain or swamp unless every unit is motorised. */
function enter(context: RouteContext, walk: RouteWalk, entry: SubTerritoryId | undefined): void {
  walk.cost += 1;
  walk.steps += 1;
  if (entry === undefined || !isRough(context.scenario, entry)) return;
  walk.rough.push(entry);
  if (!context.allMobile) walk.cost += 1;
}

/** A crossing by sea lane, from a port the faction holds, landing in a port or on the beach. */
function seaLeg(context: RouteContext, walk: RouteWalk, leg: MoveLeg): Refused | undefined {
  const { factionId, scenario, state } = context;
  const { at } = walk;
  if (connectionBetween(scenario, at, leg.to, "sea") === undefined)
    return refused("not-connected", { code: "no-sea-lane" });
  // An army at sea lands from its zone, with no port to sail from.
  const fromZone = isSeaZone(scenario, at);
  const departure = fromZone ? undefined : departurePort(scenario, state, factionId, at, leg.to);
  if (!fromZone && departure === undefined) return refused("no-port", { code: "lane-port-not-held" });
  if (seaClosed(scenario, state, at, leg.to)) return refused("sea-closed", { code: "sea-closed" });
  const landing = landingAt(scenario, state, factionId, at, leg.to);
  const sailsFrom = departure === undefined ? {} : { departure: departure.subTerritoryId };
  let ashore: SubTerritoryId | undefined;
  if (landing.kind === "port") {
    walk.sea = { ...sailsFrom, kind: "port", level: landing.level, port: landing.subTerritoryId };
    ashore = landing.subTerritoryId;
  } else {
    walk.sea = { ...sailsFrom, kind: "amphibious" };
    ashore = seaEndPort(scenario, at, leg.to, leg.to) ?? subTerritoriesOf(scenario, leg.to)[0]?.id;
  }
  if (ashore !== undefined && departure !== undefined)
    walk.path.push({ from: departure.subTerritoryId, mode: "sea", to: ashore });
  walk.cost += 1;
  walk.steps += 1;
  return undefined;
}

/**
 * Motor's links for the whole route: it never enters contested ground, and runs along roads
 * trucks may use the whole way. A road crosses mountain and swamp, so Motor pays no rough-ground step.
 */
function motorLinks(
  context: RouteContext,
  walk: RouteWalk,
  start: readonly SubTerritoryId[],
  legs: readonly MoveLeg[]
): Refused | undefined {
  const { scenario, state } = context;
  const last = legs[legs.length - 1];
  if (last !== undefined && isContested(scenario, state, last.to))
    return refused("contested", { code: "motor-contested-ground" });
  const motor = motorPath(
    scenario,
    state,
    start,
    legs.map((leg) => leg.to)
  );
  if (!motor.ok) return motor;
  walk.path.push(...motor.path.map(({ step }) => step));
  return undefined;
}

/** What the faction's planned moves already use this turn: train places by unit, the rest by army. */
export interface RouteUsage {
  readonly amphibious: ReadonlyMap<string, ReadonlySet<string>>;
  /** Train places taken at each boarding capital. */
  readonly departures: ReadonlyMap<SubTerritoryId, number>;
  /** Port landings by landing port. */
  readonly landings: ReadonlyMap<SubTerritoryId, ReadonlySet<string>>;
}

function addTo<Key>(map: Map<Key, Set<string>>, key: Key, army: string): void {
  const set = map.get(key) ?? new Set<string>();
  set.add(army);
  map.set(key, set);
}

/** The capacity each route takes: train places at its boarding capital, a landing in a port, or an amphibious lane. */
export function routeClaims(route: MoveRoute): {
  readonly amphibious?: string;
  readonly departure?: SubTerritoryId;
  readonly landing?: SubTerritoryId;
} {
  return {
    ...(route.rail === undefined ? {} : { departure: route.rail.boarding }),
    ...(route.sea?.kind === "port" && route.sea.port !== undefined ? { landing: route.sea.port } : {}),
    ...(route.sea?.kind === "amphibious" ? { amphibious: connectionKey(route.staging, route.to) } : {})
  };
}

/** Units taking a route together: their army and the train places they need (`railPlaces`). */
export interface RouteParty {
  readonly army: string;
  readonly places: number;
  readonly route: MoveRoute;
}

/** The capacity a set of planned routes uses: a train place per unit, and one landing or lane per army. */
export function usageOf(routes: readonly RouteParty[]): RouteUsage {
  const amphibious = new Map<string, Set<string>>();
  const departures = new Map<SubTerritoryId, number>();
  const landings = new Map<SubTerritoryId, Set<string>>();
  for (const { army, places, route } of routes) {
    const claims = routeClaims(route);
    if (claims.departure !== undefined)
      departures.set(claims.departure, (departures.get(claims.departure) ?? 0) + places);
    if (claims.landing !== undefined) addTo(landings, claims.landing, army);
    if (claims.amphibious !== undefined) addTo(amphibious, claims.amphibious, army);
  }
  return { amphibious, departures, landings };
}

/** The places still free on the trains at a boarding capital, given what is used. */
export function railPlacesLeft(
  scenario: Scenario,
  state: GameState,
  boarding: SubTerritoryId,
  usage: Pick<RouteUsage, "departures">
): number {
  return Math.max(0, railCapacity(scenario, state, boarding) - (usage.departures.get(boarding) ?? 0));
}

/** Units that need `places` on the trains at `boarding` board whole or not at all: how few are left, when they don't fit. */
function shortageAt(
  scenario: Scenario,
  state: GameState,
  boarding: SubTerritoryId,
  places: number,
  usage: Pick<RouteUsage, "departures">
): RailShortage | undefined {
  const left = railPlacesLeft(scenario, state, boarding, usage);
  return places > left ? { boarding, left, places } : undefined;
}

/** Why the route's trains can't take the party whole, or undefined when they can or it takes none. */
export function railShortage(
  scenario: Scenario,
  state: GameState,
  { places, route }: Pick<RouteParty, "places" | "route">,
  usage: Pick<RouteUsage, "departures">
): RailShortage | undefined {
  const { departure } = routeClaims(route);
  return departure === undefined ? undefined : shortageAt(scenario, state, departure, places, usage);
}

/** The refusal of an army its trains can't take whole. */
export function railFullRefusal(shortage: RailShortage): MovementRefusal {
  return { code: "rail-full", ...shortage };
}

/** Room left on the route for the party, given what is used (a landing or lane its army already has is free). */
export function hasRoom(scenario: Scenario, state: GameState, party: RouteParty, usage: RouteUsage): boolean {
  const { army, route } = party;
  if (railShortage(scenario, state, party, usage) !== undefined) return false;
  const claims = routeClaims(route);
  if (claims.landing !== undefined) {
    const used = usage.landings.get(claims.landing);
    if (!(used?.has(army) ?? false) && (used?.size ?? 0) >= portLandings(scenario, route.sea?.level ?? 0)) return false;
  }
  if (claims.amphibious !== undefined) {
    const used = usage.amphibious.get(claims.amphibious);
    if (!(used?.has(army) ?? false) && (used?.size ?? 0) >= 1) return false;
  }
  return true;
}

/** The planned moves of a faction as routes, for `usageOf`. Orders whose legs no longer describe a route are left out. */
export function plannedRoutes(
  scenario: Scenario,
  state: GameState,
  orders: readonly MoveOrder[]
): readonly RouteParty[] {
  return orders.flatMap((order) => {
    const check = describeRoute(scenario, state, order.factionId, order.from, legsOf(scenario, order), {
      allMobile: true,
      unitIds: [order.unitId]
    });
    return check.ok
      ? [{ army: armyKey(scenario, order), places: railPlaces(scenario, state, [order.unitId]), route: check.route }]
      : [];
  });
}

/**
 * Why moves about to be given can't all board, given the faction's other planned moves: the
 * first boarding capital with too few places left for the units that would board there together.
 */
export function boardingRefusal(
  scenario: Scenario,
  state: GameState,
  moves: readonly MoveOrder[],
  others: readonly MoveOrder[]
): MovementRefusal | undefined {
  const { departures } = usageOf(plannedRoutes(scenario, state, moves));
  if (departures.size === 0) return undefined;
  const usage = usageOf(plannedRoutes(scenario, state, others));
  for (const [boarding, places] of departures) {
    const shortage = shortageAt(scenario, state, boarding, places, usage);
    if (shortage !== undefined) return railFullRefusal(shortage);
  }
  return undefined;
}

/** The selected army's allowance and transport, as the planning screen summarizes them. */
export interface ArmyMovement {
  readonly allMobile: boolean;
  readonly allowance: number;
  /** Units the army's transport can carry. */
  readonly capacity: number;
  readonly needing: number;
  readonly transports: number;
}

export function armyMovement(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  from: TerritoryId,
  unitIds: readonly UnitId[]
): ArmyMovement {
  const transport = transportOf(scenario, state, unitIds);
  return {
    allMobile: transport.allMobile,
    allowance: armyAllowance(scenario, state, factionId, from, unitIds),
    capacity: transport.capacity,
    needing: transport.needing,
    transports: transport.transports
  };
}

/**
 * Every destination the given units can reach together this turn, each with the one
 * route the game offers: a single step or a sea leg first, then a pure ride, a march, a step and
 * a ride, and a ride and a step. Within a shape the first found wins, in scenario order. Routes
 * with no capacity left, given the faction's other planned moves, are skipped, so the next
 * shape is offered instead.
 */
export function moveRoutes(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  from: TerritoryId,
  unitIds: readonly UnitId[],
  planned: readonly MoveOrder[] = []
): ReadonlyMap<TerritoryId, MoveRoute> {
  return routeOffers(scenario, state, factionId, from, unitIds, planned).routes;
}

/** What the game offers units setting out together: `moveRoutes`, and the destinations only full trains keep them from. */
export interface RouteOffers {
  /** The destinations with no route because their trains can't take the units whole, with the places left. */
  readonly full: ReadonlyMap<TerritoryId, RailShortage>;
  readonly routes: ReadonlyMap<TerritoryId, MoveRoute>;
}

/** `moveRoutes`, with the refusals the trains' places give. */
export function routeOffers(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  from: TerritoryId,
  unitIds: readonly UnitId[],
  planned: readonly MoveOrder[]
): RouteOffers {
  const { full, routes } = exploreRoutes(scenario, state, factionId, from, unitIds, planned, {});
  return { full, routes: new Map([...routes].map(([to, [best]]) => [to, best])) };
}

/** What the game offers units setting out together, with every move mode that reaches each destination. */
export interface RouteChoices {
  /** The destinations with no route because their trains can't take the units whole. */
  readonly full: ReadonlyMap<TerritoryId, RailShortage>;
  /** For each destination, `routeOffers`' route first, then the first route of each other mode that reaches it. */
  readonly routes: ReadonlyMap<TerritoryId, readonly [MoveRoute, ...MoveRoute[]]>;
}

/**
 * `routeOffers` with the other ways there: for each destination the route the game offers
 * first, then the first route of each other move mode, tried in the same order under the same
 * rules (allowance, capacity, the hooks). With `target`, only routes to it are tried.
 */
export function routeChoices(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  from: TerritoryId,
  unitIds: readonly UnitId[],
  planned: readonly MoveOrder[],
  target?: TerritoryId
): RouteChoices {
  return exploreRoutes(scenario, state, factionId, from, unitIds, planned, {
    everyMode: true,
    ...(target === undefined ? {} : { target })
  });
}

/**
 * The one walk over the shapes a move may take: a single step or a sea leg first, then a
 * pure ride, a march, a step and a ride, and a ride and a step. Within a shape the first found
 * wins, in scenario order. Without `everyMode` a destination takes the first route found; with
 * it, also the first of each other mode. `target` skips every other destination.
 */
function exploreRoutes(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  from: TerritoryId,
  unitIds: readonly UnitId[],
  planned: readonly MoveOrder[],
  options: { readonly everyMode?: boolean; readonly target?: TerritoryId }
): {
  readonly full: ReadonlyMap<TerritoryId, RailShortage>;
  readonly routes: ReadonlyMap<TerritoryId, [MoveRoute, ...MoveRoute[]]>;
} {
  const movement = armyMovement(scenario, state, factionId, from, unitIds);
  const rides = ridesFor(scenario, state, factionId);
  const ordered = new Set(unitIds);
  const usage = usageOf(
    plannedRoutes(
      scenario,
      state,
      planned.filter((order) => order.factionId === factionId && !ordered.has(order.unitId))
    )
  );
  const places = railPlaces(scenario, state, unitIds);
  const found = new Map<TerritoryId, [MoveRoute, ...MoveRoute[]]>();
  const full = new Map<TerritoryId, RailShortage>();
  // A demoralized unit cannot attack, so it may not enter where another faction stands.
  const demoralized = unitIds.some((unitId) => state.units[unitId]?.morale.demoralized === true);
  // Units that cannot fight only reinforce their own side, as step 1 holds them back otherwise.
  // Ships never take ground: their moves are all reinforcements (`classifyMoves`).
  const fighterless =
    unitIds.length > 0 && !hasFighter(scenario, state.raised, unitIds) && !anyShip(scenario, state, unitIds);
  const tried = (to: TerritoryId, legs: readonly MoveLeg[]): boolean => {
    const routes = found.get(to);
    if (routes === undefined) return false;
    if (options.everyMode !== true) return true;
    const shape = shapeOf(scenario, legs);
    return shape === undefined || routes.some((route) => route.mode === modeOf(shape));
  };
  const offer = (legs: readonly MoveLeg[]): void => {
    const to = legs[legs.length - 1]?.to;
    if (to === undefined || to === from || (options.target !== undefined && to !== options.target) || tried(to, legs))
      return;
    if (demoralized && enemyArmyIn(scenario, state, factionId, to)) return;
    if (fighterless && !reinforces(scenario, state, factionId, to, ordered)) return;
    // A module may refuse the move outright (no move leaves contested ground, `orderVerdict`).
    const [probe] = unitIds;
    if (
      probe !== undefined &&
      hookedOrderVerdict({ order: { factionId, from, kind: "move", legs, to, unitId: probe }, scenario, state })?.ok ===
        false
    )
      return;
    const check = describeRoute(scenario, state, factionId, from, legs, {
      allMobile: movement.allMobile,
      rides,
      unitIds
    });
    if (!check.ok || !routeFits(scenario, state, check.route, movement.allowance, unitIds)) return;
    const party: RouteParty = { army: armyKey(scenario, { factionId, from, legs, to }), places, route: check.route };
    if (hasRoom(scenario, state, party, usage)) {
      const routes = found.get(to);
      if (routes === undefined) found.set(to, [check.route]);
      else routes.push(check.route);
      return;
    }
    const shortage = railShortage(scenario, state, party, usage);
    // The first ride tried is the one to name, as it is the one the game would have offered.
    if (shortage !== undefined && !full.has(to) && !found.has(to)) full.set(to, shortage);
  };

  for (const neighbor of neighborsOf(scenario, from)) offer([{ kind: neighbor.kind, to: neighbor.territoryId }]);
  for (const legs of voyages(scenario, from, seaAllowance(scenario, state, unitIds), anyShip(scenario, state, unitIds)))
    offer(legs);
  for (const end of rides(from).keys()) offer([{ kind: "rail", to: end }]);
  if (movement.allowance >= 2)
    for (const legs of marches(scenario, state, factionId, from, movement.allowance)) offer(legs);
  for (const via of landNeighbors(scenario, from)) {
    if (!isFriendlyGround(scenario, state, factionId, via)) continue;
    for (const end of rides(via).keys())
      offer([
        { kind: "land", to: via },
        { kind: "rail", to: end }
      ]);
  }
  for (const end of rides(from).keys()) {
    for (const next of landNeighbors(scenario, end))
      offer([
        { kind: "rail", to: end },
        { kind: "land", to: next }
      ]);
  }
  return { full: new Map([...full].filter(([to]) => !found.has(to))), routes: found };
}

/**
 * Whether a route fits the army: a voyage within its sea allowance (`seaAllowance`), any other
 * route within its land allowance (`fitsAllowance`).
 */
export function routeFits(
  scenario: Scenario,
  state: GameState,
  route: MoveRoute,
  allowance: number,
  unitIds: readonly UnitId[]
): boolean {
  return route.shape === "voyage"
    ? route.steps <= seaAllowance(scenario, state, unitIds)
    : fitsAllowance(route.cost, route.steps, allowance);
}

/** A move into ground the faction controls, or where its units that are not moving stand, is a reinforcement. */
function reinforces(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  to: TerritoryId,
  moving: ReadonlySet<UnitId>
): boolean {
  if (isSeaZone(scenario, to)) return true;
  const control = state.control[to];
  return (
    (control?.kind === "controlled" && control.factionId === factionId) ||
    Object.values(state.units).some(
      (unit) =>
        unit.territoryId === to &&
        unit.factionId === factionId &&
        !moving.has(unit.id) &&
        onGroundBoard(scenario, state.raised, unit.id)
    )
  );
}

/** Land paths of 2 up to `allowance` steps through friendly ground, shortest first, in scenario order. */
function marches(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  from: TerritoryId,
  allowance: number
): readonly (readonly MoveLeg[])[] {
  const paths: MoveLeg[][] = [];
  let frontier: { readonly at: TerritoryId; readonly legs: readonly MoveLeg[] }[] = [{ at: from, legs: [] }];
  for (let depth = 1; depth <= allowance; depth += 1) {
    const next: { readonly at: TerritoryId; readonly legs: readonly MoveLeg[] }[] = [];
    for (const { at, legs } of frontier) {
      if (legs.length > 0 && !isFriendlyGround(scenario, state, factionId, at)) continue;
      for (const neighbor of landNeighbors(scenario, at)) {
        if (neighbor === from || legs.some((leg) => leg.to === neighbor)) continue;
        const extended = [...legs, { kind: "land" as const, to: neighbor }];
        if (depth >= 2) paths.push(extended);
        next.push({ at: neighbor, legs: extended });
      }
    }
    frontier = next;
  }
  return paths;
}

/** The per-order check of a move's legs against the start-of-turn state, under the `allowance` module. */
export function validateRoute(scenario: Scenario, state: GameState, order: MoveOrder): RouteCheck {
  const legs = legsOf(scenario, order);
  if (legs[legs.length - 1]?.to !== order.to) return refuse("not-connected", { code: "route-ends-elsewhere" });
  if (legs.length === 1 && legs[0]?.kind !== "rail" && !isNeighbor(scenario, order.from, order.to)) {
    return refuse("not-connected", { code: "not-connected" });
  }
  return describeRoute(scenario, state, order.factionId, order.from, legs, {
    allMobile: true,
    unitIds: [order.unitId]
  });
}
