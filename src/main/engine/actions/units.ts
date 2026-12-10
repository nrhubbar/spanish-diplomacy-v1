import { subTerritoriesOf } from "../lookup";
import { findTypeOfUnit, unitKind } from "../units/lookup";
import { generalOf } from "../generals/identity";
import { flightProblem } from "../air/validation";
import { validateSack } from "../generals/sack";
import { shortfall } from "../economy/resources";
import { upkeepProblem } from "../economy/upkeep";
import { standingOrder } from "../orders";
import { isContested, isPartitioned } from "../partition/holders";
import { canWithdraw } from "../partition/orders";
import { withdrawRoutes } from "../partition/paths";
import { disbandProblem } from "../recruitment/disband";
import { priceReplenishments, replenishProblem } from "../recruitment/replenish";
import { recruitSiteProblem, recruitSlots } from "../recruitment/sites";
import { subtractResources } from "../resources";
import { allProjects } from "../economy/catalogue";
import type {
  AirMissionKind,
  FactionId,
  GameState,
  Order,
  Refusal,
  ReplenishOrder,
  ResourceId,
  Resources,
  Scenario,
  TerritoryId,
  UnitState
} from "../types";
import { forcesFor } from "./forces";
import { available, balanceAfter, canMove, refused, unitsIn, unitsOf, withoutUnits } from "./plan";
import { possibleHere } from "./production";
import type { ActionOffer, ActionSubject, Availability } from "./types";

/**
 * What a faction can do with a place or one of its units this turn, each
 * action available or refused with its one reason. A place's actions apply to all of the
 * faction's units there, or to those chosen; an order replaces the one a unit has. Aircraft
 * act on their own: each mission is an action (Patrol, Air Support, Raid, Recon), and Move
 * rebases them where their type's data allows it; when ground units are chosen too, Move and
 * Disband are the ground units'. Targets are asked for separately (`targetsFor`, `forcesFor`), as
 * reach is costly. An action is listed when the scenario has it and the subject has what it needs.
 */
export function actionsFor(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  subject: ActionSubject,
  planned: readonly Order[]
): readonly ActionOffer[] {
  const isAir = (unit: UnitState): boolean => unitKind(scenario, view.raised, unit.id) === "air";
  if (subject.kind === "unit") {
    const unit = view.units[subject.unitId];
    if (unit?.factionId !== factionId) return [];
    if (isAir(unit)) return aircraftActions(scenario, view, [unit], true);
    return unitActions(scenario, view, factionId, unit.territoryId, [unit], planned);
  }
  const { territoryId } = subject;
  const all = unitsIn(view, factionId, territoryId);
  const chosen =
    subject.unitIds === undefined ? all : all.filter((unit) => subject.unitIds?.includes(unit.id) === true);
  const aircraft = chosen.filter(isAir);
  const ground = chosen.filter((unit) => !isAir(unit));
  return [
    ...(ground.length === 0 ? [] : unitActions(scenario, view, factionId, territoryId, ground, planned)),
    ...(aircraft.length === 0 ? [] : aircraftActions(scenario, view, aircraft, ground.length === 0)),
    ...placeActions(scenario, view, factionId, territoryId, planned)
  ];
}

function offer(
  kind: ActionOffer["kind"],
  availability: Availability,
  units: readonly UnitState[],
  loses?: ActionOffer["loses"]
): ActionOffer {
  return { availability, kind, unitIds: units.map((unit) => unit.id), ...(loses === undefined ? {} : { loses }) };
}

/** Available when some units can take it; else refused with the first unit's reason. */
function eligible(
  kind: ActionOffer["kind"],
  units: readonly UnitState[],
  problem: (unit: UnitState) => Refusal | undefined,
  loses?: ActionOffer["loses"]
): ActionOffer {
  const able = units.filter((unit) => problem(unit) === undefined);
  const [first] = units.flatMap((unit) => problem(unit) ?? []);
  return able.length > 0 || first === undefined
    ? offer(kind, available, able, loses)
    : offer(kind, refused(first), units, loses);
}

/** Units stand in contested ground under the `provinces` partition module. */
function contested(scenario: Scenario, view: GameState, territoryId: TerritoryId): boolean {
  return isPartitioned(scenario) && isContested(scenario, view, territoryId);
}

/** The faction's works in the territory go once every one of its units there leaves. */
function losesWorks(
  view: GameState,
  factionId: FactionId,
  territoryId: TerritoryId,
  leaving: readonly UnitState[],
  planned: readonly Order[]
): boolean {
  if (view.fortification[territoryId]?.factionId !== factionId) return false;
  const going = new Set([
    ...leaving.map((unit) => unit.id),
    ...withoutUnits(
      planned,
      leaving.map((unit) => unit.id)
    ).flatMap((order) =>
      order.kind === "move" || order.kind === "withdraw" || order.kind === "disband" ? [order.unitId] : []
    )
  ]);
  return unitsIn(view, factionId, territoryId).every((unit) => going.has(unit.id));
}

