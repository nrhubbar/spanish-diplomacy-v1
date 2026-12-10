import { describe, expect, it } from "vitest";
import { harness, lobby, north, republic, started } from "../server/http/harness";
import { scenario } from "../server/fixtures";
import { fakeSockets, gid, handlerFetch, manualTimers, player, until, fakeTimeEachTest } from "./support";

fakeTimeEachTest();

const refusals = (p: ReturnType<typeof player>) =>
  p.events.flatMap((event) => (event.kind === "refused" ? [event] : []));
const target = (input: string | URL | Request): string =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

describe("replies this client does not expect", () => {
  it("calls a reply that is `unchanged` to a first look a bad response", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const fetching = (() =>
      Promise.resolve(new Response(JSON.stringify({ unchanged: true, version: 1 }), { status: 200 }))) as typeof fetch;
    const ana = player(h, "ana", { fetch: fetching });
    expect(await ana.client.online.open(gid(gameId))).toEqual({ ok: false, refusal: { code: "bad-response" } });
    expect(await ana.client.online.find({ gameId: gid(gameId) })).toEqual({
      ok: false,
      refusal: { code: "bad-response" }
    });
  });

  it("says so when the turn has no board, and copes with a turn that lists no one ready", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const real = handlerFetch(h).fetch;
    let mode: "board" | "ready" = "board";
    const fetching = (async (input, init) => {
      const reply = await real(input, init);
      if (!target(input).endsWith("/GetTurn")) return reply;
      const body = (await reply.json()) as { turn: Record<string, unknown> };
      const turn = { ...body.turn };
      delete turn["ready"];
      if (mode === "board") delete turn["board"];
      return new Response(JSON.stringify({ turn }), { status: 200 });
    }) as typeof fetch;
    const ana = player(h, "ana", { fetch: fetching });
    await ana.client.online.open(gid(gameId));
    expect(refusals(ana)[0]?.refusal).toMatchObject({ code: "bad-response" });
    mode = "ready";
    await ana.client.online.open(gid(gameId));
    expect(ana.views().at(-1)?.ready).toEqual([]);
  });

  it("passes every option through, and names the faction when making a game or taking a seat without a code", async () => {
    const h = harness();
    const sockets = fakeSockets();
    const clock = manualTimers();
    const ana = player(h, "ana", {
      pollMs: 1000,
      random: () => 0.5,
      retry: { attempts: 2, baseMs: 1, maxMs: 1 },
      sleep: () => Promise.resolve(),
      sockets: sockets.factory,
      socketUrl: "wss://s",
      timers: clock.timers
    });
    const made = await ana.client.online.create({ factionId: north, scenarioId: scenario.id, timerMinutes: 0 });
    expect(made.ok && made.value.seats.find((seat) => seat.mine)?.factionId).toBe(north);
    if (!made.ok) return;
    const bea = player(h, "bea");
    const taken = await bea.client.online.takeSeat(made.value.gameId, republic);
    expect(taken.ok).toBe(false);
    const asked = await bea.client.online.requestSeat(made.value.gameId, republic);
    expect(asked.ok).toBe(false);
    await ana.client.online.open(made.value.gameId);
    expect(clock.waits).toContain(1000);
    ana.client.dispose();
  });
});

describe("saves that cross", () => {
  it("drops a save the server refuses outright", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const ana = player(h, "ana", { debounceMs: 2 });
    await ana.client.online.open(gid(gameId));
    // A save for another turn is refused outright and not kept.
    ana.client.send({
      command: { factionId: republic, kind: "save-orders", orders: [], revision: 9, turnNumber: 7 },
      gameId: gid(gameId),
      kind: "game"
    });
    await until(() => refusals(ana).length > 0);
    expect(refusals(ana)[0]?.refusal).toMatchObject({ code: "wrong-turn" });
    expect(ana.client.online.hasUnsaved()).toBe(false);
  });

  it("answers a stale save with no copy of the orders by looking again and saying so", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const real = handlerFetch(h).fetch;
    const fetching = (async (input, init) => {
      const reply = await real(input, init);
      if (!target(input).endsWith("/CreateOrders") || reply.status !== 409) return reply;
      const body = (await reply.json()) as Record<string, unknown>;
      delete body["saved"];
      return new Response(JSON.stringify(body), { status: 409 });
    }) as typeof fetch;
    const ana = player(h, "ana", { debounceMs: 2, fetch: fetching });
    await ana.client.online.open(gid(gameId));
    await h.call("ana", "CreateOrders", { factionId: republic, gameId, orders: [], revision: 4, turnNumber: 1 });
    ana.client.send({
      command: { factionId: republic, kind: "save-orders", orders: [], revision: 2, turnNumber: 1 },
      gameId: gid(gameId),
      kind: "game"
    });
    await until(() => refusals(ana).length > 0);
    expect(refusals(ana)[0]?.refusal).toMatchObject({ code: "stale-revision" });
  });

  it("does nothing for a save when no game is open, or for another game", async () => {
    const h = harness();
    const { gameId } = await lobby(h);
    const ana = player(h, "ana");
    ana.client.send({
      command: { factionId: republic, kind: "save-orders", orders: [], revision: 1, turnNumber: 1 },
      gameId: gid(gameId),
      kind: "game"
    });
    ana.client.send({
      command: { factionId: republic, kind: "end-turn", orders: [], revision: 1, turnNumber: 1 },
      gameId: gid(gameId),
      kind: "game"
    });
    await until(() => refusals(ana).length === 2);
    expect(refusals(ana).every((event) => event.refusal.code === "unknown-game")).toBe(true);
  });
});

describe("live, one more time", () => {
  it("a socket closing before it opens retries, and the poll stays single", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const sockets = fakeSockets();
    const clock = manualTimers();
    const ana = player(h, "ana", { sockets: sockets.factory, socketUrl: "wss://s", timers: clock.timers });
    await ana.client.online.open(gid(gameId));
    await until(() => sockets.all.length === 1);
    sockets.all[0]?.drop();
    sockets.all[0]?.drop();
    expect(clock.pending()).toBeLessThanOrEqual(3);
    ana.client.dispose();
  });
});
