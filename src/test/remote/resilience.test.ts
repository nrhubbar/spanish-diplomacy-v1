import { describe, expect, it, vi } from "vitest";
import { createDevAuth } from "../../main/remote/devAuth";
import { createRemoteClient } from "../../main/remote/client";
import { createTransport, timeoutSignal } from "../../main/remote/transport";
import { harness, republic, north, started } from "../server/http/harness";
import {
  fakeSockets,
  gid,
  handlerFetch,
  manualTimers,
  memoryStorage,
  player,
  someOrder,
  tick,
  until,
  fakeTimeEachTest
} from "./support";

fakeTimeEachTest();

const save = (revision: number, turnNumber = 1) => ({
  factionId: republic,
  kind: "save-orders" as const,
  orders: [],
  revision,
  turnNumber
});
const refusals = (p: ReturnType<typeof player>) =>
  p.events.flatMap((event) => (event.kind === "refused" ? [event] : []));

describe("a dropped socket", () => {
  it("reconnects with backoff and asks exactly once", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const sockets = fakeSockets();
    const clock = manualTimers();
    const fetched = handlerFetch(h);
    const ana = player(h, "ana", {
      fetch: fetched.fetch,
      sockets: sockets.factory,
      socketUrl: "wss://socket.test/?stage=x",
      timers: clock.timers
    });
    await ana.client.online.open(gid(gameId));
    await until(() => sockets.all.length === 1);
    expect(sockets.all[0]?.address).toContain("token=");
    sockets.all[0]?.open();
    expect(JSON.parse(sockets.all[0]?.sent[0] ?? "{}")).toEqual({ gameId, type: "watch" });
    // A first, clean connection owes no look: the server's answer says the version is the one held.
    const version = (await h.store.loadGame(gameId as never, { now: h.clock.now, turns: "none" }))?.record.version;
    sockets.all[0]?.message({ gameId, turnNumber: 1, type: "watching", version });
    expect(fetched.calls.count("GetGame")).toBe(1);
    // Someone else changes the game while the socket is down.
    sockets.all[0]?.drop();
    await h.call("bea", "StopSeat", { factionId: north, gameId, revision: 0, turnNumber: 1 });
    // Timers: the poll and the reconnect are both waiting; run the reconnect (the later one is the poll, the first is the reconnect's).
    expect(clock.pending()).toBeGreaterThan(0);
    for (let guard = 0; guard < 10 && sockets.all.length < 2; guard += 1) {
      clock.run();
      await Promise.resolve();
      await Promise.resolve();
    }
    await until(() => sockets.all.length === 2);
    // A look the timers started is let finish before counting.
    await tick(30);
    const before = fetched.calls.count("GetGame");
    sockets.all[1]?.open();
    sockets.all[1]?.message({ gameId, turnNumber: 1, type: "watching", version });
    await until(() => fetched.calls.count("GetGame") === before + 1);
    await until(() => ana.views().at(-1)?.ready.includes(north));
    // No more looks follow: exactly one GetGame for the reconnect.
    await tick(30);
    expect(fetched.calls.count("GetGame")).toBe(before + 1);
    // Waits grow with each failure and stay bounded.
    sockets.all[1]?.drop();
    expect(Math.max(...clock.waits.filter((wait) => wait !== 4 * 60_000))).toBeLessThanOrEqual(30_000);
    ana.client.dispose();
    expect(sockets.all[1]?.closed()).toBe(true);
  });

  it("asks once after a reconnect even when the server never answers `watching`, and when the answer names another version", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const sockets = fakeSockets();
    const clock = manualTimers();
    const fetched = handlerFetch(h);
    const ana = player(h, "ana", {
      fetch: fetched.fetch,
      sockets: sockets.factory,
      socketUrl: "wss://socket.test",
      timers: clock.timers
    });
    await ana.client.online.open(gid(gameId));
    await until(() => sockets.all.length === 1);
    sockets.all[0]?.open();
    // The first connection's answer names a newer version: one look.
    const known = fetched.calls.count("GetGame");
    sockets.all[0]?.message({ gameId, type: "watching", version: 5000 });
    await until(() => fetched.calls.count("GetGame") === known + 1);
    sockets.all[0]?.drop();
    for (let guard = 0; guard < 10 && sockets.all.length < 2; guard += 1) {
      clock.run();
      await tick(1);
    }
    await until(() => sockets.all.length === 2);
    const before = fetched.calls.count("GetGame");
    sockets.all[1]?.open();
    // No answer comes: the short wait stands in, once.
    for (let guard = 0; guard < 10 && fetched.calls.count("GetGame") === before; guard += 1) {
      clock.run();
      await tick(5);
    }
    await until(() => fetched.calls.count("GetGame") === before + 1);
    ana.client.dispose();
  });

  it("pings to keep the connection open, and reopens one the server refuses", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const sockets = fakeSockets();
    const clock = manualTimers();
    const ana = player(h, "ana", { sockets: sockets.factory, socketUrl: "wss://socket.test", timers: clock.timers });
    await ana.client.online.open(gid(gameId));
    await until(() => sockets.all.length === 1);
    sockets.all[0]?.open();
    expect(clock.waits).toContain(4 * 60_000);
    const sent = sockets.all[0]?.sent.length ?? 0;
    for (let guard = 0; guard < 10 && (sockets.all[0]?.sent.length ?? 0) === sent; guard += 1) clock.run();
    expect(JSON.parse(sockets.all[0]?.sent.at(-1) ?? "{}")).toEqual({ type: "ping" });
    sockets.all[0]?.message({ type: "pong" });
    sockets.all[0]?.message({ gameId, kind: "a-kind-from-the-future", type: "game-changed", version: 0, extra: true });
    sockets.all[0]?.message({ type: "refused" });
    expect(sockets.all[0]?.closed()).toBe(true);
    for (let guard = 0; guard < 10 && sockets.all.length < 2; guard += 1) {
      clock.run();
      await tick(1);
    }
    await until(() => sockets.all.length === 2);
    ana.client.dispose();
  });

  it("ignores messages that are not news, and news of another game", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const sockets = fakeSockets();
    const fetched = handlerFetch(h);
    const ana = player(h, "ana", { fetch: fetched.fetch, sockets: sockets.factory, socketUrl: "wss://socket.test" });
    await ana.client.online.open(gid(gameId));
    await until(() => sockets.all.length === 1);
    sockets.all[0]?.open();
    const known = fetched.calls.count("GetGame");
    sockets.all[0]?.message({ gameId, type: "game-changed", version: 1 });
    sockets.all[0]?.message({ gameId: "other", type: "game-changed", version: 9999 });
    sockets.all[0]?.message({ nonsense: true });
    sockets.all[0]?.drop();
    await tick(20);
    expect(fetched.calls.count("GetGame")).toBe(known);
    ana.client.dispose();
  });

  it("polls with the version it knows while the socket is down and the page is visible", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const clock = manualTimers();
    const fetched = handlerFetch(h);
    let visible = false;
    const ana = player(h, "ana", { fetch: fetched.fetch, timers: clock.timers, visible: () => visible });
    await ana.client.online.open(gid(gameId));
    const known = fetched.calls.count("GetGame");
    clock.run();
    expect(fetched.calls.count("GetGame")).toBe(known);
    visible = true;
    clock.run();
    await until(() => fetched.calls.count("GetGame") === known + 1);
    const polled = fetched.calls.list.filter((call) => call.action === "GetGame").at(-1)?.body as {
      knownVersion?: number;
    };
    expect(polled.knownVersion).toBeGreaterThan(0);
    // Nothing changed, so nothing was fetched or shown.
    expect(fetched.calls.count("GetTurn")).toBe(1);
    // The turn moves on: the next poll fetches the game and the turn.
    await h.call("bea", "StopSeat", { factionId: north, gameId, revision: 0, turnNumber: 1 });
    clock.run();
    await until(() => fetched.calls.count("GetTurn") === 2);
    ana.client.dispose();
  });
});

