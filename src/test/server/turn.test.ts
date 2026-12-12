import { afterAll, describe, expect, it } from "vitest";
import { generateComputerSubmission } from "../../main/ai/computerPlayer";
import { entropyRolls } from "../../main/engine/rolls";
import type { FactionId, Order } from "../../main/engine/types";
import { turnDeadline } from "../../main/game/clock";
import { applyCommand, createGame, drawEntropy, resumeGame } from "../../main/game/service";
import type { GameId, GameRecord, PlayerId, ResolveEntropy, Seat } from "../../main/game/types";
import { createDynamoStore } from "../../server/platform/cloud/dynamoStore";
import { createMemoryStore } from "../../server/store/memory";
import type { GameStore, SaveResult } from "../../server/store/port";
import {
  deadlineWhenSent,
  resolveIfReady,
  resolveTurn,
  sweepDeadlines as requestDue,
  type CommittedTurn,
  type LogLine,
  type TurnDeps
} from "../../server/turn";
import { type Emulator, localClient, requireEmulator, startDynamoLocal } from "./dynamoLocal";

/**
 * A sweep pass, then the resolve job of every game it asked for, run at once, as the worker would.
 * A job that throws is counted as failed (by the error's name) and blocks no other.
 */
async function sweepDeadlines(deps: TurnDeps, limit?: number) {
  const swept = await requestDue(deps, limit);
  const results: Awaited<ReturnType<typeof resolveTurn>>[] = [];
  const failed = [...swept.failed];
  for (const job of swept.requested) {
    if (job.kind !== "resolve") continue;
    try {
      results.push(await resolveTurn(deps, job.gameId, "deadline", { turnNumber: job.turnNumber }));
    } catch (error) {
      failed.push({ error: error instanceof Error ? error.name : "Error", gameId: job.gameId });
    }
    // Done or given up on, as the worker and its fail step leave it: the item goes.
    await deps.store.deleteJob(job);
  }
  return { failed, results };
}
import { ana, bea, makeTable, nextCode, nextId, north, republic, scenario, scenarioVersion, south } from "./fixtures";

const started: Emulator | undefined = await startDynamoLocal();
afterAll(() => {
  started?.stop();
});
const minute = 60_000;
const t0 = 1_000_000;
/** Bytes no log line or result may ever show. */
const marker = 0xab;
const markerHex = "abababab";

interface Harness {
  readonly committed: CommittedTurn[];
  readonly deps: TurnDeps;
  entropyCalls: number;
  readonly lines: LogLine[];
  time: number;
  readonly store: GameStore;
}

function harness(store: GameStore, extra: Partial<TurnDeps> = {}): Harness {
  const h: Harness = {
    committed: [],
    deps: undefined as unknown as TurnDeps,
    entropyCalls: 0,
    lines: [],
    store,
    time: t0
  };
  const entropy = (): Promise<ResolveEntropy> => {
    h.entropyCalls += 1;
    const make = (tail: number): Uint8Array =>
      Uint8Array.from({ length: 32 }, (_, index) =>
        index === 0 ? h.entropyCalls & 255 : index === 31 ? tail : marker
      );
    return Promise.resolve({ nextPlanning: make(2), resolution: make(1) });
  };
  Object.assign(h, {
    deps: {
      afterCommit: (turn: CommittedTurn) => {
        h.committed.push(turn);
      },
      entropy,
      log: (line: LogLine) => {
        h.lines.push(line);
      },
      now: () => h.time,
      scenarios: () => ({ scenario, version: scenarioVersion }),
      stage: "test",
      store,
      ...extra
    }
  });
  return h;
}

const fresh = (bytes = 1): Uint8Array => Uint8Array.from({ length: 32 }, (_, index) => (index + bytes) & 255);