/** The actions of ground units standing in one territory. */
function unitActions(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  territoryId: TerritoryId,
  ground: readonly UnitState[],
  planned: readonly Order[]
): readonly ActionOffer[] {
  const inContest = contested(scenario, view, territoryId);
  const works = (units: readonly UnitState[]): ActionOffer["loses"] =>
    losesWorks(view, factionId, territoryId, units, planned) ? "works" : undefined;
  const offers: ActionOffer[] = [];
  // In contested ground units attack where they stand, or withdraw.
  if (inContest) offers.push(offer("move", refused({ code: "move-in-contested-ground" }), ground));
  else {
    const movers = ground.filter((unit) => canMove(scenario, view, unit.id));
    offers.push(
      movers.length === 0
        ? offer("move", refused({ code: "unit-cannot-move" }), ground)
        : offer("move", available, movers, works(movers))
    );
  }
  if (inContest) offers.push(withdrawOffer(scenario, view, factionId, territoryId, ground, works));
  offers.push(digInOffer(inContest, ground));
  if (scenario.recruitment !== undefined) offers.push(replenishOffer(scenario, view, factionId, ground, planned));
  offers.push(disbandOffer(scenario, view, ground));
  const generals = ground.filter((unit) => generalOf(scenario, view.raised, unit.id) !== undefined);
  if (generals.length > 0) {
    offers.push(
      eligible(
        "sack",
        generals,
        (unit) => {
          const verdict = validateSack(scenario, view, { factionId, kind: "sack", unitId: unit.id });
          return verdict.ok ? undefined : verdict.refusal;
        },
        "units"
      )
    );
  }
  return offers;
}

/** Withdraw, for the units whose type takes it, when their districts lead out. */
function withdrawOffer(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  territoryId: TerritoryId,
  ground: readonly UnitState[],
  works: (units: readonly UnitState[]) => ActionOffer["loses"]
): ActionOffer {
  const leaving = ground.filter((unit) => canWithdraw(scenario, view, unit.id));
  if (leaving.length === 0) return offer("withdraw", refused({ code: "unit-cannot-withdraw" }), ground);
  const routes = withdrawRoutes(
    scenario,
    view,
    factionId,
    territoryId,
    leaving.map((unit) => unit.id)
  );
  return routes.length === 0
    ? offer("withdraw", refused({ code: "withdraw-no-way-out" }), leaving)
    : offer("withdraw", available, leaving, works(leaving));
}

/** Dig in clears the healthy units' orders, so they entrench; a demoralized unit rests instead. */
function digInOffer(inContest: boolean, ground: readonly UnitState[]): ActionOffer {
  if (inContest) return offer("dig-in", refused({ code: "move-in-contested-ground" }), ground);
  const healthy = ground.filter((unit) => standingOrder(unit) === "entrench");
  return healthy.length === 0
    ? offer("dig-in", refused({ code: "dig-in-demoralized" }), ground)
    : offer("dig-in", available, healthy);
}

/** Disband, for the units whose type takes it. */
function disbandOffer(scenario: Scenario, view: GameState, units: readonly UnitState[]): ActionOffer {
  return eligible("disband", units, (unit) => disbandProblem(scenario, view, unit), "units");
}

/**
 * Replenish, for the units that may take it and that the money the plan leaves
 * pays for, priced in turn against the carry, and whose upkeep next turn's stock covers.
 */
function replenishOffer(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  ground: readonly UnitState[],
  planned: readonly Order[]
): ActionOffer {
  const problem = (unit: UnitState): Refusal | undefined => replenishProblem(scenario, view, unit);
  const canTake = ground.filter((unit) => problem(unit) === undefined);
  if (canTake.length === 0) {
    // A type that never replenishes (a general) says least about the units: it is named last.
    const [first] = ground
      .map(problem)
      .sort((a, b) => Number(a?.code === "type-cannot-replenish") - Number(b?.code === "type-cannot-replenish"));
    return offer("replenish", refused(first ?? { code: "replenishing-unavailable" }), ground);
  }
  const others = withoutUnits(
    planned,
    ground.map((unit) => unit.id)
  );
  const kept = unitsOf(
    view,
    others.flatMap((order) => (order.kind === "replenish" ? [order.unitId] : []))
  );
  const funded = balanceAfter(
    scenario,
    view,
    factionId,
    others.filter((order) => order.kind !== "replenish")
  );
  const entries = priceReplenishments(scenario, view, factionId, [...kept, ...canTake], funded).entries;
  const affordable = new Set(entries.filter((entry) => entry.affordable).map((entry) => entry.unitId));
  const orders = (units: readonly UnitState[]): readonly ReplenishOrder[] =>
    units.map((unit) => ({ factionId, kind: "replenish", unitId: unit.id }));
  const ready: UnitState[] = [];
  const short: Refusal[] = [];
  for (const unit of canTake.filter((each) => affordable.has(each.id))) {
    const upkeep = upkeepProblem(scenario, view, factionId, [...others, ...orders([...ready, unit])]);
    if (upkeep === undefined) ready.push(unit);
    else short.push(upkeep);
  }
  if (ready.length > 0) return offer("replenish", available, ready);
  const [upkeep] = short;
  if (upkeep !== undefined) return offer("replenish", refused(upkeep), canTake);
  // Nothing paid for: what the balance lacks of the first price it could not pay.
  const left = entries.reduce<Resources>(
    (sum, entry) => (entry.affordable ? subtractResources(sum, entry.paid) : sum),
    funded ?? {}
  );
  const price = entries.find((entry) => !entry.affordable)?.paid ?? {};
  const missing = Object.entries(shortfall(left, price)) as [ResourceId, number][];
  return offer(
    "replenish",
    refused({ code: "resources-short", short: missing.map(([resourceId, amount]) => ({ amount, resourceId })) }),
    canTake
  );
}

