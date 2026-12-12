import { describe, expect, it } from "vitest";
import type { Order, ScenarioId } from "../../main/engine/types";
import {
  answerPlan,
  createPlanPool,
  type PlanAnswer,
  type PlanMessage,
  type PlanWorker,
  poolSize
} from "../../main/game/planPool";
import { planInProcess, type PlanRequest } from "../../main/game/planning";
import { createGameSteps } from "../../main/game/service";
import type { GameId, Seat } from "../../main/game/types";
import { seededEntropy } from "../../sim/entropy";
import { shippedRegistry, spainId } from "../support/support";

// A browser's computer players plan in workers: every seat of a turn handed out at once, as
// many at a time as there are workers, the turn going on when the last answers.

const { scenario, version } = shippedRegistry().require(spainId);

/** The first turn's planning request of a game of three computers. */
function firstRequest(): PlanRequest {
  const seats = Object.fromEntries(scenario.factions.map((entry): [string, Seat] => [entry.id, { kind: "computer" }]));
  const steps = createGameSteps(
    scenario,
    { gameId: "g" as GameId, scenarioVersion: version, seats, timerMinutes: 0 },
    0,
    seededEntropy(4)()
  );
  const first = steps.next();
  if (first.done === true) throw new Error("fixture");
  return first.value;
}

class FakeWorker implements PlanWorker {
  onerror: PlanWorker["onerror"] = null;
  onmessage: PlanWorker["onmessage"] = null;
  readonly posted: PlanMessage[] = [];
  terminated = false;
  postMessage(message: PlanMessage): void {
    this.posted.push(message);
  }
  terminate(): void {
    this.terminated = true;
  }
  /** Answers its latest message as a worker would. */
  answer(change: (answer: PlanAnswer) => PlanAnswer = (answer) => answer): void {
    const message = this.posted.at(-1);
    if (message === undefined) throw new Error("nothing posted");
    this.onmessage?.({ data: change(answerPlan(() => ({ scenario, version }), message)) });
  }
}

function pool(size: number) {
  const workers: FakeWorker[] = [];
  const made = createPlanPool({
    size,
    spawn: () => {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker;
    },
    version: () => version
  });
  return { ...made, workers };
}

describe("the planning pool", () => {
  it("hands out as many seats at once as it has workers, and gives the rest as they free up", async () => {
    const request = firstRequest();
    expect(request.jobs).toHaveLength(3);
    const { planner, workers } = pool(2);
    const planned = planner(request);
    expect(workers.map((worker) => worker.posted.length)).toEqual([1, 1]);
    // The second finishes first; its worker takes the third seat.
    workers[1]?.answer();
    expect(workers.map((worker) => worker.posted.length)).toEqual([1, 2]);
    workers[1]?.answer();
    workers[0]?.answer();
    expect(await planned).toEqual(planInProcess(scenario, request));
  });

  it("starts every worker when warmed, and stops them all when closed", () => {
    const { close, warm, workers } = pool(3);
    warm();
    warm();
    expect(workers).toHaveLength(3);
    close();
    expect(workers.every((worker) => worker.terminated)).toBe(true);
  });

  it("refuses the turn when a worker cannot plan a seat", async () => {
    const { planner, workers } = pool(4);
    const planned = planner(firstRequest());
    workers[0]?.answer((answer) => ({ error: "no", id: answer.id, ok: false }));
    await expect(planned).rejects.toThrow("no");
  });

  it("ignores an answer to a seat its worker is not planning", async () => {
    const request = { ...firstRequest(), jobs: firstRequest().jobs.slice(0, 1) };
    const { planner, workers } = pool(1);
    const planned = planner(request);
    workers[0]?.answer((answer) => ({ ...answer, id: answer.id + 100 }));
    workers[0]?.answer();
    expect(Object.keys(await planned)).toEqual([request.jobs[0]?.factionId]);
  });

  it("closes for good when a worker fails: its seats are refused, and every later turn at once", async () => {
    const { planner, warm, workers } = pool(2);
    const planned = planner(firstRequest());
    workers[0]?.onerror?.(new Event("error"));
    expect(workers.every((worker) => worker.terminated)).toBe(true);
    await expect(planned).rejects.toThrow("failed");
    await expect(planner(firstRequest())).rejects.toThrow("failed");
    warm();
    expect(workers).toHaveLength(2);
  });

  it("keeps a core for the screen, at least one worker and at most eight", () => {
    expect([undefined, 1, 2, 4, 64].map(poolSize)).toEqual([1, 1, 1, 3, 8]);
  });
});

describe("a planning worker's answer", () => {
  const message = (): PlanMessage => {
    const request = firstRequest();
    const job = request.jobs[0];
    if (job === undefined) throw new Error("fixture");
    return { ...request, id: 7, job, scenarioVersion: version };
  };

  it("plans the seat on its own copy of the scenario", () => {
    const answer = answerPlan(() => ({ scenario, version }), message());
    expect(answer).toMatchObject({ id: 7, ok: true });
    expect((answer as { orders: readonly Order[] }).orders).toEqual(
      planInProcess(scenario, { ...firstRequest(), jobs: [message().job] })[message().job.factionId]
    );
  });

  it("refuses a seat planned on other data than its own, or a scenario it cannot find", () => {
    expect(answerPlan(() => ({ scenario, version: "older" }), message())).toMatchObject({ id: 7, ok: false });
    const missing = (id: ScenarioId) => {
      throw new Error(`no ${id}`);
    };
    expect(answerPlan(missing, message())).toMatchObject({ error: expect.stringContaining("no"), ok: false });
  });
});
