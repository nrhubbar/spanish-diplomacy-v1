import { describe, expect, it, vi } from "vitest";
import type { GameId } from "../../main/game/types";
import { createApp } from "../../server/app";
import { handle } from "../../server/http/handlers";
import { localJobs } from "../../server/platform/local/jobs";
import { local } from "../../server/platform/local";
import type { GameChange } from "../../server/socket/types";
import type { Job } from "../../server/store/port";
import type { TurnDeps } from "../../server/turn";
import {
  failedJobOf,
  failJob,
  failureRepeats,
  failureText,
  failureType,
  runJob,
  jobOfEvent,
  resolveTurn,
  runWorker,
  setupGame,
  WorkerBusy,
  type WorkerDeps
} from "../../server/worker";
import { scenario, scenarioVersion } from "./fixtures";
import { bodyOf, harness, lobby, north, people, republic, started, type Harness } from "./http/harness";

/** The harness's actions with no job runner: the job's item is stored and nothing runs it, as on AWS before the stream fires. */
const unrun = (h: Harness, person: keyof typeof people, action: string, body: unknown) =>
  handle(action, { ...h.deps, startJob: () => Promise.resolve() }, { playerId: people[person] }, body);

/** The worker on the harness's store and clock; `changes` collects what it told the watchers. */
function worker(
  h: Harness,
  over: Partial<TurnDeps> = {}
): { deps: WorkerDeps; changes: GameChange[]; lines: object[] } {
  const changes: GameChange[] = [];
  const lines: object[] = [];
  let n = 0;
  const turn: TurnDeps = {
    entropy: () => {
      n += 1;
      return Promise.resolve({
        nextPlanning: new Uint8Array(32).fill(n),
        resolution: new Uint8Array(32).fill(n + 100)
      });
    },
    log: () => undefined,
    now: () => h.clock.now,
    scenarios: () => ({ scenario, version: scenarioVersion }),
    stage: "test",
    store: h.store,
    ...over
  };
  return {
    changes,
    deps: {
      changed: (change) => {
        changes.push(change);
        return Promise.resolve();
      },
      log: (line) => {
        lines.push(line);
      },
      turn
    },
    lines
  };
}

const gameOf = async (h: Harness, gameId: string): Promise<{ status: string; turnNumber: number; version: number }> =>
  bodyOf(await h.call("ana", "GetGame", { gameId }))["game"] as { status: string; turnNumber: number; version: number };

describe("CreateGame and the setup job", () => {
  it("answers at once with a game being set up and its job stored; the job makes the lobby", async () => {
    const h = harness();
    const made = await unrun(h, "ana", "CreateGame", { scenarioId: scenario.id, timerMinutes: 0 });
    expect(made.status).toBe(200);
    const { gameId, status } = bodyOf(made);
    expect(status).toBe("SETTING_UP");
    expect(bodyOf(made)["game"]).toMatchObject({ gameId, host: true, status: "SETTING_UP", version: 0 });
    expect(await h.store.listJobs(gameId)).toEqual([{ createdAt: h.clock.now, gameId, kind: "setup" }]);
    // Nothing may be done to it yet; it can be read.
    expect(bodyOf(await h.call("ana", "ReadySeat", { gameId, ready: true }))["code"]).toBe("setting-up");
    expect((await gameOf(h, gameId)).status).toBe("SETTING_UP");

    const w = worker(h);
    expect(await setupGame(w.deps, gameId)).toEqual({ gameId, kind: "setup", outcome: "ready" });
    const game = await gameOf(h, gameId);
    expect(game).toMatchObject({ status: "LOBBY", version: 1 });
    expect(await h.store.listJobs(gameId)).toEqual([]);
    expect(w.changes).toEqual([{ gameId, kind: "game-ready", turnNumber: 1, version: 1 }]);
    // The computers have planned the first turn, and the line says so as counts only.
    const record = (await h.store.loadGame(gameId, { now: h.clock.now, turns: "none" }))!.record;
    expect(record.planningEntropy).not.toBe("");
    expect(w.lines).toContainEqual(expect.objectContaining({ action: "SetupGame", outcome: "ready" }));
    // Done once: a repeat does nothing.
    expect((await setupGame(w.deps, gameId)).outcome).toBe("already-done");
    expect((await setupGame(w.deps, "g-gone" as GameId)).outcome).toBe("unknown-game");
  });

  it("with the job runner the harness uses, the lobby plays on as before", async () => {
    const h = harness();
    const { gameId } = await started(h);
    expect((await gameOf(h, gameId)).status).toBe("PLAYING");
  });

  it("throws for a scenario the server lacks, and for a store that stays busy, so the state machine retries", async () => {
    const h = harness();
    const { gameId } = bodyOf(await unrun(h, "ana", "CreateGame", { scenarioId: scenario.id, timerMinutes: 0 }));
    await expect(setupGame(worker(h, { scenarios: () => undefined }).deps, gameId)).rejects.toThrow(scenario.id);
    const busy = { ...h.store, saveGame: () => Promise.resolve({ ok: false as const, reason: "contention" as const }) };
    await expect(setupGame(worker(h, { store: busy }).deps, gameId)).rejects.toBeInstanceOf(WorkerBusy);
    expect(await h.store.listJobs(gameId)).toHaveLength(1);
  });
});

