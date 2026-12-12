import { describe, expect, it, vi } from "vitest";
import type { OnlineRefusal } from "../../main/game/client";
import type { Core } from "../../main/remote/core";
import { untilReady } from "../../main/remote/ready";
import { handle } from "../../server/http/handlers";
import { setupGame, failJob } from "../../server/worker";
import { scenario, scenarioVersion } from "../server/fixtures";
import { bodyOf, harness, people } from "../server/http/harness";
import { fakeSockets, fakeTimeEachTest, gid, manualTimers, player, until } from "./support";

fakeTimeEachTest();

const game = (status: string, version = 1) => ({
  game: { gameId: "g-1", host: true, scenarioId: "s", seats: [], status, timerMinutes: 0, turnNumber: 1, version }
});
type Answer = { ok: true; value: unknown } | { ok: false; refusal: OnlineRefusal };

/** A core whose GetGame answers from a list (the last one again once it runs out), on timers the test runs. */
function rig(answers: Answer[]) {
  const timers = manualTimers();
  const call = vi.fn(() => Promise.resolve(answers.length > 1 ? answers.shift()! : answers[0]!));
  const core = { timers: timers.timers, transport: { call } } as unknown as Core;
  const live = { check: (): void => undefined, stop: vi.fn() };
  const options = {
    live: (_id: string, check: () => void) => {
      live.check = check;
      return { stop: live.stop };
    }
  };
  return { call, core, live, options, timers };
}
const settle = () => vi.advanceTimersByTimeAsync(0);

describe("waiting for a game the server is setting up", () => {
  it("looks at once, then polls with growing waits up to ten seconds, until the game is ready", async () => {
    const r = rig([
      ...Array.from({ length: 6 }, () => ({ ok: true as const, value: game("SETTING_UP", 0) })),
      { ok: true, value: game("LOBBY") }
    ]);
    const waited = untilReady(r.core, gid("g-1"), r.options).done;
    for (let i = 0; i < 6; i += 1) {
      await settle();
      r.timers.run();
    }
    const result = await waited;
    expect(result).toMatchObject({ ok: true, value: { gameId: "g-1", status: "LOBBY" } });
    expect(r.timers.waits).toEqual([2000, 4000, 8000, 10_000, 10_000, 10_000]);
    expect(r.live.stop).toHaveBeenCalled();
    expect(r.timers.pending()).toBe(0);
  });

  it("looks again when the socket says the game changed, once more if a look is already out", async () => {
    const r = rig([
      { ok: true, value: game("SETTING_UP", 0) },
      { ok: true, value: { unchanged: true, version: 0 } },
      { ok: true, value: game("LOBBY") }
    ]);
    const waited = untilReady(r.core, gid("g-1"), r.options).done;
    r.live.check();
    r.live.check();
    await settle();
    // The look at once, then one more for the pushes that came while it was out: two calls, and the poll is next.
    expect(r.call).toHaveBeenCalledTimes(2);
    r.live.check();
    expect(await waited).toMatchObject({ ok: true, value: { status: "LOBBY" } });
  });

  it("ends with game-stuck for a game the server gave up on, and with a refusal that is not of the moment", async () => {
    const stuck = rig([{ ok: true, value: game("STUCK") }]);
    expect(await untilReady(stuck.core, gid("g-1"), stuck.options).done).toEqual({
      ok: false,
      refusal: { code: "game-stuck" }
    });
    const gone = rig([
      { ok: false, refusal: { code: "network" } },
      { ok: false, refusal: { code: "unknown-game" } }
    ]);
    const waited = untilReady(gone.core, gid("g-1"), gone.options).done;
    await settle();
    gone.timers.run();
    expect(await waited).toEqual({ ok: false, refusal: { code: "unknown-game" } });
  });

  it("stops after its last poll as busy", async () => {
    const r = rig([{ ok: true, value: game("SETTING_UP", 0) }]);
    const waited = untilReady(r.core, gid("g-1"), { ...r.options, maxPolls: 2 }).done;
    for (let i = 0; i < 3; i += 1) {
      await settle();
      r.timers.run();
    }
    expect(await waited).toEqual({ ok: false, refusal: { code: "busy" } });
  });
});

describe("stopping the wait", () => {
  it("ends it at once, closes its socket and stops its polls", async () => {
    const r = rig([{ ok: true, value: game("SETTING_UP", 0) }]);
    const wait = untilReady(r.core, gid("g-1"), r.options);
    await settle();
    wait.stop();
    expect(await wait.done).toEqual({ ok: false, refusal: { code: "setting-up" } });
    expect(r.live.stop).toHaveBeenCalled();
    expect(r.timers.pending()).toBe(0);
  });
});

describe("the online client and a game being set up", () => {
  /** A game made with no job runner: it stays SETTING_UP until the test runs the worker. */
  async function pending(h: ReturnType<typeof harness>): Promise<string> {
    const deps = { ...h.deps, startJob: () => Promise.resolve() };
    const made = await handle(
      "CreateGame",
      deps,
      { playerId: people.ana },
      { scenarioId: scenario.id, timerMinutes: 0 }
    );
    return bodyOf(made)["gameId"] as string;
  }
  const worker = (h: ReturnType<typeof harness>) => ({
    log: () => undefined,
    turn: { ...h.turn, scenarios: () => ({ scenario, version: scenarioVersion }) }
  });

  it("opens one once the server has set it up", async () => {
    const h = harness();
    const gameId = await pending(h);
    const ana = player(h, "ana", { sockets: fakeSockets().factory, socketUrl: "wss://socket.test" });
    let opened: unknown;
    void ana.client.online.open(gid(gameId)).then((result) => {
      opened = result;
    });
    await setupGame(worker(h), gid(gameId));
    await until(() => opened !== undefined);
    expect(opened).toMatchObject({ ok: true, value: { status: "LOBBY" } });
  });

  it("stops waiting for one when the game is closed", async () => {
    const h = harness();
    const gameId = await pending(h);
    const ana = player(h, "ana", { sockets: fakeSockets().factory, socketUrl: "wss://socket.test" });
    const opening = ana.client.online.open(gid(gameId));
    await settle();
    ana.client.online.close();
    expect(await opening).toEqual({ ok: false, refusal: { code: "setting-up" } });
  });

  it("refuses to open one the server gave up on", async () => {
    const h = harness();
    const gameId = await pending(h);
    await failJob(worker(h), { gameId: gid(gameId), kind: "setup" }, "TypeError: x");
    const ana = player(h, "ana");
    expect(await ana.client.online.open(gid(gameId))).toEqual({ ok: false, refusal: { code: "game-stuck" } });
  });
});
