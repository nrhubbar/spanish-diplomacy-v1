import { type ComputerPlayerContext, generateComputerSubmission } from "../ai/computerPlayer";
import { entropyRolls, fromHex } from "../engine/rolls";
import type { FactionId, GameState, Order, Scenario, ScenarioId } from "../engine/types";
import type { TurnRecord } from "./types";

/**
 * The computer players' planning, cut out of the opening of a turn so a host can run it where it
 * likes. Each computer plans alone, on the same board, from its own dice stream (keyed by the turn
 * and its faction's place in the scenario), and sees nothing another plans: the order they run in,
 * and whether they run at once, changes nothing. A browser hands them to its workers together; the
 * server and the tests plan them here, one after another.
 */

/** One computer seat's planning: everything it plans from besides the board. */
export interface PlanJob {
  readonly factionId: FactionId;
  /** Its faction's place in `scenario.factions`: its dice stream. */
  readonly factionIndex: number;
  /** The outcomes its faction saw, turn by turn. */
  readonly history: readonly TurnRecord["outcomes"][];
}

/** A turn waiting on its computer players: the board they plan on, the turn's planning bytes, and a job each. */
export interface PlanRequest {
  readonly jobs: readonly PlanJob[];
  /** The hex of the turn's planning bytes. */
  readonly planningEntropy: string;
  readonly scenarioId: ScenarioId;
  readonly state: GameState;
}

/** The orders each computer seat planned. */
export type Planned = Readonly<Partial<Record<FactionId, readonly Order[]>>>;

/** Work that may stop to have computer players plan, and goes on with their orders. */
export type Steps<Result> = Generator<PlanRequest, Result, Planned>;

/** Plans the computer players a request names, each on its own (the host's way to answer it). */
export type Planner = (request: PlanRequest) => Promise<Planned>;

/** The memory a computer player plans with: the outcomes its faction saw, and the last turn's. */
export function plannerMemory(history: PlanJob["history"]): ComputerPlayerContext {
  const previousOutcomes = history.at(-1);
  return { history, ...(previousOutcomes === undefined ? {} : { previousOutcomes }) };
}

/** One computer seat's orders: what a worker runs. */
export function planOne(
  scenario: Scenario,
  request: Pick<PlanRequest, "planningEntropy" | "state">,
  job: PlanJob
): readonly Order[] {
  const { state } = request;
  return generateComputerSubmission(
    scenario,
    state,
    job.factionId,
    entropyRolls(fromHex(request.planningEntropy)).computer(state.turnNumber, job.factionIndex),
    plannerMemory(job.history)
  ).orders;
}

/** Every seat of the request planned here, in turn. */
export function planInProcess(scenario: Scenario, request: PlanRequest): Planned {
  return Object.fromEntries(request.jobs.map((job) => [job.factionId, planOne(scenario, request, job)]));
}

/** Runs the steps to the end, planning every stop here. */
export function runSync<Result>(scenario: Scenario, steps: Steps<Result>): Result {
  let next = steps.next();
  while (next.done !== true) next = steps.next(planInProcess(scenario, next.value));
  return next.value;
}

/**
 * Runs the steps to the end, each stop planned by `planner`: all of its seats at once, going on when
 * the last is done. Work that never stops is done here and now, and its result is returned as it is.
 */
export function runPlanned<Result>(steps: Steps<Result>, planner: Planner): Result | Promise<Result> {
  const first = steps.next();
  return first.done === true ? first.value : planAll(steps, first.value, planner);
}

async function planAll<Result>(steps: Steps<Result>, first: PlanRequest, planner: Planner): Promise<Result> {
  let request = first;
  for (;;) {
    const planned = await planner(request);
    // In the scenario's order, whatever order they finished in: the orders go on to diplomacy keyed so.
    const next = steps.next(
      Object.fromEntries(request.jobs.map((job) => [job.factionId, planned[job.factionId] ?? []]))
    );
    if (next.done === true) return next.value;
    request = next.value;
  }
}