describe("End Turn and the resolve job", () => {
  it("the last End Turn stores the job and answers before the turn resolves; the job resolves it once", async () => {
    const h = harness();
    const { gameId } = await started(h);
    await h.call("ana", "StopSeat", { factionId: republic, gameId, revision: 0, turnNumber: 1 });
    const last = await unrun(h, "bea", "StopSeat", { factionId: north, gameId, revision: 0, turnNumber: 1 });
    expect(bodyOf(last)["game"]).toMatchObject({ status: "PLAYING", turnNumber: 1 });
    expect(await h.store.listJobs(gameId as GameId)).toEqual([
      { createdAt: h.clock.now, gameId, kind: "resolve", turnNumber: 1 }
    ]);
    const w = worker(h);
    expect(await resolveTurn(w.deps, gameId as GameId, 1)).toMatchObject({ outcome: "resolved", turnNumber: 1 });
    expect((await gameOf(h, gameId)).turnNumber).toBe(2);
    expect(await h.store.listJobs(gameId as GameId)).toEqual([]);
    // A duplicate or late job does nothing.
    expect((await resolveTurn(w.deps, gameId as GameId, 1)).outcome).toBe("already-resolved");
  });

  it("a job for a turn not ready (a seat still plans) does nothing but go", async () => {
    const h = harness();
    const { gameId } = await started(h);
    await h.store.requestJob({ gameId: gameId as GameId, kind: "resolve", turnNumber: 1 }, h.clock.now);
    expect((await resolveTurn(worker(h).deps, gameId as GameId, 1)).outcome).toBe("not-ready");
    expect(await h.store.listJobs(gameId as GameId)).toEqual([]);
  });

  it("looks once more after taking its item, for a seat that ended the turn again meanwhile", async () => {
    const h = harness();
    const { gameId } = await started(h);
    await h.call("ana", "StopSeat", { factionId: republic, gameId, revision: 0, turnNumber: 1 });
    const id = gameId as GameId;
    // The last seat ends the turn just as the job (run for an earlier end, then reopened) takes its item.
    const store = {
      ...h.store,
      deleteJob: async (job: Job) => {
        await unrun(h, "bea", "StopSeat", { factionId: north, gameId, revision: 0, turnNumber: 1 });
        await h.store.deleteJob(job);
      }
    };
    expect(await resolveTurn(worker(h, { store }).deps, id, 1)).toMatchObject({ outcome: "resolved" });
    expect((await gameOf(h, gameId)).turnNumber).toBe(2);
  });

  it("a repeated End Turn asks for the job again, in case the first was lost", async () => {
    const h = harness();
    const { gameId } = await started(h);
    await h.call("ana", "StopSeat", { factionId: republic, gameId, revision: 0, turnNumber: 1 });
    const body = { factionId: north, gameId, revision: 0, turnNumber: 1 };
    await unrun(h, "bea", "StopSeat", body);
    await h.store.deleteJob({ gameId: gameId as GameId, kind: "resolve", turnNumber: 1 });
    expect((await unrun(h, "bea", "StopSeat", body)).status).toBe(200);
    expect(await h.store.listJobs(gameId as GameId)).toHaveLength(1);
  });

  it("throws when the store stays busy, and settles the notifications either way", async () => {
    const h = harness();
    const { gameId } = await started(h);
    await h.call("ana", "StopSeat", { factionId: republic, gameId, revision: 0, turnNumber: 1 });
    await unrun(h, "bea", "StopSeat", { factionId: north, gameId, revision: 0, turnNumber: 1 });
    const settle = vi.fn(() => Promise.resolve());
    const busy = { ...h.store, saveGame: () => Promise.resolve({ ok: false as const, reason: "contention" as const }) };
    const w = worker(h, { settle, store: busy });
    await expect(resolveTurn(w.deps, gameId as GameId, 1)).rejects.toBeInstanceOf(WorkerBusy);
    expect(settle).toHaveBeenCalledTimes(1);
  });
});

