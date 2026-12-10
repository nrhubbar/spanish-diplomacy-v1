import { subTerritoriesOf } from "../lookup";
import { findTypeOfUnit } from "../units/lookup";
import { territoriesWithin } from "../air/pieces";
import { flightProblem, validateAirMission } from "../air/validation";
import { withdrawRoutes } from "../partition/paths";
import { validateWithdrawOrder } from "../partition/orders";
import type { AirMission, FactionId, GameState, Order, Scenario, TerritoryId, UnitId } from "../types";
import { available, refused } from "./plan";
import { destinations, flies, relationTo } from "./routes";
import type { TargetOffer, TargetRequest } from "./types";

/** Where a Move (an aircraft's: a rebase), a Withdraw or an air mission can go from this subject. */
export function targetsFor(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  request: TargetRequest,
  planned: readonly Order[]
): readonly TargetOffer[] {
  switch (request.kind) {
    case "move": {
      const rebase = flies(scenario, view, request.unitIds);
      return destinations(scenario, view, factionId, request.from, request.unitIds, planned).map(
        ({ availability, routes, to }): TargetOffer => ({
          availability,
          relation: rebase ? "rebase" : relationTo(scenario, view, factionId, to, request.unitIds),
          routes,
          target: { kind: "territory", territoryId: to }
        })
      );
    }
    case "withdraw":
      return withdrawTargets(scenario, view, factionId, request.from, request.unitIds);
    case "fly":
      return missionTargets(scenario, view, factionId, request.unitId, request.mission, planned);
  }
}

/** Each neighbouring territory held whole that every unit can withdraw to through its own districts. */
function withdrawTargets(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  from: TerritoryId,
  unitIds: readonly UnitId[]
): readonly TargetOffer[] {
  if (
    unitIds.length === 0 ||
    !unitIds.every((id) => view.units[id]?.factionId === factionId && view.units[id].territoryId === from)
  )
    return [];
  return withdrawRoutes(scenario, view, factionId, from, unitIds).map(({ to }): TargetOffer => {
    const refusal = unitIds
      .map((unitId) => validateWithdrawOrder(scenario, view, { factionId, from, kind: "withdraw", to, unitId }))
      .find((verdict) => !verdict.ok);
    return {
      availability: refusal === undefined ? available : refused(refusal.refusal),
      relation: "withdraw",
      routes: [],
      target: { kind: "territory", territoryId: to }
    };
  });
}

/** The faction's aircraft planned on Air Support over the territory, this one left out. */
function supportOver(
  planned: readonly Order[],
  factionId: FactionId,
  territoryId: TerritoryId,
  except: UnitId
): number {
  return planned.filter(
    (order) =>
      order.kind === "air-mission" &&
      order.factionId === factionId &&
      order.unitId !== except &&
      order.mission.kind === "support" &&
      order.mission.territoryId === territoryId
  ).length;
}

/**
 * Every target of the mission in the aircraft's range that the mission's own check takes,
 * nearest first, then in scenario order; a raid targets districts. They are refused while the
 * aircraft can't fly, and Air Support over a territory the plan already sends the scenario's
 * most counted aircraft to (more would not count).
 */
function missionTargets(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  unitId: UnitId,
  kind: AirMission["kind"],
  planned: readonly Order[]
): readonly TargetOffer[] {
  const unit = view.units[unitId];
  const range = findTypeOfUnit(scenario, view.raised, unitId)?.air?.range;
  if (unit?.factionId !== factionId || range === undefined) return [];
  const grounded = flightProblem(scenario, view, unit);
  const order = scenario.territories.map(({ id }) => id);
  const reach = [...territoriesWithin(scenario, unit.territoryId, range)].sort(
    ([a, near], [b, far]) => near - far || order.indexOf(a) - order.indexOf(b)
  );
  const max = scenario.air?.supportMax;
  return reach.flatMap(([territoryId]): TargetOffer[] => {
    const missions: readonly (readonly [AirMission, TargetOffer["target"]])[] =
      kind === "raid"
        ? subTerritoriesOf(scenario, territoryId).map(
            (sub) =>
              [
                { kind, subTerritoryId: sub.id },
                { kind: "district", subTerritoryId: sub.id }
              ] as const
          )
        : [
            [
              { kind, territoryId },
              { kind: "territory", territoryId }
            ] as const
          ];
    return missions.flatMap(([mission, target]): TargetOffer[] => {
      if (!validateAirMission(scenario, view, { factionId, kind: "air-mission", mission, unitId }).ok) return [];
      const full =
        kind === "support" && max !== undefined && supportOver(planned, factionId, territoryId, unitId) >= max;
      const availability =
        grounded !== undefined ? refused(grounded) : full ? refused({ code: "support-full", max }) : available;
      return [{ availability, relation: "mission", routes: [], target }];
    });
  });
}
