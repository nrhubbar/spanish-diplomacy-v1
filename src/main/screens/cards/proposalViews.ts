import type { TargetOffer } from "../../engine/actions";
import type { AirMissionOrder, MoveOrder, Scenario, TerritoryId } from "../../engine/types";
import {
  disbandForecast,
  flyForecast,
  type ForecastView,
  moveForecast,
  raidTerritoryRows,
  sackForecast,
  type TargetRequest,
  type TargetRow,
  targetRows,
  withdrawForecast
} from "../../presentation/orders/forecast";
import {
  chosenRoute,
  offerFor,
  placeOf,
  planOrders,
  type PlanningSession,
  proposalForces,
  proposalMission,
  proposalOrders,
  proposalTargets,
  raidPreview,
  targetTerritory
} from "../../state/planning";

/**
 * The open proposal as the cards and the map read it: its target rows (numbered as their pins),
 * its forecast, and the pins. One reading for both, so a row and its pin are the same target.
 */

/** The target request of the open proposal, if it lists targets. */
function requestOf(session: PlanningSession): TargetRequest | undefined {
  const { proposal } = session.draft.cursor;
  const from = placeOf(session);
  if (proposal === undefined || from === undefined) return undefined;
  if (proposal.action === "move" || proposal.action === "withdraw")
    return { from, kind: proposal.action, unitIds: proposal.unitIds };
  const [unitId] = proposal.unitIds;
  const mission = proposalMission(proposal);
  return mission !== undefined && unitId !== undefined ? { kind: "fly", mission, unitId } : undefined;
}

/** A raid whose territory is chosen lists that territory's districts. */
function raidTerritory(scenario: Scenario, session: PlanningSession): TerritoryId | undefined {
  const { proposal } = session.draft.cursor;
  return proposal?.action === "raid" && proposal.target?.kind === "territory"
    ? targetTerritory(scenario, proposal.target)
    : undefined;
}

/** The rows of the open target list: targets, a raid's territories, or the districts of the one chosen. */
export function targetRowsOf(scenario: Scenario, session: PlanningSession): readonly TargetRow[] {
  const request = requestOf(session);
  if (request === undefined) return [];
  const {
    factionId,
    game: { state }
  } = session;
  const offers = proposalTargets(scenario, session);
  const planned = planOrders(session.draft.plan);
  if (request.kind === "fly" && request.mission === "raid") {
    const territoryId = raidTerritory(scenario, session);
    if (territoryId === undefined) return raidTerritoryRows(scenario, state, factionId, offers);
    return targetRows(
      scenario,
      state,
      factionId,
      request,
      offers.filter((offer: TargetOffer) => targetTerritory(scenario, offer.target) === territoryId),
      planned
    );
  }
  return targetRows(scenario, state, factionId, request, offers, planned);
}

/** Whether the open proposal is choosing from a target list (its forecast not yet open). */
export function choosingTarget(scenario: Scenario, session: PlanningSession): boolean {
  const { proposal } = session.draft.cursor;
  if (proposal === undefined || requestOf(session) === undefined) return false;
  return proposal.target === undefined || raidTerritory(scenario, session) !== undefined;
}

/** The open proposal's forecast, once it is complete. */
export function forecastOf(scenario: Scenario, session: PlanningSession): ForecastView | undefined {
  const { proposal } = session.draft.cursor;
  const from = placeOf(session);
  if (proposal === undefined || from === undefined) return undefined;
  const {
    factionId,
    game: { state }
  } = session;
  const planned = planOrders(session.draft.plan);
  const orders = proposalOrders(scenario, session);
  switch (proposal.action) {
    case "move": {
      if (proposal.target?.kind !== "territory" || orders.length === 0) return undefined;
      const route = chosenRoute(proposal, offerFor(proposalTargets(scenario, session), proposal.target));
      return moveForecast(
        scenario,
        state,
        factionId,
        "move",
        proposal.target.territoryId,
        planned,
        orders as readonly MoveOrder[],
        route
      );
    }
    case "withdraw":
      return proposal.target?.kind === "territory"
        ? withdrawForecast(scenario, state, factionId, from, proposal.target.territoryId, planned, orders)
        : undefined;
    case "invade":
    case "reinforce":
      return moveForecast(scenario, state, factionId, proposal.action, from, planned, orders as readonly MoveOrder[]);
    case "disband":
      return disbandForecast(scenario, state, factionId, proposal.unitIds, planned);
    case "sack":
      return proposal.unitIds[0] === undefined ? undefined : sackForecast(scenario, proposal.unitIds[0]);
    case "patrol":
    case "support":
    case "raid":
    case "recon": {
      const [order] = orders as readonly AirMissionOrder[];
      if (order === undefined) return undefined;
      const raid =
        order.mission.kind === "raid"
          ? raidPreview(scenario, state, order.unitId, order.mission.subTerritoryId)
          : undefined;
      return flyForecast(scenario, state, factionId, order, planned, raid);
    }
    default:
      return undefined;
  }
}

/** The forecast on top of a place's invasion: the units ticked so far, and those already ordered there. */
export function invadeViewOf(scenario: Scenario, session: PlanningSession, territoryId: TerritoryId): ForecastView {
  const orders = session.draft.cursor.proposal?.action === "invade" ? proposalOrders(scenario, session) : [];
  return moveForecast(
    scenario,
    session.game.state,
    session.factionId,
    "invade",
    territoryId,
    planOrders(session.draft.plan),
    orders as readonly MoveOrder[]
  );
}

/**
 * The map's numbered pins: each available target of the open list at its territory, or each
 * force of Invade and Reinforce where it stands, by the same number as its row.
 */
export function mapPins(
  scenario: Scenario,
  session: PlanningSession,
  rows: readonly TargetRow[]
): ReadonlyMap<TerritoryId, number> {
  const { proposal } = session.draft.cursor;
  if (proposal?.action === "invade" || proposal?.action === "reinforce") {
    return new Map(proposalForces(scenario, session).map((force, index) => [force.from, index + 1]));
  }
  if (!choosingTarget(scenario, session)) return new Map();
  const pins = new Map<TerritoryId, number>();
  for (const row of rows) {
    if (row.reason === undefined && !pins.has(row.territoryId)) pins.set(row.territoryId, row.number);
  }
  return pins;
}
