import { describe, expect, it, vi } from "vitest";
import type { FactionId } from "../../main/engine/types";
import type { CreateGame, GameEvent } from "../../main/game/client";
import { createLocalHost, type LocalHost } from "../../main/game/localHost";
import {
  planInProcess,
  type Planner,
  planOne,
  type PlanRequest,
  runPlanned,
  type Steps
} from "../../main/game/planning";
import type { GameRecord, PlayerCommand } from "../../main/game/types";
import { seededEntropy } from "../../sim/entropy";
import { faction, shippedRegistry, spainId } from "../support/support";

// The computer players may plan anywhere, in any order, at once: the game comes out the same,
// and the host's commands keep their order while they plan.

const lookup = (id: Parameters<ReturnType<typeof shippedRegistry>["require"]>[0]) => shippedRegistry().require(id);
const { scenario } = lookup(spainId);
const republic = faction("republic");

const create: CreateGame = {
  assignments: { north: "computer", republic: "local-human", south: "computer" } as never,
  kind: "create",
  scenarioId: spainId,
  timerMinutes: 0
};

const endTurn = (record: GameRecord, factionId: FactionId = republic): PlayerCommand => ({
  factionId,
  kind: "end-turn",
  orders: [],
  revision: 1,
  turnNumber: record.state.turnNumber
});

function hostWith(planner?: Planner): { events: GameEvent[]; host: LocalHost } {
  const events: GameEvent[] = [];
  const host = createLocalHost({
    entropy: seededEntropy(3),
    now: () => 1000,
    scenario: lookup,
    ...(planner === undefined ? {} : { planner })
  });
  host.subscribe((event) => events.push(event));
  return { events, host };
}

/** Plans on a copy of what was posted, as a worker does, the seats in reverse. */
const elsewhere: Planner = (request) => {
  const posted = structuredClone(request);
  return Promise.resolve(
    Object.fromEntries([...posted.jobs].reverse().map((job) => [job.factionId, planOne(scenario, posted, job)]))
  );
};

/** A planner that holds each request until the test lets it go. */
function held(): { readonly planner: Planner; readonly release: () => void; readonly waiting: PlanRequest[] } {
  const waiting: PlanRequest[] = [];
  const answers: (() => void)[] = [];
  return {
    planner: (request) =>
      new Promise((resolve) => {
        waiting.push(request);
        answers.push(() => {
          resolve(planInProcess(scenario, request));
        });
      }),
    release: () => {
      answers.shift()?.();
    },
    waiting
  };
}

async function turnOf(host: LocalHost, turnNumber: number): Promise<GameRecord> {
  await vi.waitFor(() => {
    expect(host.record()?.state.turnNumber).toBe(turnNumber);
  });
  return host.record()!;
}

async function play(planner?: Planner): Promise<GameRecord> {
  const { host } = hostWith(planner);
  host.send(create);
  for (const turn of [1, 2]) {
    const record = await turnOf(host, turn);
    host.send({ command: endTurn(record), gameId: record.gameId, kind: "game" });
  }
  return turnOf(host, 3);
}

describe("the computer players' planning, handed out", () => {
  it("makes the same game as planning here, on copies, finished in any order", async () => {
    expect(await play(elsewhere)).toEqual(await play());
  });

  it("asks once per turn, for every computer seat together", async () => {
    const asked: PlanRequest[] = [];
    await play((request) => {
      asked.push(request);
      return elsewhere(request);
    });
    expect(asked.map((request) => request.jobs.map((job) => job.factionId))).toEqual([
      ["north", "south"],
      ["north", "south"],
      ["north", "south"]
    ]);
  });

  it("answers a command whose planning broke with a refusal, and starts the next one afresh", async () => {
    let broken = true;
    const { events, host } = hostWith((request) => {
      if (!broken) return elsewhere(request);
      broken = false;
      // Not orders at all: going on with them throws.
      return Promise.resolve(null as never);
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    host.send(create);
    await vi.waitFor(() => {
      expect(events).toContainEqual({ kind: "refused", refusal: { code: "internal" } });
    });
    expect(host.record()).toBeUndefined();
    host.send(create);
    expect((await turnOf(host, 1)).state.turnNumber).toBe(1);
  });

  it("holds the commands sent while they plan, and judges them on the turn that opens", async () => {
    const gate = held();
    const { events, host } = hostWith(gate.planner);
    host.send(create);
    expect(host.record()).toBeUndefined();
    gate.release();
    const first = await turnOf(host, 1);
    // A double press: the second End Turn waits, then names a turn that has passed.
    host.send({ command: endTurn(first), gameId: first.gameId, kind: "game" });
    host.send({ command: endTurn(first), gameId: first.gameId, kind: "game" });
    expect(host.record()?.state.turnNumber).toBe(1);
    gate.release();
    await turnOf(host, 2);
    await vi.waitFor(() => {
      expect(events.at(-1)).toEqual({ kind: "refused", refusal: { code: "wrong-turn" }, turnNumber: 1 });
    });
  });

  it("runs no clock while they plan, and answers talk once the game is there", async () => {
    const gate = held();
    const { host } = hostWith(gate.planner);
    host.send({ ...create, timerMinutes: 1 });
    host.expireDue();
    const said = host.chat.send({ channel: "x", factionId: republic, kind: "chat-say", text: "hello", turnNumber: 1 });
    expect(gate.waiting).toHaveLength(1);
    gate.release();
    const answer = await said;
    expect(answer).not.toEqual({ ok: false, refusal: { code: "unknown-game" } });
    expect(host.record()?.state.turnNumber).toBe(1);
  });

  it("drops a planning that ends after its game was replaced", async () => {
    const gate = held();
    const { host } = hostWith(gate.planner);
    const other = await play();
    host.send(create);
    host.adopt(other);
    gate.release();
    await vi.waitFor(() => {
      expect(gate.waiting).toHaveLength(1);
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(host.record()).toBe(other);
  });

  it("plans here when the planner fails, and the game is the same", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const failing: Planner = () => Promise.reject(new Error("no workers"));
    expect(await play(failing)).toEqual(await play());
    expect(quiet).toHaveBeenCalled();
    quiet.mockRestore();
  });

  it("goes on through every stop, and does work that never stops at once", async () => {
    const request = { jobs: [], planningEntropy: "", scenarioId: spainId, state: undefined as never };
    function* twice(): Steps<number> {
      const first = yield request;
      const second = yield request;
      return Object.keys(first).length + Object.keys(second).length;
    }
    function* maybe(stop: boolean): Steps<number> {
      if (stop) yield request;
      return 7;
    }
    const answer: Planner = () => Promise.resolve({ [republic]: [] });
    expect(runPlanned(maybe(false), answer)).toBe(7);
    // The orders are taken for the seats the stop asked about, and none here.
    expect(await runPlanned(twice(), answer)).toBe(0);
  });

  it("leaves a game after what was sent before it", async () => {
    const gate = held();
    const { host } = hostWith(gate.planner);
    host.send(create);
    gate.release();
    const first = await turnOf(host, 1);
    host.send({ command: endTurn(first), gameId: first.gameId, kind: "game" });
    host.send({ gameId: first.gameId, kind: "leave" });
    gate.release();
    await vi.waitFor(() => {
      expect(host.record()).toBeUndefined();
    });
  });
});