async function addGame(
  store: GameStore,
  options: {
    humans?: readonly PlayerId[];
    timerMinutes?: number;
    allSent?: boolean;
    deadline?: boolean;
    mutate?: (record: GameRecord) => GameRecord;
  } = {}
): Promise<GameId> {
  const gameId = nextId();
  const [first, second] = options.humans ?? [];
  const seat = (player: PlayerId | undefined): Seat =>
    player === undefined ? { kind: "computer" } : { kind: "human", playerId: player };
  const timerMinutes = options.timerMinutes ?? 0;
  let record = createGame(
    scenario,
    {
      gameId,
      scenarioVersion,
      seats: { [republic]: seat(first), [north]: seat(second), [south]: { kind: "computer" } },
      timerMinutes
    },
    t0,
    fresh()
  );
  if (options.allSent === true)
    record = {
      ...record,
      orders: Object.fromEntries(Object.entries(record.orders).map(([id, saved]) => [id, { ...saved!, ended: true }]))
    };
  if (options.mutate !== undefined) record = options.mutate(record);
  const deadline = options.deadline === true ? { at: t0 + 2 * timerMinutes * minute, turnNumber: 1 } : undefined;
  const made = await store.createGame(
    { ...(deadline === undefined ? {} : { deadline }), hostId: first ?? ana, inviteCode: nextCode(), record },
    t0
  );
  expect(made).toEqual({ ok: true });
  return gameId;
}

const load = async (store: GameStore, gameId: GameId) => (await store.loadGame(gameId, { now: t0, turns: "all" }))!;

/** The republic's saved orders for turn 1: whatever its computer self would play. */
function savedOrders(record: GameRecord): Order[] {
  const rolls = entropyRolls(fresh(9));
  return [
    ...generateComputerSubmission(scenario, record.state, republic, rolls.computer(1, 0), { history: [] }).orders
  ];
}

const leaks = (h: Harness, ...values: unknown[]): boolean =>
  [...h.lines, ...values].some(
    (value) => JSON.stringify(value).includes(markerHex) || JSON.stringify(value).includes("171,171")
  );