/**
 * The missions these aircraft fly, the default first: each mission scored by its average place in
 * the aircraft's types' lists (the first of a list is its type's default), the lower first, ties in the
 * order the aircraft are met. One type gives its list as written.
 */
function missionsByDefault(
  scenario: Scenario,
  view: GameState,
  aircraft: readonly UnitState[]
): readonly AirMissionKind[] {
  const places = new Map<AirMissionKind, number[]>();
  for (const unit of aircraft) {
    (findTypeOfUnit(scenario, view.raised, unit.id)?.air?.missions ?? []).forEach((mission, place) => {
      places.set(mission, [...(places.get(mission) ?? []), place]);
    });
  }
  const average = (mission: AirMissionKind): number => {
    const found = places.get(mission) ?? [];
    return found.reduce((sum, place) => sum + place, 0) / found.length;
  };
  return [...places.keys()].sort((a, b) => average(a) - average(b));
}

/**
 * The aircraft's own actions. Move (a rebase) for those whose type takes Move
 * orders, when `alone` (no ground units chosen with them); then each mission one of them flies,
 * for the aircraft whose type flies it, available for those that can fly this turn; and, when
 * `alone`, Disband.
 */
function aircraftActions(
  scenario: Scenario,
  view: GameState,
  aircraft: readonly UnitState[],
  alone: boolean
): readonly ActionOffer[] {
  const problem = (unit: UnitState): Refusal | undefined => flightProblem(scenario, view, unit);
  const movers = aircraft.filter((unit) => canMove(scenario, view, unit.id));
  const listed = missionsByDefault(scenario, view, aircraft);
  const missions = listed.flatMap((mission): ActionOffer[] => {
    const flyers = aircraft.filter(
      (unit) => findTypeOfUnit(scenario, view.raised, unit.id)?.air?.missions.includes(mission) === true
    );
    return [eligible(mission, flyers, problem)];
  });
  return [
    ...(alone && movers.length > 0 ? [eligible("move", movers, problem)] : []),
    ...missions,
    ...(alone ? [disbandOffer(scenario, view, aircraft)] : [])
  ];
}

/** Whether the faction holds the territory, shares it, or not. */
export function groundOf(
  view: GameState,
  factionId: FactionId,
  territoryId: TerritoryId
): "friendly" | "contested" | "enemy" {
  const control = view.control[territoryId];
  if (control?.kind === "controlled" && control.factionId === factionId) return "friendly";
  return control?.kind === "contested" && control.factionIds.includes(factionId) ? "contested" : "enemy";
}

/**
 * What the place itself offers. Invade on enemy or contested ground and Reinforce
 * on the faction's own or contested ground, available when a force can reach it; Recruit and
 * Build where the faction holds ground.
 */
function placeActions(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  territoryId: TerritoryId,
  planned: readonly Order[]
): readonly ActionOffer[] {
  const ground = groundOf(view, factionId, territoryId);
  const forces = forcesFor(scenario, view, factionId, territoryId, planned).filter((force) => force.availability.ok);
  const sendable = unitsOf(
    view,
    forces.flatMap((force) => force.unitIds)
  );
  const send = (kind: "invade" | "reinforce"): ActionOffer =>
    offer(kind, sendable.length > 0 ? available : refused({ code: "out-of-reach" }), sendable);
  const sites = subTerritoriesOf(scenario, territoryId).filter(
    (sub) => view.subTerritories[sub.id]?.holder === factionId
  );
  const holds = ground !== "enemy" || sites.length > 0;
  const offers: ActionOffer[] = [];
  if (ground !== "friendly") offers.push(send("invade"));
  if (ground !== "enemy") offers.push(send("reinforce"));
  if (scenario.recruitment !== undefined && holds) {
    const site = recruitSiteProblem(scenario, view, factionId, territoryId);
    const slots = recruitSlots(scenario, view, territoryId);
    const used = planned.filter(
      (order) => order.kind === "recruit" && order.factionId === factionId && order.territoryId === territoryId
    ).length;
    offers.push(
      offer(
        "recruit",
        site !== undefined ? refused(site) : used >= slots ? refused({ code: "recruit-slots-full", slots }) : available,
        []
      )
    );
  }
  if (
    scenario.rules.economy !== "none" &&
    sites.some((sub) => allProjects(scenario).some((project) => possibleHere(scenario, sub, project)))
  ) {
    offers.push(
      offer("build", isContested(scenario, view, territoryId) ? refused({ code: "build-contested" }) : available, [])
    );
  }
  return offers;
}