describe("giving up on a job", () => {
  it("marks a game whose setup failed stuck: it takes no action, its job and deadline go, and the error is logged", async () => {
    const h = harness();
    const { gameId } = bodyOf(await unrun(h, "ana", "CreateGame", { scenarioId: scenario.id, timerMinutes: 0 }));
    const w = worker(h);
    const error = JSON.stringify({ errorMessage: "it broke", errorType: "TypeError", trace: ["at secret.ts:1"] });
    expect(await failJob(w.deps, { gameId, kind: "setup" }, error)).toEqual({ gameId, kind: "fail", outcome: "stuck" });
    expect((await gameOf(h, gameId)).status).toBe("STUCK");
    expect(bodyOf(await h.call("ana", "ReadySeat", { gameId, ready: true }))["code"]).toBe("game-stuck");
    expect(await h.store.listJobs(gameId)).toEqual([]);
    expect(w.changes.map((change) => change.kind)).toEqual(["status"]);
    expect(w.lines).toContainEqual(
      expect.objectContaining({ action: "SetupGame", error: "TypeError: it broke", failed: true, outcome: "stuck" })
    );
    // The host may still delete it.
    expect((await h.call("ana", "DeleteGame", { gameId })).status).toBe(200);
  });

  it("marks a turn that could not be resolved stuck, and leaves alone a game that moved on or is gone", async () => {
    const h = harness();
    const { gameId } = await started(h, 30);
    const w = worker(h);
    const job: Job = { gameId: gameId as GameId, kind: "resolve", turnNumber: 2 };
    expect((await failJob(w.deps, job, "late")).outcome).toBe("moved-on");
    expect((await failJob(w.deps, { ...job, turnNumber: 1 }, '{"errorType":"TypeError"}')).outcome).toBe("stuck");
    expect(await h.store.getDeadline(gameId as GameId)).toBeUndefined();
    expect(
      bodyOf(await h.call("ana", "StopSeat", { factionId: republic, gameId, revision: 0, turnNumber: 1 }))["code"]
    ).toBe("game-stuck");
    // The sweep's job finds nothing to do on it.
    expect((await resolveTurn(w.deps, gameId as GameId, 1)).outcome).toBe("stopped");
    expect((await failJob(w.deps, { gameId: "g-gone" as GameId, kind: "setup" }, "x")).outcome).toBe("unknown-game");
  });

  it("asks again after a failure that may pass, and marks the game stuck only after three", async () => {
    const h = harness();
    const { gameId } = await started(h, 30);
    const w = worker(h);
    const job: Job = { gameId: gameId as GameId, kind: "resolve", turnNumber: 1 };
    const busy = JSON.stringify({ errorMessage: "The store stayed busy.", errorType: "WorkerBusy" });
    await h.store.requestJob(job, h.clock.now);
    expect((await failJob(w.deps, job, busy)).outcome).toBe("busy");
    // Still playing, its item gone, and a deadline due now: the sweep asks for the job within a minute.
    expect((await gameOf(h, gameId)).status).toBe("PLAYING");
    expect(await h.store.listJobs(gameId as GameId)).toEqual([]);
    expect(await h.store.getDeadline(gameId as GameId)).toMatchObject({ at: h.clock.now, turnNumber: 1 });
    expect(w.lines.at(-1)).toMatchObject({ action: "ResolveTurn", failed: true, outcome: "busy" });
    expect((await failJob(w.deps, job, "ThrottlingException: Rate exceeded")).outcome).toBe("busy");
    expect((await failJob(w.deps, job, busy)).outcome).toBe("stuck");
    expect((await gameOf(h, gameId)).status).toBe("STUCK");
  });

  it("asks for a setup again at once after a failure that may pass", async () => {
    const h = harness();
    const { gameId } = bodyOf(await unrun(h, "ana", "CreateGame", { scenarioId: scenario.id, timerMinutes: 0 }));
    const again: Job[] = [];
    const w = worker(h);
    const deps = { ...w.deps, again: (job: Job) => again.push(job) };
    expect((await failJob(deps, { gameId, kind: "setup" }, "States.Timeout")).outcome).toBe("busy");
    expect(again).toEqual([{ gameId, kind: "setup" }]);
    expect(await h.store.listJobs(gameId)).toHaveLength(1);
    expect(await setupGame(w.deps, gameId)).toMatchObject({ outcome: "ready" });
  });

  it("tells a failure that will repeat from one that may pass", () => {
    expect(failureRepeats(JSON.stringify({ errorType: "TypeError" }))).toBe(true);
    expect(failureRepeats("ReferenceError: x is not defined")).toBe(true);
    expect(failureRepeats(JSON.stringify({ errorType: "Runtime.ImportModuleError" }))).toBe(true);
    expect(failureRepeats(JSON.stringify({ errorType: "WorkerBusy" }))).toBe(false);
    expect(failureRepeats("Lambda.TooManyRequestsException: slow down")).toBe(false);
    expect(failureRepeats(undefined)).toBe(false);
    expect(failureRepeats("null")).toBe(false);
    expect(failureType("no name here")).toBeUndefined();
  });

  it("marks a game being started stuck, and lets its host delete it", async () => {
    const h = harness();
    const { gameId, inviteCode } = await lobby(h);
    await h.call("bea", "AssociateSeat", { factionId: north, gameId, inviteCode });
    await h.call("bea", "ReadySeat", { gameId, ready: true });
    expect(bodyOf(await unrun(h, "ana", "StartGame", { gameId }))["game"]).toMatchObject({ status: "SETTING_UP" });
    // The host's Start again (a retry) is a repeat; anyone else's is refused, as is a Start of a game still being made.
    expect(bodyOf(await unrun(h, "ana", "StartGame", { gameId }))["game"]).toMatchObject({ status: "SETTING_UP" });
    expect(bodyOf(await unrun(h, "bea", "StartGame", { gameId }))).toEqual({ code: "setting-up" });
    const making = bodyOf(await unrun(h, "ana", "CreateGame", { scenarioId: scenario.id, timerMinutes: 0 }));
    expect(bodyOf(await unrun(h, "ana", "StartGame", { gameId: making["gameId"] }))).toEqual({ code: "setting-up" });
    expect(bodyOf(await unrun(h, "ana", "StartGame", { gameId: "g-nope" }))).toEqual({ code: "unknown-game" });
    const w = worker(h);
    const unread = await runWorker(w.deps, { error: "The job item could not be read.", gameId, kind: "fail" });
    expect(unread).toMatchObject({ outcome: "stuck" });
    expect(w.lines.at(-1)).toMatchObject({ action: "SetupGame", failed: true, outcome: "stuck" });
    expect((await gameOf(h, gameId)).status).toBe("STUCK");
    expect((await h.call("ana", "DeleteGame", { gameId })).status).toBe(200);
  });

  it("says what failed on one short line", () => {
    expect(failureText(undefined)).toBe("unknown");
    expect(failureText("  ")).toBe("unknown");
    expect(failureText("States.Timeout\n  after 120 s")).toBe("States.Timeout after 120 s"); // wording-ok: an AWS error text, not player wording
    expect(failureText(JSON.stringify({ errorType: "Oops" }))).toBe("Oops:");
    expect(failureText(JSON.stringify({ errorMessage: "bad" }))).toBe("Error: bad");
    expect(failureText("null")).toBe("null");
    expect(failureText("x".repeat(400))).toHaveLength(300);
  });
});