describe("busy and the network", () => {
  const options = { apiUrl: "https://api.test", retry: { attempts: 4, baseMs: 100, maxMs: 250 }, random: () => 1 };
  const signedIn = () => {
    const auth = createDevAuth(memoryStorage());
    void auth.signIn("ana");
    return auth;
  };
  const busy = () => new Response(JSON.stringify({ code: "busy", retryable: true }), { status: 503 });

  it("retries busy with growing waits, then succeeds", async () => {
    const waits: number[] = [];
    let calls = 0;
    const transport = createTransport({
      ...options,
      auth: signedIn(),
      fetch: () => {
        calls += 1;
        return Promise.resolve(calls < 3 ? busy() : new Response(JSON.stringify({ games: [] }), { status: 200 }));
      },
      sleep: (ms) => {
        waits.push(ms);
        return Promise.resolve();
      }
    });
    expect(await transport.call("ListGames", {})).toEqual({ ok: true, value: { games: [] } });
    expect(calls).toBe(3);
    expect(waits).toEqual([100, 200]);
  });

  it("retries busy a bounded number of times, then surfaces it to the player", async () => {
    const h = harness();
    let calls = 0;
    const fetched = handlerFetch(h);
    const ana = player(h, "ana", {
      fetch: () => {
        calls += 1;
        return Promise.resolve(busy());
      },
      retry: { attempts: 3, baseMs: 1, maxMs: 2 }
    });
    expect(await ana.client.online.list()).toEqual({ ok: false, refusal: { code: "busy" } });
    expect(calls).toBe(3);
    expect(fetched.calls.list).toHaveLength(0);
  });

  it("retries a network error, jittered, and gives up as a network refusal", async () => {
    const waits: number[] = [];
    let calls = 0;
    const transport = createTransport({
      ...options,
      auth: signedIn(),
      fetch: () => {
        calls += 1;
        return Promise.reject(new TypeError("offline"));
      },
      random: () => 0,
      sleep: (ms) => {
        waits.push(ms);
        return Promise.resolve();
      }
    });
    expect(await transport.call("ListGames", {})).toMatchObject({ ok: false, refusal: { code: "network" } });
    expect(calls).toBe(4);
    expect(waits).toEqual([50, 100, 125]);
  });

  it("gives up a call that takes too long as a network failure: retried, except CreateGame", async () => {
    const asked: number[] = [];
    let calls = 0;
    const transport = createTransport({
      ...options,
      auth: signedIn(),
      // The line hangs: only the timeout's signal ends the call.
      fetch: (_input, init) => {
        calls += 1;
        return init?.signal?.aborted === true
          ? Promise.reject(new DOMException("timed out", "TimeoutError"))
          : new Promise(() => undefined);
      },
      sleep: () => Promise.resolve(),
      timeoutMs: 1234,
      timeoutSignal: (ms) => {
        asked.push(ms);
        return AbortSignal.abort();
      }
    });
    expect(await transport.call("ListGames", {})).toMatchObject({ ok: false, refusal: { code: "network" } });
    expect(calls).toBe(4);
    expect(asked).toEqual([1234, 1234, 1234, 1234]);
    calls = 0;
    expect(await transport.call("CreateGame", { scenarioId: "s", timerMinutes: 0 })).toMatchObject({
      ok: false,
      refusal: { code: "network" }
    });
    expect(calls).toBe(1);
  });

  it("ends a call after its time with AbortSignal.timeout, or a timer where the browser lacks it", async () => {
    const native = vi.fn((ms: number) => AbortSignal.abort(ms));
    expect(timeoutSignal(1234, { timeout: native }).aborted).toBe(true);
    expect(native).toHaveBeenCalledWith(1234);
    const fallback = timeoutSignal(1000, {});
    expect(fallback.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(fallback.aborted).toBe(true);
    expect((fallback.reason as DOMException).name).toBe("TimeoutError");
    expect(timeoutSignal(5).aborted).toBe(false);
  });

  it("treats a 503 with no body as busy, a refusal we do not know as internal, and nonsense as a bad response", async () => {
    const reply = (body: string, status: number) =>
      createTransport({
        ...options,
        auth: signedIn(),
        fetch: () => Promise.resolve(new Response(body, { status })),
        retry: { attempts: 1, baseMs: 1, maxMs: 1 },
        sleep: () => Promise.resolve()
      }).call("ListGames", {});
    expect(await reply("", 503)).toMatchObject({ refusal: { code: "busy" } });
    expect(await reply(JSON.stringify({ code: "from-the-future" }), 409)).toMatchObject({
      refusal: { code: "internal" }
    });
    expect(await reply("{}", 200)).toMatchObject({ refusal: { code: "bad-response" } });
    expect(await reply("", 403)).toMatchObject({ refusal: { code: "not-your-seat" } });
    expect(await reply("<html>", 502)).toMatchObject({ refusal: { code: "bad-response" } });
  });

  it("does not call the API when signed out", async () => {
    const auth = createDevAuth(memoryStorage());
    let calls = 0;
    const transport = createTransport({
      ...options,
      auth,
      fetch: () => {
        calls += 1;
        return Promise.resolve(busy());
      }
    });
    expect(await transport.call("ListGames", {})).toEqual({ ok: false, refusal: { code: "signed-out" } });
    expect(calls).toBe(0);
  });

  it("retries while the token cannot be refreshed for want of a network", async () => {
    let tries = 0;
    const auth = {
      ...signedIn(),
      header: () => {
        tries += 1;
        return tries < 3 ? Promise.resolve(undefined) : Promise.resolve("Dev ana");
      }
    };
    const flaky = createTransport({
      ...options,
      auth,
      fetch: () => Promise.resolve(new Response(JSON.stringify({ games: [] }))),
      sleep: () => Promise.resolve()
    });
    expect(await flaky.call("ListGames", {})).toMatchObject({ ok: true });
    const throwing = { ...signedIn(), header: () => Promise.reject(new Error("refresh failed")) };
    expect(
      await createTransport({
        ...options,
        auth: throwing,
        fetch: () => Promise.resolve(busy()),
        retry: { attempts: 1, baseMs: 1, maxMs: 1 }
      }).call("ListGames", {})
    ).toMatchObject({ refusal: { code: "network" } });
  });
});

describe("a token the server turns down", () => {
  it("gives the signed-out state for a forged or expired token", async () => {
    const h = harness();
    const forged = createDevAuth(memoryStorage());
    void forged.signIn("ana");
    const states: string[] = [];
    forged.subscribe((state) => {
      states.push(state.kind);
    });
    // The API's authorizer answers 401 to a token it does not accept; the handlers here are not reached.
    const client = createRemoteClient({
      apiUrl: "https://api.test",
      auth: { ...forged, header: () => Promise.resolve("Bearer forged.token.value") },
      fetch: handlerFetch(h).fetch,
      makeSocket: fakeSockets().factory
    });
    expect(await client.online.list()).toEqual({ ok: false, refusal: { code: "signed-out" } });
    expect(forged.state()).toEqual({ kind: "signed-out" });
    expect(states).toEqual(["signed-out"]);
    const events: unknown[] = [];
    client.subscribe((event) => {
      events.push(event);
    });
    expect(await client.online.open(gid("g"))).toEqual({ ok: false, refusal: { code: "signed-out" } });
  });
});

describe("saving orders", () => {
  it("adopts the server's saved orders on stale-revision, and tells the caller", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const ana = player(h, "ana");
    await ana.client.online.open(gid(gameId));
    const real = someOrder(ana.views().at(-1), republic);
    ana.client.send({ command: { ...save(5), orders: [real] }, gameId: gid(gameId), kind: "game" });
    await until(() =>
      h.store
        .loadGame(gameId as never, { now: h.clock.now, turns: "none" })
        .then((stored) => stored?.record.orders[republic]?.revision === 5)
    );
    ana.client.send({ command: save(2), gameId: gid(gameId), kind: "game" });
    await until(() => refusals(ana).length === 1);
    expect(refusals(ana)[0]).toEqual({
      kind: "refused",
      refusal: { code: "stale-revision", online: true },
      turnNumber: 1
    });
    // The view with the server's copy came first, so the words are read against it.
    const last = ana.events.at(-2);
    expect(last).toMatchObject({ kind: "view", view: { saved: { ended: false, revision: 5 } } });
  });

  it("saves only the last of a burst of changes", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const fetched = handlerFetch(h);
    const ana = player(h, "ana", { debounceMs: 30, fetch: fetched.fetch });
    await ana.client.online.open(gid(gameId));
    for (const revision of [1, 2, 3]) ana.client.send({ command: save(revision), gameId: gid(gameId), kind: "game" });
    await until(() => fetched.calls.count("CreateOrders") === 1);
    expect(
      (fetched.calls.list.find((call) => call.action === "CreateOrders")?.body as { revision: number }).revision
    ).toBe(3);
    // The save coming back over the socket is not pushed back over the player's own edits.
    const shown = ana.views().length;
    await tick(60);
    expect(ana.views()).toHaveLength(shown);
  });

  it("does not push the echo of the player's own save, but does push anything else", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const sockets = fakeSockets();
    const ana = player(h, "ana", { sockets: sockets.factory, socketUrl: "wss://socket.test" });
    await ana.client.online.open(gid(gameId));
    sockets.all[0]?.open();
    ana.client.send({ command: save(1), gameId: gid(gameId), kind: "game" });
    await until(() =>
      h.store
        .loadGame(gameId as never, { now: h.clock.now, turns: "none" })
        .then((stored) => stored?.record.orders[republic]?.revision === 1)
    );
    const shown = ana.views().length;
    sockets.all[0]?.message({ gameId, type: "game-changed", version: 10_000 });
    await tick(40);
    expect(ana.views()).toHaveLength(shown);
    // A change in who is ready is news.
    await h.call("bea", "StopSeat", { factionId: north, gameId, revision: 0, turnNumber: 1 });
    sockets.all[0]?.message({ gameId, type: "game-changed", version: 20_000 });
    await until(() => ana.views().length === shown + 1);
  });

  it("brings the player up to date and says why when time is up", async () => {
    const h = harness();
    const { gameId } = await started(h, 10);
    const ana = player(h, "ana");
    await ana.client.online.open(gid(gameId));
    await h.call("ana", "StopSeat", { factionId: republic, gameId, revision: 0, turnNumber: 1 });
    h.clock.now += 20 * 60_000;
    ana.client.send({
      command: { factionId: republic, kind: "end-turn", orders: [], revision: 1, turnNumber: 1 },
      gameId: gid(gameId),
      kind: "game"
    });
    await until(() => refusals(ana).length > 0);
    expect(refusals(ana)[0]?.refusal).toEqual({ code: "deadline-passed", online: true });
    ana.client.send({ command: save(9), gameId: gid(gameId), kind: "game" });
    await until(() => refusals(ana).length > 1);
    expect(refusals(ana)[1]?.refusal.code).toBe("deadline-passed");
  });

  it("carries the engine's reason when orders are turned down", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const ana = player(h, "ana");
    await ana.client.online.open(gid(gameId));
    const bad = { factionId: republic, kind: "disband", unitId: "ghost" };
    ana.client.send({ command: { ...save(1), orders: [bad as never] }, gameId: gid(gameId), kind: "game" });
    await until(() => refusals(ana).length > 0);
    expect(refusals(ana)[0]?.refusal.code).toBe("bad-orders");
  });

  it("tells the player when the server cannot be reached for End Turn, and leaves the view alone", async () => {
    const h = harness();
    const { gameId } = await started(h);
    let down = false;
    const real = handlerFetch(h).fetch;
    const ana = player(h, "ana", {
      fetch: (input, init) => (down ? Promise.reject(new TypeError("offline")) : real(input, init))
    });
    await ana.client.online.open(gid(gameId));
    const shown = ana.views().length;
    down = true;
    ana.client.send({
      command: { factionId: republic, kind: "end-turn", orders: [], revision: 1, turnNumber: 1 },
      gameId: gid(gameId),
      kind: "game"
    });
    await until(() => refusals(ana).length > 0);
    expect(refusals(ana)[0]?.refusal).toEqual({ code: "network", online: true });
    expect(ana.views()).toHaveLength(shown);
  });
});
