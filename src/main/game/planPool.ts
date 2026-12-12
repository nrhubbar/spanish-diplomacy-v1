import type { GameState, Order, Scenario, ScenarioId } from "../engine/types";
import { type PlanJob, type Planner, planOne, type PlanRequest } from "./planning";

/**
 * A browser's computer players, each planning in a worker of its own (`planWorker.ts`), so the
 * screen stays live while they think. A turn's seats are handed out together, as many at once as
 * there are workers; the turn goes on when the last is done. Every worker loads the scenarios
 * itself (their rules carry functions, which cannot be posted) and refuses a job made on other
 * data than its own.
 */

/** One seat's planning, as posted to a worker. */
export interface PlanMessage {
  readonly id: number;
  readonly job: PlanJob;
  readonly planningEntropy: string;
  readonly scenarioId: ScenarioId;
  readonly scenarioVersion: string;
  readonly state: GameState;
}

/** A worker's answer: the seat's orders, or why it could not plan them. */
export type PlanAnswer =
  | { readonly id: number; readonly ok: true; readonly orders: readonly Order[] }
  | { readonly error: string; readonly id: number; readonly ok: false };

/** The part of a `Worker` the pool uses. */
export interface PlanWorker {
  onerror: ((event: unknown) => void) | null;
  onmessage: ((event: { readonly data: PlanAnswer }) => void) | null;
  postMessage: (message: PlanMessage) => void;
  terminate: () => void;
}

/** What a worker does with a message: plans the seat on its own copy of the scenario. */
export function answerPlan(
  lookup: (id: ScenarioId) => { readonly scenario: Scenario; readonly version: string },
  message: PlanMessage
): PlanAnswer {
  try {
    const { scenario, version } = lookup(message.scenarioId);
    if (version !== message.scenarioVersion)
      return { error: `scenario data ${version} is not ${message.scenarioVersion}`, id: message.id, ok: false };
    return { id: message.id, ok: true, orders: planOne(scenario, message, message.job) };
  } catch (error) {
    return { error: String(error), id: message.id, ok: false };
  }
}

/** Workers to keep: one core is left to the screen, and a phone's memory sets a ceiling. */
export function poolSize(cores: number | undefined): number {
  return Math.max(1, Math.min(maxWorkers, (cores ?? 2) - 1));
}

const maxWorkers = 8;

export interface PlanPool {
  readonly planner: Planner;
  /** Starts every worker now, so each has loaded the scenarios before the first turn needs it. */
  readonly warm: () => void;
  readonly close: () => void;
}

interface Task {
  readonly message: PlanMessage;
  readonly reject: (error: Error) => void;
  readonly resolve: (orders: readonly Order[]) => void;
}

interface Slot {
  readonly worker: PlanWorker;
  task: Task | undefined;
}

export function createPlanPool({
  size,
  spawn,
  version
}: {
  readonly size: number;
  readonly spawn: () => PlanWorker;
  /** The version of the scenario data the host plays, which every worker must have too. */
  readonly version: (id: ScenarioId) => string;
}): PlanPool {
  const slots: Slot[] = [];
  const waiting: Task[] = [];
  let ids = 0;
  let dead = false;

  const give = (slot: Slot): void => {
    const task = waiting.shift();
    slot.task = task;
    if (task !== undefined) slot.worker.postMessage(task.message);
  };
  const open = (): Slot => {
    const slot: Slot = { task: undefined, worker: spawn() };
    slot.worker.onmessage = ({ data }) => {
      const { task } = slot;
      if (task?.message.id !== data.id) return;
      if (data.ok) task.resolve(data.orders);
      else task.reject(new Error(data.error));
      give(slot);
    };
    // A worker that fails (most often one that cannot load) would fail again: the pool closes, every
    // seat it holds is refused, and from then on it refuses at once, so the host plans in-process.
    slot.worker.onerror = () => {
      dead = true;
      const held = [...slots.flatMap((each) => (each.task === undefined ? [] : [each.task])), ...waiting.splice(0)];
      for (const each of slots.splice(0)) each.worker.terminate();
      for (const task of held) task.reject(new Error("A planning worker failed."));
    };
    slots.push(slot);
    return slot;
  };
  const run = (message: PlanMessage): Promise<readonly Order[]> =>
    new Promise((resolve, reject) => {
      waiting.push({ message, reject, resolve });
      const idle = slots.find((slot) => slot.task === undefined) ?? (slots.length < size ? open() : undefined);
      if (idle !== undefined) give(idle);
    });

  const planner: Planner = async (request: PlanRequest) => {
    if (dead) throw new Error("The planning workers failed.");
    const scenarioVersion = version(request.scenarioId);
    const orders = await Promise.all(
      request.jobs.map((job) => {
        ids += 1;
        return run({
          id: ids,
          job,
          planningEntropy: request.planningEntropy,
          scenarioId: request.scenarioId,
          scenarioVersion,
          state: request.state
        });
      })
    );
    return Object.fromEntries(request.jobs.map((job, index) => [job.factionId, orders[index] ?? []]));
  };

  return {
    close: () => {
      for (const slot of slots.splice(0)) slot.worker.terminate();
    },
    planner,
    warm: () => {
      while (!dead && slots.length < size) open();
    }
  };
}