function suites(name: string, make: () => Promise<GameStore>, skip: boolean): void {
  const suite = skip ? describe.skip : describe;
  suite(`the turn service (${name})`, () => {
    it("all-sent resolves once, stores the entropy with the turn and shows it nowhere", async () => {
      const store = await make();
      const h = harness(store);
      const gameId = await addGame(store, { allSent: true, humans: [ana, bea] });
      const result = await resolveIfReady(h.deps, gameId);
      expect(result).toEqual({ gameId, outcome: "resolved", resolved: 1 });
      const stored = await load(store, gameId);
      expect(stored.record.state.turnNumber).toBe(2);
      expect(stored.turnCount).toBe(1);
      expect(stored.record.version).toBe(2);
      expect(stored.record.turns[0]?.entropy.resolution.startsWith("01abab")).toBe(true);
      expect(h.entropyCalls).toBe(1);
      expect(h.committed).toEqual([
        { ended: false, gameId, nextTurn: 2, reason: "all-sent", resolvedTurn: 1, standing: true, version: 2 }
      ]);
      expect(leaks(h, result, h.committed)).toBe(false);
      const line = h.lines.at(-1)!;
      expect(line).toMatchObject({
        action: "ResolveTurn",
        gameId,
        outcome: "resolved",
        reason: "all-sent",
        stage: "test",
        turn: 1
      });
      expect(
        typeof line.orders === "number" && typeof line.battles === "number" && typeof line.refusals === "number"
      ).toBe(true);
      // The same call again, and a late call naming the turn: nothing happens.
      expect((await resolveIfReady(h.deps, gameId)).outcome).toBe("not-ready");
      expect((await resolveTurn(h.deps, gameId, "all-sent", { turnNumber: 1 })).outcome).toBe("already-resolved");
      expect((await load(store, gameId)).turnCount).toBe(1);
      expect(h.entropyCalls).toBe(1);
      expect(h.committed).toHaveLength(1);
    });

    it("does nothing while someone is still planning", async () => {
      const store = await make();
      const h = harness(store);
      const gameId = await addGame(store, { humans: [ana, bea] });
      expect((await resolveIfReady(h.deps, gameId)).outcome).toBe("not-ready");
      expect(h.entropyCalls).toBe(0);
      expect((await load(store, gameId)).record.version).toBe(1);
    });

    it("the deadline resolves with the saved orders standing, and the rest dug in", async () => {
      const store = await make();
      const h = harness(store);
      const gameId = await addGame(store, { deadline: true, humans: [ana, bea], timerMinutes: 10 });
      const before = (await load(store, gameId)).record;
      const orders = savedOrders(before);
      expect(orders.length).toBeGreaterThan(0);
      const saved = applyCommand(
        scenario,
        before,
        ana,
        { factionId: republic, kind: "save-orders", orders, revision: 1, turnNumber: 1 },
        t0,
        drawEntropy(() => fresh())
      );
      if (!saved.ok) throw new Error(JSON.stringify(saved.refusal));
      expect(await store.saveGame(saved.record, 1, t0)).toEqual({ ok: true });
      // Early: not yet.
      h.time = t0 + 19 * minute;
      expect((await resolveTurn(h.deps, gameId, "deadline", { turnNumber: 1 })).outcome).toBe("not-ready");
      // Turn 1 has double time (20 minutes).
      h.time = t0 + 20 * minute;
      const result = await resolveTurn(h.deps, gameId, "deadline", { turnNumber: 1 });
      expect(result.outcome).toBe("resolved");
      const after = await load(store, gameId);
      expect(after.record.state.turnNumber).toBe(2);
      expect(after.record.report?.submittedOrders).toEqual(expect.arrayContaining(orders));
      expect(h.lines.at(-1)).toMatchObject({ reason: "deadline", outcome: "resolved" });
      // Turn 2's deadline: a full 10 minutes from now.
      expect(await store.getDeadline(gameId)).toEqual({ at: h.time + 10 * minute, gameId, turnNumber: 2 });
      expect(leaks(h, result)).toBe(false);
    });

    it("a deadline that finds every seat sent resolves too", async () => {
      const store = await make();
      const h = harness(store);
      const gameId = await addGame(store, { allSent: true, deadline: true, humans: [ana, bea], timerMinutes: 10 });
      h.time = t0 + 20 * minute;
      expect((await resolveTurn(h.deps, gameId, "deadline", { turnNumber: 1 })).outcome).toBe("resolved");
    });

    it("the deadline works for one player's game whose clock never started", async () => {
      const store = await make();
      const h = harness(store);
      const gameId = await addGame(store, { deadline: true, humans: [ana], timerMinutes: 10 });
      expect((await load(store, gameId)).record.clocks[republic]?.runningSince).toBeUndefined();
      h.time = t0 + 20 * minute;
      expect((await resolveTurn(h.deps, gameId, "deadline", { turnNumber: 1 })).outcome).toBe("resolved");
    });

    it.each([
      [10, 10 * minute],
      [30, 30 * minute],
      [1440, 24 * 60 * minute],
      [4320, 3 * 24 * 60 * minute]
    ])("writes the next deadline for a %i minute timer in the same save", async (timer, ms) => {
      const store = await make();
      const h = harness(store);
      const gameId = await addGame(store, { allSent: true, humans: [ana, bea], timerMinutes: timer });
      await resolveIfReady(h.deps, gameId);
      expect(await store.getDeadline(gameId)).toEqual({ at: t0 + ms, gameId, turnNumber: 2 });
    });

    it("writes no deadline with no timer, and removes the old one", async () => {
      const store = await make();
      const h = harness(store);
      const gameId = await addGame(store, { allSent: true, deadline: true, humans: [ana, bea], timerMinutes: 0 });
      expect(await store.getDeadline(gameId)).toBeDefined();
      await resolveIfReady(h.deps, gameId);
      expect(await store.getDeadline(gameId)).toBeUndefined();
    });

    it("leaves a paused game alone, and clears an ended game's deadline", async () => {
      const store = await make();
      const h = harness(store);
      const paused = await addGame(store, {
        allSent: true,
        humans: [ana, bea],
        mutate: (r) => ({ ...r, status: "stopped" })
      });
      expect((await resolveIfReady(h.deps, paused)).outcome).toBe("stopped");
      expect((await load(store, paused)).turnCount).toBe(0);
      const over = await addGame(store, {
        allSent: true,
        deadline: true,
        humans: [ana, bea],
        timerMinutes: 10,
        mutate: (r) => ({ ...r, status: "ended" })
      });
      expect((await resolveTurn(h.deps, over, "deadline")).outcome).toBe("ended");
      expect(await store.getDeadline(over)).toBeUndefined();
      expect((await resolveIfReady(h.deps, "nope" as GameId)).outcome).toBe("unknown-game");
      expect(h.entropyCalls).toBe(0);
    });

    it("refuses a game made under other scenario data", async () => {
      const store = await make();
      const h = harness(store, { scenarios: () => ({ scenario, version: "other" }) });
      const gameId = await addGame(store, { allSent: true, humans: [ana, bea] });
      expect((await resolveIfReady(h.deps, gameId)).outcome).toBe("refused");
    });

    it("two triggers racing commit exactly one resolution, every time, with every caller provably reaching the save", async () => {
      for (let round = 0; round < 25; round += 1) {
        const store = await make();
        const gate = barrier(3);
        const slow = delaying(store, round, gate);
        const h = harness(slow, {});
        const gameId = await addGame(store, { allSent: true, deadline: true, humans: [ana, bea], timerMinutes: 10 });
        h.time = t0 + 20 * minute;
        const results = await Promise.all([
          resolveTurn(h.deps, gameId, "all-sent", { turnNumber: 1 }),
          resolveTurn(h.deps, gameId, "deadline", { turnNumber: 1 }),
          resolveIfReady(h.deps, gameId)
        ]);
        const stored = await load(store, gameId);
        expect(gate.arrived()).toBe(3);
        expect(stored.turnCount).toBe(1);
        expect(stored.record.version).toBe(2);
        expect(results.filter((result) => result.outcome === "resolved")).toHaveLength(1);
        expect(results.filter((result) => result.outcome === "already-resolved")).toHaveLength(2);
        expect(h.committed).toHaveLength(1);
      }
    });

    it.each(["deadline", "all-sent"] as const)(
      "an order save racing the %s resolution is not a lost race: the turn is decided again",
      async (reason) => {
        const store = await make();
        const h = harness(store);
        const gameId = await addGame(store, {
          allSent: reason === "all-sent",
          deadline: true,
          humans: [ana, bea],
          timerMinutes: 10
        });
        h.time = t0 + 20 * minute;
        const orders = savedOrders((await load(store, gameId)).record);
        let raced = false;
        const racing: GameStore = {
          ...store,
          saveGame: async (...args) => {
            if (!raced) {
              raced = true;
              const current = (await load(store, gameId)).record;
              // A competing write lands first: the republic's orders (deadline), or any other change (all-sent: nobody may order any more).
              const saved =
                reason === "deadline"
                  ? applyCommand(
                      scenario,
                      current,
                      ana,
                      { factionId: republic, kind: "save-orders", orders, revision: 1, turnNumber: 1 },
                      h.time,
                      drawEntropy(() => fresh())
                    )
                  : { ok: true as const, record: { ...current, version: current.version + 1 } };
              if (!saved.ok) throw new Error(JSON.stringify(saved.refusal));
              expect(await store.saveGame(saved.record, current.version, h.time)).toEqual({ ok: true });
            }
            return store.saveGame(...args);
          }
        };
        const result = await resolveTurn({ ...h.deps, store: racing }, gameId, reason, { turnNumber: 1 });
        expect(result.outcome).toBe("resolved");
        const after = await load(store, gameId);
        expect(after.turnCount).toBe(1);
        if (reason === "deadline") expect(after.record.report?.submittedOrders).toEqual(expect.arrayContaining(orders));
        expect(h.committed).toHaveLength(1);
      }
    );

    it("a lost race to a resolver that finished first reports already-resolved only because the turn moved on", async () => {
      const store = await make();
      const h = harness(store);
      const gameId = await addGame(store, { allSent: true, humans: [ana, bea] });
      const other = harness(store);
      let first = true;
      const racing: GameStore = {
        ...store,
        saveGame: async (...args) => {
          if (first) {
            first = false;
            await resolveIfReady(other.deps, gameId);
          }
          return store.saveGame(...args);
        }
      };
      expect((await resolveIfReady({ ...h.deps, store: racing }, gameId)).outcome).toBe("already-resolved");
      expect((await load(store, gameId)).turnCount).toBe(1);
    });

    it("gives up with contention after endless lost races, committing nothing of its own", async () => {
      const store = await make();
      const always: GameStore = {
        ...store,
        saveGame: () => Promise.resolve<SaveResult>({ current: 9, ok: false, reason: "version-conflict" })
      };
      const h = harness(always);
      const gameId = await addGame(store, { allSent: true, humans: [ana, bea] });
      expect((await resolveIfReady(h.deps, gameId)).outcome).toBe("contention");
    });

    it("a crash after the commit, before afterCommit finishes, never resolves twice", async () => {
      const store = await make();
      const h = harness(store, {
        afterCommit: () => {
          throw new Error("socket down");
        }
      });
      const gameId = await addGame(store, { allSent: true, humans: [ana, bea] });
      expect((await resolveIfReady(h.deps, gameId)).outcome).toBe("resolved");
      expect(h.lines.map((line) => line.outcome)).toEqual(["resolved", "after-commit-failed"]);
      // The failure is named on its line (its name and message, never its properties).
      expect(h.lines.at(-1)).toMatchObject({ error: "Error: socket down", outcome: "after-commit-failed" }); // wording-ok: author or tool message, fixture or id, not player wording
      expect((await resolveTurn(h.deps, gameId, "all-sent", { turnNumber: 1 })).outcome).toBe("already-resolved");
      expect((await load(store, gameId)).turnCount).toBe(1);
    });

    it("a process that dies after the save but before it answers: the retry finds the turn done", async () => {
      const store = await make();
      const dying: GameStore = {
        ...store,
        saveGame: async (...args) => {
          const saved = await store.saveGame(...args);
          if (saved.ok) throw new Error("killed");
          return saved;
        }
      };
      const h = harness(dying);
      const gameId = await addGame(store, { allSent: true, humans: [ana, bea] });
      await expect(resolveIfReady(h.deps, gameId)).rejects.toThrow("killed");
      const retry = harness(store);
      expect((await resolveTurn(retry.deps, gameId, "all-sent", { turnNumber: 1 })).outcome).toBe("already-resolved");
      expect(retry.entropyCalls).toBe(0);
      expect((await load(store, gameId)).turnCount).toBe(1);
    });

    it("retries contention with the same entropy, and gives up cleanly", async () => {
      const store = await make();
      let busy = 2;
      const flaky: GameStore = {
        ...store,
        saveGame: (...args) =>
          busy-- > 0 ? Promise.resolve<SaveResult>({ ok: false, reason: "contention" }) : store.saveGame(...args)
      };
      const h = harness(flaky);
      const gameId = await addGame(store, { allSent: true, humans: [ana, bea] });
      expect((await resolveIfReady(h.deps, gameId)).outcome).toBe("resolved");
      expect(h.entropyCalls).toBe(1);
      const stuck: GameStore = {
        ...store,
        saveGame: () => Promise.resolve<SaveResult>({ ok: false, reason: "contention" })
      };
      const g = harness(stuck);
      const other = await addGame(store, { allSent: true, humans: [ana, bea] });
      expect((await resolveIfReady(g.deps, other)).outcome).toBe("contention");
      expect(g.entropyCalls).toBe(1);
      expect((await load(store, other)).turnCount).toBe(0);
    });

    it("answers unknown-game if the game vanishes between the read and the save", async () => {
      const store = await make();
      const gone: GameStore = {
        ...store,
        saveGame: () => Promise.resolve<SaveResult>({ ok: false, reason: "unknown-game" })
      };
      const gameId = await addGame(store, { allSent: true, humans: [ana, bea] });
      expect((await resolveIfReady(harness(gone).deps, gameId)).outcome).toBe("unknown-game");
    });

    it("a game of computers runs on within the per-invocation cap, then re-triggers through its deadline", async () => {
      const store = await make();
      const h = harness(store, { maxTurnsPerInvocation: 3, turnLimit: 8 });
      const gameId = await addGame(store);
      const first = await resolveIfReady(h.deps, gameId);
      expect(first).toMatchObject({ outcome: "resolved", resolved: 3 });
      let stored = await load(store, gameId);
      expect(stored.record.state.turnNumber).toBe(4);
      expect(await store.getDeadline(gameId)).toEqual({ at: t0, gameId, turnNumber: 4 });
      expect(h.entropyCalls).toBe(3);
      // The sweeper picks it up, until the game ends or the limit stops it.
      for (let sweep = 0; sweep < 5 && stored.record.status !== "ended"; sweep += 1) {
        await sweepDeadlines(h.deps);
        stored = await load(store, gameId);
      }
      expect(stored.record.status === "ended" || stored.record.state.turnNumber >= 8).toBe(true);
      expect(await store.getDeadline(gameId)).toBeUndefined();
      expect(stored.turnCount).toBe(
        stored.record.status === "ended" ? stored.record.turns.length : stored.record.state.turnNumber - 1
      );
      expect(h.committed.length).toBe(stored.turnCount);
      expect(leaks(h)).toBe(false);
    });

    it("never stalls: the api's save writes the sweep's row, so a failed inline resolve is picked up by the next sweep", async () => {
      const store = await make();
      const h = harness(store);
      const gameId = await addGame(store, { humans: [ana, bea], timerMinutes: 10 });
      const before = (await load(store, gameId)).record;
      const sent = {
        ...before,
        orders: Object.fromEntries(
          Object.entries(before.orders).map(([id, saved]) => [id, { ...saved!, ended: true }])
        ),
        version: 2
      };
      expect(deadlineWhenSent(before, t0)).toBeUndefined();
      expect(deadlineWhenSent({ ...sent, status: "ended" }, t0)).toBeUndefined();
      expect(await store.saveGame(sent, 1, t0, { deadline: deadlineWhenSent(sent, t0)! })).toEqual({ ok: true });
      const failing = harness(store, { entropy: () => Promise.reject(new Error("kms down")) });
      await expect(resolveIfReady(failing.deps, gameId)).rejects.toThrow("kms down");
      expect((await load(store, gameId)).turnCount).toBe(0);
      const swept = await sweepDeadlines(h.deps);
      expect(swept.results).toEqual([{ gameId, outcome: "resolved", resolved: 1 }]);
      expect((await load(store, gameId)).turnCount).toBe(1);
    });

    it("a game of computers writes a deadline of now on every save, so a crash mid-run is picked up", async () => {
      const store = await make();
      const h = harness(store, { maxTurnsPerInvocation: 4 });
      const gameId = await addGame(store);
      const seen: (number | undefined)[] = [];
      const spying: GameStore = {
        ...store,
        saveGame: async (record, expected, now, change) => {
          const out = await store.saveGame(record, expected, now, change);
          seen.push(typeof change?.deadline === "object" ? change.deadline.turnNumber : undefined);
          return out;
        }
      };
      let saves = 0;
      const crashing: GameStore = {
        ...spying,
        saveGame: (...args) => {
          saves += 1;
          return saves === 3 ? Promise.reject(new Error("crash")) : spying.saveGame(...args);
        }
      };
      await expect(resolveIfReady({ ...h.deps, store: crashing }, gameId)).rejects.toThrow("crash");
      expect(seen).toEqual([2, 3]);
      expect(await store.getDeadline(gameId)).toEqual({ at: t0, gameId, turnNumber: 3 });
      expect((await sweepDeadlines(h.deps)).results[0]?.outcome).toBe("resolved");
    });

    it("stops a game nobody plays for three turns, resets on any action, and counts afresh after a resume", async () => {
      const store = await make();
      const h = harness(store);
      const gameId = await addGame(store, { deadline: true, humans: [ana, bea], timerMinutes: 10 });
      const idleTurn = async (): Promise<void> => {
        const due = (await store.getDeadline(gameId))!;
        h.time = due.at;
        expect((await resolveTurn(h.deps, gameId, "deadline", { turnNumber: due.turnNumber })).outcome).toBe(
          "resolved"
        );
      };
      await idleTurn();
      await idleTurn();
      expect((await load(store, gameId)).record.idleTurns).toBe(2);
      // Ana saves orders in turn 3 (any action counts), then time runs out: back to zero.
      const current = (await load(store, gameId)).record;
      const acted = applyCommand(
        scenario,
        current,
        ana,
        { factionId: republic, kind: "save-orders", orders: [], revision: 1, turnNumber: 3 },
        h.time,
        drawEntropy(() => fresh())
      );
      if (!acted.ok) throw new Error(JSON.stringify(acted.refusal));
      expect(await store.saveGame(acted.record, current.version, h.time)).toEqual({ ok: true });
      await idleTurn();
      expect((await load(store, gameId)).record.idleTurns).toBe(0);
      await idleTurn();
      await idleTurn();
      expect((await load(store, gameId)).record.status).toBe("planning");
      await idleTurn();
      const stoppedGame = await load(store, gameId);
      expect(stoppedGame.record).toMatchObject({ idleTurns: 3, status: "stopped", stopReason: "idle" });
      expect(await store.getDeadline(gameId)).toBeUndefined();
      expect((await resolveIfReady(h.deps, gameId)).outcome).toBe("stopped");
      expect((await sweepDeadlines(h.deps)).results).toEqual([]);
      // The host resumes it: counting starts again from zero, with a deadline of the host's making.
      const resumed = resumeGame(stoppedGame.record, h.time);
      expect(resumed).toMatchObject({ idleTurns: 0, status: "planning", version: stoppedGame.record.version + 1 });
      expect(resumed.stopReason).toBeUndefined();
      const at = turnDeadline(resumed, resumed.state.turnNumber, h.time)!;
      expect(
        await store.saveGame(resumed, stoppedGame.record.version, h.time, {
          deadline: { at, turnNumber: resumed.state.turnNumber }
        })
      ).toEqual({ ok: true });
      await idleTurn();
      expect((await load(store, gameId)).record).toMatchObject({ idleTurns: 1, status: "planning" });
    });

    it("starts every seat's clock with the turn, so one player's clock agrees with the server's deadline", async () => {
      const store = await make();
      const h = harness(store);
      const gameId = await addGame(store, { allSent: true, humans: [ana], timerMinutes: 30 });
      await resolveIfReady(h.deps, gameId);
      const { record } = await load(store, gameId);
      const clock = record.clocks[republic]!;
      const deadline = (await store.getDeadline(gameId))!;
      expect(clock.runningSince).toBe(t0);
      expect(clock.runningSince! + clock.budgetMs).toBe(deadline.at);
    });

    it("stops, for good, a game made under other scenario data or an unknown scenario, and leaves the sweep", async () => {
      const store = await make();
      const h = harness(store, { scenarios: () => ({ scenario, version: "other" }) });
      const mismatch = await addGame(store, { deadline: true, humans: [ana, bea], timerMinutes: 10 });
      expect((await resolveTurn(h.deps, mismatch, "deadline", { turnNumber: 1 })).outcome).toBe("refused");
      expect((await load(store, mismatch)).record).toMatchObject({ status: "stopped", stopReason: "needs-version" });
      expect(await store.getDeadline(mismatch)).toBeUndefined();
      const unknown = harness(store, { scenarios: () => undefined });
      const other = await addGame(store, { allSent: true, deadline: true, humans: [ana, bea], timerMinutes: 10 });
      expect((await resolveIfReady(unknown.deps, other)).outcome).toBe("refused");
      expect((await load(store, other)).record.stopReason).toBe("needs-version");
      expect((await resolveIfReady(unknown.deps, other)).outcome).toBe("stopped");
    });

    it("sixty refused games ahead of one due game do not starve it", async () => {
      const store = await make();
      const h = harness(store);
      for (let i = 0; i < 60; i += 1) {
        const id = await addGame(store, {
          allSent: true,
          humans: [ana, bea],
          timerMinutes: 10,
          mutate: (r) => ({ ...r, scenarioVersion: "old" })
        });
        await store.saveGame({ ...(await load(store, id)).record, version: 2 }, 1, t0, {
          deadline: { at: t0 + i, turnNumber: 1 }
        });
      }
      const due = await addGame(store, { allSent: true, deadline: true, humans: [ana, bea], timerMinutes: 10 });
      await store.saveGame({ ...(await load(store, due)).record, version: 2 }, 1, t0, {
        deadline: { at: t0 + 100, turnNumber: 1 }
      });
      h.time = t0 + 20 * minute;
      const swept = await sweepDeadlines(h.deps, 50);
      expect(swept.results.filter((result) => result.outcome === "refused")).toHaveLength(60);
      expect(swept.results.filter((result) => result.outcome === "resolved")).toEqual([
        { gameId: due, outcome: "resolved", resolved: 1 }
      ]);
      expect((await sweepDeadlines(h.deps, 50)).results).toEqual([]);
    });

    it("the sweeper handles several due games, and one failing game blocks no other", async () => {
      const store = await make();
      const h = harness(store);
      const ids = [
        await addGame(store, { allSent: true, deadline: true, humans: [ana, bea], timerMinutes: 10 }),
        await addGame(store, { allSent: true, deadline: true, humans: [ana, bea], timerMinutes: 10 }),
        await addGame(store, { allSent: true, deadline: true, humans: [ana, bea], timerMinutes: 10 })
      ];
      const early = await addGame(store, { deadline: true, humans: [ana, bea], timerMinutes: 10 });
      await store.saveGame({ ...(await load(store, early)).record, version: 2 }, 1, t0, {
        deadline: { at: t0 + 99 * minute, turnNumber: 1 }
      });
      h.time = t0 + 20 * minute;
      const failing = ids[1]!;
      const broken: GameStore = {
        ...store,
        loadGame: (id, options) =>
          id === failing ? Promise.reject(new Error("table on fire: secret")) : store.loadGame(id, options)
      };
      const swept = await sweepDeadlines({ ...h.deps, store: broken });
      expect(swept.failed).toEqual([{ error: "Error", gameId: failing }]);
      expect(swept.results.filter((result) => result.outcome === "resolved")).toHaveLength(2);
      expect((await load(store, ids[0]!)).turnCount).toBe(1);
      expect((await load(store, ids[2]!)).turnCount).toBe(1);
      expect((await load(store, early)).turnCount).toBe(0);
      expect((await load(store, failing)).turnCount).toBe(0);
      // A second sweep finishes the failed one; the finished ones are not touched again.
      const again = await sweepDeadlines(h.deps);
      expect(again.results.map((result) => result.outcome)).toEqual(["resolved"]);
    });
  });
}

