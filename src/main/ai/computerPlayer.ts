import type { RandomSource } from "../engine/random";
import type { FactionId, GameState, Order, PlayerSubmission, Scenario } from "../engine/types";
import { viewFor } from "../engine/visibility";
import { planAirMissions } from "./orders/air-mission";
import { planBuilds } from "./orders/build";
import { planGeneralMoves } from "./orders/general";
import { planManifest } from "./manifest/plan";
import { planMoves } from "./orders/move";
import type { ComputerPlayerContext, OrderPlanner, PlanningContext } from "./orders/planner";
import { planDisbands } from "./orders/disband";
import { planRecruits } from "./orders/recruit";
import { planSeaMoves, planShips } from "./orders/sea";
import { planRebases } from "./orders/rebase";
import { planReplenishment } from "./orders/replenish";
import { planSackings } from "./orders/sack";
import { consentVerdict } from "../engine/diplomacy/consent";
import { holdOnly, holdsThisTurn } from "./stance";
import { planWithdrawals } from "./orders/withdraw";

export type { ComputerPlayerContext } from "./orders/planner";
export { legalMoves } from "./orders/move";

/**
 * The planners in the order they run, one per order kind. Each sees the orders the
 * earlier ones chose, so a later planner can avoid ordering a unit twice.
 */
const planners: readonly OrderPlanner<Order>[] = [
  planMoves,
  planSeaMoves,
  planWithdrawals,
  planDisbands,
  planReplenishment,
  planRecruits,
  planShips,
  planBuilds,
  planAirMissions,
  planSackings,
  planGeneralMoves,
  planRebases,
  planManifest
];

/**
 * A computer player's whole submission. It plans on its own view of the board (hidden
 * balances stay hidden) with the weights of its profile (`ai.profiles`). The move planner
 * is `orders/move.ts`.
 */
export function generateComputerSubmission(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  random: RandomSource,
  memory: ComputerPlayerContext = {}
): PlayerSubmission {
  const view = viewFor(scenario, state, factionId);
  let planned: readonly Order[] = [];
  for (const planner of planners) {
    const context: PlanningContext = { factionId, memory, planned, random, scenario, state: view };
    planned = [...planned, ...planner(context)];
  }
  const held = holdsThisTurn(scenario, state, factionId);
  // The consent rule: no move or mission against a side it has no case for war against (the unit stays).
  const consented = planned.filter((order) => consentVerdict(scenario, state, order)?.ok !== false);
  return { factionId, orders: held ? holdOnly(scenario, state, factionId, consented) : consented };
}