describe("the worker's events", () => {
  it("names a job only from a well-formed event", () => {
    expect(jobOfEvent({ gameId: "g-1", kind: "setup" })).toEqual({ gameId: "g-1", kind: "setup" });
    expect(jobOfEvent({ gameId: "g-1", kind: "resolve", turnNumber: 3 })).toEqual({
      gameId: "g-1",
      kind: "resolve",
      turnNumber: 3
    });
    expect(jobOfEvent({ gameId: "g-1", kind: "resolve" })).toBeUndefined();
    expect(jobOfEvent({ gameId: "g-1", kind: "resolve", turnNumber: 0 })).toBeUndefined();
    expect(jobOfEvent({ gameId: "no spaces", kind: "setup" })).toBeUndefined();
    expect(jobOfEvent({ gameId: "g-1", kind: "other" as never })).toBeUndefined();
    // A fail with a turn gave up on that turn; with none, on a setup or an item that could not be read.
    expect(failedJobOf({ gameId: "g-1", kind: "fail", turnNumber: 3 })).toMatchObject({ kind: "resolve" });
    expect(failedJobOf({ gameId: "g-1", kind: "fail" })).toEqual({ gameId: "g-1", kind: "unread" });
    expect(failedJobOf({ gameId: "g-1", kind: "fail", turnNumber: -1 })).toBeUndefined();
    expect(failedJobOf({ kind: "fail" })).toBeUndefined();
  });

  it("gives up on an unread job by the game's state: stuck if only the server can move it, else only logged", async () => {
    const h = harness();
    const w = worker(h);
    const unread = (gameId: string) =>
      runWorker(w.deps, { error: "The job item could not be read.", gameId, kind: "fail" });
    // A game being set up.
    const made = bodyOf(await unrun(h, "ana", "CreateGame", { scenarioId: scenario.id, timerMinutes: 0 }));
    expect(await unread(made["gameId"] as string)).toMatchObject({ outcome: "stuck" });
    expect(await h.store.listJobs(made["gameId"] as GameId)).toEqual([]);
    // A game whose players are still planning: left playing, the failure logged at error level.
    const { gameId } = await started(h);
    expect(await unread(gameId)).toMatchObject({ outcome: "moved-on" });
    expect((await gameOf(h, gameId)).status).toBe("PLAYING");
    expect(w.lines.at(-1)).toMatchObject({ action: "ResolveTurn", failed: true, gameId, outcome: "moved-on" });
    // A turn every seat has ended, that no job resolved: stuck.
    await h.call("ana", "StopSeat", { factionId: republic, gameId, revision: 0, turnNumber: 1 });
    await unrun(h, "bea", "StopSeat", { factionId: north, gameId, revision: 0, turnNumber: 1 });
    expect(await unread(gameId)).toMatchObject({ outcome: "stuck" });
    expect((await gameOf(h, gameId)).status).toBe("STUCK");
  });

  it("refuses an event that names no job, and runs every kind through the app", async () => {
    const h = harness();
    const w = worker(h);
    await expect(runWorker(w.deps, { gameId: "", kind: "setup" })).rejects.toThrow("names no job");
    const app = createApp(local({ clock: () => h.clock.now, log: () => undefined, store: h.store }));
    const { gameId } = bodyOf(await unrun(h, "ana", "CreateGame", { scenarioId: scenario.id, timerMinutes: 0 }));
    expect(await app.work({ gameId, kind: "fail", error: "x" })).toMatchObject({ outcome: "stuck" });
    expect(await app.work({ gameId, kind: "setup" })).toMatchObject({ outcome: "already-done" });
    expect(await app.work({ gameId, kind: "resolve", turnNumber: 1 })).toMatchObject({ outcome: "stopped" });
  });
});