/** A store whose reads and writes yield a varying number of times, so racing callers interleave. */
function barrier(parties: number): { arrived: () => number; wait: () => Promise<void> } {
  let count = 0;
  let release: () => void = () => undefined;
  const open = new Promise<void>((done) => {
    release = done;
  });
  // Nobody goes on until every party has arrived; a party that never comes is the test's own timeout.
  return {
    arrived: () => count,
    wait: () => {
      count += 1;
      if (count >= parties) release();
      return open;
    }
  };
}

function delaying(store: GameStore, seed: number, gate?: ReturnType<typeof barrier>): GameStore {
  const yields = async (n: number): Promise<void> => {
    for (let i = 0; i < n; i += 1) await Promise.resolve();
  };
  return {
    ...store,
    loadGame: async (...args) => {
      const loaded = await store.loadGame(...args);
      await yields(seed % 5);
      return loaded;
    },
    saveGame: async (...args) => {
      await yields((seed >> 1) % 4);
      await gate?.wait();
      return store.saveGame(...args);
    },
    getDeadline: async (id) => {
      await yields(seed % 3);
      return store.getDeadline(id);
    }
  };
}

let tables = 0;
suites("memory", () => Promise.resolve(createMemoryStore()), false);
suites(
  "dynamodb",
  async () => {
    const client = localClient(started?.endpoint ?? "");
    const tableName = `turn-${String(process.pid)}-${String((tables += 1))}-${Date.now().toString(36)}`;
    await makeTable(client, tableName);
    return createDynamoStore({ client, sleep: () => Promise.resolve(), tableName });
  },
  started === undefined
);

describe("the emulator", () => {
  it("is there when CI runs these tests", () => {
    requireEmulator(started);
  });
});

export type { FactionId };
