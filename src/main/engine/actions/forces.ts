import { onGroundBoard, unitKind } from "../units/lookup";
import { placeIds } from "../lookup";
import { estimateAttack } from "../combat/estimate";
import { carrierCapacity } from "../movement/allowance";
import { routesOfMoves } from "../movement/transit";
import {
  isMoveOrder,
  type FactionId,
  type GameState,
  type MoveOrder,
  type Order,
  type Scenario,
  type TerritoryId,
  type UnitId,
  type WithdrawOrder
} from "../types";
import { canFight } from "../units/fighting";
import { canMove, unitsIn, withExtra } from "./plan";
import { type Destination, destinations } from "./routes";
import type { ForceOffer, Operation } from "./types";

/** Invade and Reinforce: target first, the forces that can be sent, and one estimate for all that is sent. */

/**
 * Target first: for each territory where the faction has ground units (in scenario order), the
 * units there that can reach `target` together this turn, with their routes. All of them when
 * they can; else, in turn, each unit that can fight (with the territory's trucks when it needs
 * them), then the others, kept while the force still reaches it. Every force listed can go.
 */
export function forcesFor(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  target: TerritoryId,
  planned: readonly Order[]
): readonly ForceOffer[] {
  return placeIds(scenario).flatMap((id): ForceOffer[] => {
    if (id === target) return [];
    const ground = unitsIn(view, factionId, id)
      .filter((unit) => unitKind(scenario, view.raised, unit.id) !== "air" && canMove(scenario, view, unit.id))
      .map((unit) => unit.id);
    const force = ground.length === 0 ? undefined : forceFrom(scenario, view, factionId, id, ground, target, planned);
    return force === undefined ? [] : [force];
  });
}

function forceFrom(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  from: TerritoryId,
  ground: readonly UnitId[],
  target: TerritoryId,
  planned: readonly Order[]
): ForceOffer | undefined {
  const reach = (unitIds: readonly UnitId[]): Destination | undefined =>
    destinations(scenario, view, factionId, from, unitIds, planned, target)[0];
  const offer = (unitIds: readonly UnitId[], { availability, routes }: Destination): ForceOffer => ({
    availability,
    from,
    routes,
    unitIds
  });
  const whole = reach(ground);
  if (whole !== undefined && whole.routes.length > 0) return offer(ground, whole);
  const fights = (id: UnitId): boolean => canFight(scenario, view.raised, id);
  const carriers = ground.filter((id) => carrierCapacity(scenario, view, id) > 0);
  let group: readonly UnitId[] = [];
  let found: Destination | undefined;
  for (const id of [...ground.filter(fights), ...ground.filter((each) => !fights(each))]) {
    if (group.includes(id)) continue;
    const trials = [
      [...group, id],
      ...(fights(id) && carriers.length > 0 ? [[...new Set([...group, id, ...carriers])]] : [])
    ];
    for (const trial of trials) {
      const destination = reach(trial);
      if (destination !== undefined && destination.routes.length > 0) {
        group = trial;
        found = destination;
        break;
      }
    }
  }
  return found === undefined ? undefined : offer(group, found);
}

/**
 * One estimate for everything the faction sends to `target`: every Move and
 * Withdraw order there in the plan with `extra` given (a unit `extra` orders elsewhere is not
 * counted), on the legs each carries, with the aircraft on Air Support there. Undefined when
 * no ground unit is sent.
 */
export function operationOn(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  target: TerritoryId,
  planned: readonly Order[],
  extra: readonly Order[] = []
): Operation | undefined {
  const orders = withExtra(planned, extra).filter((order) => order.factionId === factionId);
  const own = (unitId: UnitId): boolean => view.units[unitId]?.factionId === factionId;
  const sent = orders.filter(
    (order): order is MoveOrder | WithdrawOrder =>
      (order.kind === "move" || order.kind === "withdraw") &&
      order.to === target &&
      own(order.unitId) &&
      onGroundBoard(scenario, view.raised, order.unitId)
  );
  const unitIds = sent.map((order) => order.unitId);
  const aircraftIds = orders.flatMap((order) =>
    order.kind === "air-mission" &&
    order.mission.kind === "support" &&
    order.mission.territoryId === target &&
    own(order.unitId)
      ? [order.unitId]
      : []
  );
  if (unitIds.length === 0) return undefined;
  const estimate = estimateAttack(
    scenario,
    view,
    factionId,
    unitIds,
    target,
    aircraftIds,
    routesOfMoves(scenario, view, sent.filter(isMoveOrder))
  );
  return { aircraftIds, estimate, target, unitIds };
}