describe("the local job runner", () => {
  it("runs a job after the request, tries again, then gives up through fail; idle waits for all of it", async () => {
    const lines: object[] = [];
    const jobs = localJobs((line) => {
      lines.push(line);
    }, 2);
    const job: Job = { gameId: "g-1" as GameId, kind: "setup" };
    const ran: string[] = [];
    const good = { fail: vi.fn(() => Promise.resolve()), run: vi.fn(() => Promise.resolve(ran.push("run"))) };
    jobs.started(job, good);
    expect(ran).toEqual([]);
    await jobs.idle();
    expect(ran).toEqual(["run"]);
    const bad = {
      fail: vi.fn(() => Promise.reject(new Error("fail too"))),
      run: vi.fn(() => Promise.reject(new Error("no dice")))
    };
    jobs.started(job, bad);
    await jobs.idle();
    expect(bad.run).toHaveBeenCalledTimes(2);
    expect(bad.fail).toHaveBeenCalledWith(job, "Error: no dice");
    expect(lines).toContainEqual(expect.objectContaining({ outcome: "fail-failed" }));
  });

  it("starts a turn's job once: ending the turn again while it runs starts no second run", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const jobs = localJobs(() => undefined);
    const w = worker(h);
    let open: () => void = () => undefined;
    const gate = new Promise<void>((done) => {
      open = done;
    });
    let runs = 0;
    const work = {
      fail: () => Promise.resolve(),
      run: async (job: Job) => {
        runs += 1;
        await gate;
        await runJob(w.deps, job);
      }
    };
    const deps = {
      ...h.deps,
      startJob: (job: Job) => {
        jobs.started(job, work);
        return Promise.resolve();
      }
    };
    const end = (person: "ana" | "bea", factionId: string) =>
      handle("StopSeat", deps, { playerId: people[person] }, { factionId, gameId, revision: 0, turnNumber: 1 });
    await end("ana", republic);
    await end("bea", north);
    await vi.waitFor(() => {
      expect(runs).toBe(1);
    });
    // The repeat finds the job's item standing (its run under way), and the runner would not start it twice anyway.
    expect((await end("bea", north)).status).toBe(200);
    jobs.started({ gameId: gameId as GameId, kind: "resolve", turnNumber: 1 }, work);
    open();
    await jobs.idle();
    expect(runs).toBe(1);
    expect((await gameOf(h, gameId)).turnNumber).toBe(2);
  });

  it("plays a game end to end on the local platform: create, set up, and a turn resolved by its job", async () => {
    const h = harness();
    const platform = local({ clock: () => h.clock.now, log: () => undefined, store: h.store });
    const app = createApp(platform);
    const call = async (sub: string, action: string, body: unknown) =>
      (await app.http({ action, body: JSON.stringify(body), method: "POST", sub })).body as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    const made = await call(people.ana, "CreateGame", { scenarioId: scenario.id, timerMinutes: 0 });
    expect(made["status"]).toBe("SETTING_UP");
    await platform.idle();
    const gameId = made["gameId"] as string;
    expect((await call(people.ana, "GetGame", { gameId }))["game"].status).toBe("LOBBY");
    expect((await call(people.ana, "StartGame", { gameId }))["game"].status).toBe("SETTING_UP");
    await platform.idle();
    expect((await call(people.ana, "GetGame", { gameId }))["game"].status).toBe("PLAYING");
    await call(people.ana, "StopSeat", { factionId: republic, gameId, revision: 0, turnNumber: 1 });
    await platform.idle();
    expect((await call(people.ana, "GetGame", { gameId }))["game"].turnNumber).toBe(2);
  });
});
