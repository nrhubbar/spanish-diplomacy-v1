// Turns every available offer of the action queries into the orders it would give, for the sweeps.
import {
  actionsFor,
  buildChoices,
  forcesFor,
  moveOrdersAlong,
  recruitChoices,
  targetsFor
} from "../../main/engine/actions";
import { neighborsOf } from "../../main/engine/lookup";
import { initialGameState } from "../../main/engine/resolution";
import { playComputerGame } from "../../sim/engine";
import { spainWithAir } from "../support/support";
import type { AirMission, FactionId, GameState, Order, Scenario, TerritoryId, UnitId } from "../../main/engine/types";

/** One way to use an offer: what it is, and the orders it gives. */
export interface Given {
  readonly label: string;
  readonly orders: readonly Order[];
}

/** The territories a faction stands in or holds ground in, with their land and sea neighbours. */
export function placesOf(scenario: Scenario, view: GameState, factionId: FactionId): readonly TerritoryId[] {
  const own = new Set<TerritoryId>([
    ...Object.values(view.units)
      .filter((unit) => unit.factionId === factionId)
      .map((unit) => unit.territoryId),
    ...scenario.subTerritories
      .filter((sub) => view.subTerritories[sub.id]?.holder === factionId)
      .map((sub) => sub.territoryId)
  ]);
  const near = [...own].flatMap((id) => neighborsOf(scenario, id).map((neighbor) => neighbor.territoryId));
  return scenario.territories.map(({ id }) => id).filter((id) => own.has(id) || near.includes(id));
}

function unitOrders(
  factionId: FactionId,
  kind: "replenish" | "disband" | "sack",
  unitIds: readonly UnitId[]
): readonly Order[] {
  return unitIds.map((unitId): Order => ({ factionId, kind, unitId }));
}

/** Every order an available offer at this place gives, each target, route, force and choice on its own. */
export function givenAt(
  scenario: Scenario,
  view: GameState,
  factionId: FactionId,
  territoryId: TerritoryId,
  planned: readonly Order[]
): readonly Given[] {
  const given: Given[] = [];
  for (const offer of actionsFor(scenario, view, factionId, { kind: "place", territoryId }, planned)) {
    if (!offer.availability.ok) continue;
    const label = `${offer.kind} at ${territoryId}`;
    switch (offer.kind) {
      case "move":
        for (const target of targetsFor(
          scenario,
          view,
          factionId,
          { from: territoryId, kind: "move", unitIds: offer.unitIds },
          planned
        )) {
          if (!target.availability.ok || target.target.kind !== "territory") continue;
          const to = target.target.territoryId;
          // An aircraft's rebase flies straight there, with no route.
          if (target.routes.length === 0)
            given.push({
              label: `${label} to ${to}`,
              orders: offer.unitIds.map((unitId): Order => ({ factionId, from: territoryId, kind: "move", to, unitId }))
            });
          for (const { route } of target.routes)
            given.push({
              label: `${label} to ${route.to} by ${route.shape}`,
              orders: moveOrdersAlong(factionId, offer.unitIds, route)
            });
        }
        break;
      case "withdraw":
        for (const target of targetsFor(
          scenario,
          view,
          factionId,
          { from: territoryId, kind: "withdraw", unitIds: offer.unitIds },
          planned
        )) {
          if (!target.availability.ok || target.target.kind !== "territory") continue;
          const to = target.target.territoryId;
          given.push({
            label: `${label} to ${to}`,
            orders: offer.unitIds.map((unitId): Order => ({
              factionId,
              from: territoryId,
              kind: "withdraw",
              to,
              unitId
            }))
          });
        }
        break;
      case "replenish":
      case "disband":
      case "sack":
        given.push({ label, orders: unitOrders(factionId, offer.kind, offer.unitIds) });
        break;
      case "patrol":
      case "support":
      case "raid":
      case "recon": {
        const mission = offer.kind;
        for (const unitId of offer.unitIds) {
          for (const target of targetsFor(scenario, view, factionId, { kind: "fly", mission, unitId }, planned)) {
            if (!target.availability.ok) continue;
            const flown: AirMission =
              target.target.kind === "district"
                ? { kind: "raid", subTerritoryId: target.target.subTerritoryId }
                : { kind: mission as Exclude<AirMission["kind"], "raid">, territoryId: target.target.territoryId };
            given.push({
              label: `${label}: ${unitId}`,
              orders: [{ factionId, kind: "air-mission", mission: flown, unitId }]
            });
          }
        }
        break;
      }
      case "invade":
      case "reinforce":
        for (const force of forcesFor(scenario, view, factionId, territoryId, planned)) {
          if (!force.availability.ok) continue;
          for (const { route } of force.routes)
            given.push({
              label: `${label} from ${force.from} by ${route.shape}`,
              orders: moveOrdersAlong(factionId, force.unitIds, route)
            });
        }
        break;
      case "recruit":
        for (const choice of recruitChoices(scenario, view, factionId, territoryId, planned)) {
          if (choice.availability.ok)
            given.push({
              label: `${label}: ${choice.unitTypeId}`,
              orders: [{ factionId, kind: "recruit", territoryId, unitTypeId: choice.unitTypeId }]
            });
        }
        break;
      case "build":
        for (const choice of buildChoices(scenario, view, factionId, territoryId, planned)) {
          if (choice.availability.ok)
            given.push({
              label: `${label}: ${choice.subTerritoryId}`,
              orders: [{ factionId, kind: "build", project: choice.project, subTerritoryId: choice.subTerritoryId }]
            });
        }
        break;
      case "dig-in":
        // Dig in gives no order: it clears the units' own.
        break;
    }
  }
  return given;
}

/** Spain after three turns of the computer player: armies spread, money spent, works dug. */
let midGame: GameState | undefined;
export function spainMidGame(): GameState {
  if (midGame !== undefined) return midGame;
  let last = initialGameState(spainWithAir());
  playComputerGame(spainWithAir(), 1936, 3, ({ result }) => {
    // The game service opens the next turn.
    last = { ...result.finalState, turnNumber: result.finalState.turnNumber + 1 };
  });
  midGame = last;
  return last;
}
