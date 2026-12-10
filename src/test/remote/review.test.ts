import { describe, expect, it } from "vitest";
import { createRemoteClient } from "../../main/remote/client";
import { createDevAuth } from "../../main/remote/devAuth";
import { scenario } from "../server/fixtures";
import { harness, lobby, republic, started } from "../server/http/harness";
import {
  fakePage,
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

const refusals = (p: ReturnType<typeof player>) =>
  p.events.flatMap((event) => (event.kind === "refused" ? [event] : []));
const stored = async (h: ReturnType<typeof harness>, gameId: string) =>
  (await h.store.loadGame(gameId as never, { now: h.clock.now, turns: "none" }))?.record;
const saveOf = (orders: unknown[], revision: number) => ({
  factionId: republic,
  kind: "save-orders" as const,
  orders: orders as never,
  revision,
  turnNumber: 1
});

/** A fetch that does the call for real and then loses the reply, for the first `times` calls of an action. */
function losing(real: typeof fetch, action: string, times = 1): typeof fetch {
  let left = times;
  return (input, init) => {
    const target = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!target.endsWith(`/${action}`) || left <= 0) return real(input, init);
    left -= 1;
    return real(input, init).then(() => {
      throw new TypeError("the reply was lost");
    });
  };
}

describe("M1: a socket the server refuses", () => {
  it("is not reconnected every second: one look, polling, and a long wait before the socket is tried again", async () => {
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
    const known = fetched.calls.count("GetGame");
    // Only what the refusal itself schedules counts: the ping and the poll were set before it.
    const mark = clock.waits.length;
    sockets.all[0]?.message({ type: "refused" });
    expect(sockets.all[0]?.closed()).toBe(true);
    await until(() => fetched.calls.count("GetGame") === known + 1);
    const after = clock.waits.slice(mark);
    // The poll (20 s) and the next socket try, which is minutes away, not a second.
    expect(after.filter((wait) => wait < 20_000)).toEqual([]);
    expect(after.some((wait) => wait >= 30_000 && wait !== 240_000)).toBe(true);
    // A close that follows the refusal does not start the quick retry as well.
    sockets.all[0]?.drop();
    await tick();
    expect(sockets.all).toHaveLength(1);
    ana.client.dispose();
  });

  it("shows a deleted game as unknown", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const sockets = fakeSockets();
    const ana = player(h, "ana", { sockets: sockets.factory, socketUrl: "wss://socket.test" });
    await ana.client.online.open(gid(gameId));
    await until(() => sockets.all.length === 1);
    sockets.all[0]?.open();
    await h.store.deleteGame(gameId as never);
    sockets.all[0]?.message({ type: "refused" });
    await until(() => refusals(ana).length > 0);
    expect(refusals(ana)[0]?.refusal).toMatchObject({ code: "unknown-game" });
    ana.client.dispose();
  });

  it("does not forgive a connection that opens and is dropped before `watching`: each wait is twice the one before", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const sockets = fakeSockets();
    const clock = manualTimers();
    const ana = player(h, "ana", {
      random: () => 1,
      sockets: sockets.factory,
      socketUrl: "wss://socket.test",
      timers: clock.timers
    });
    await ana.client.online.open(gid(gameId));
    for (let round = 0; round < 4; round += 1) {
      await until(() => sockets.all.length === round + 1);
      sockets.all[round]?.open();
      sockets.all[round]?.drop();
      for (let guard = 0; guard < 12 && sockets.all.length < round + 2; guard += 1) {
        clock.run();
        await tick(1);
      }
    }
    // Not the poll (20 s), the ping (4 min) or the wait for an answer (3 s): the socket's own retries.
    expect(clock.waits.filter((wait) => ![3000, 20_000, 240_000].includes(wait))).toEqual([1000, 2000, 4000, 8000]);
    ana.client.dispose();
  });

  it("ignores what a replaced socket says", async () => {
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
    sockets.all[0]?.drop();
    const known = fetched.calls.count("GetGame");
    sockets.all[0]?.message({ gameId, type: "game-changed", version: 99_999 });
    sockets.all[0]?.message({ type: "refused" });
    await tick();
    expect(fetched.calls.count("GetGame")).toBe(known);
    ana.client.dispose();
  });
});

describe("M2: a save whose first try landed", () => {
  it("is a success when the retry finds the same save held, and says nothing", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const real = handlerFetch(h).fetch;
    const ana = player(h, "ana", { fetch: losing(real, "CreateOrders") });
    await ana.client.online.open(gid(gameId));
    const order = someOrder(ana.views().at(-1), republic);
    ana.client.send({ command: saveOf([order], 1), gameId: gid(gameId), kind: "game" });
    await until(() => !ana.client.online.hasUnsaved() && ana.views().length > 0);
    await tick(30);
    expect((await stored(h, gameId))?.orders[republic]?.revision).toBe(1);
    expect(refusals(ana)).toEqual([]);
    expect(ana.client.online.hasUnsaved()).toBe(false);
    // The player's screen was not given the server's copy over the top of their draft.
    expect(ana.views().filter((view) => view.saved?.orders.length === 1)).toEqual([]);
  });

  it("sends a newer draft on top of the server's copy instead of reverting to it", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const real = handlerFetch(h);
    const ana = player(h, "ana", { debounceMs: 5, fetch: real.fetch });
    await ana.client.online.open(gid(gameId));
    const order = someOrder(ana.views().at(-1), republic);
    // The server already holds revision 3, saved by an earlier try of this player.
    await h.call("ana", "CreateOrders", { factionId: republic, gameId, orders: [order], revision: 3, turnNumber: 1 });
    ana.client.send({ command: saveOf([], 1), gameId: gid(gameId), kind: "game" });
    ana.client.send({ command: saveOf([], 4), gameId: gid(gameId), kind: "game" });
    await until(async () => (await stored(h, gameId))?.orders[republic]?.revision === 4);
    expect(refusals(ana)).toEqual([]);
  });
});

describe("M3 and M4: orders that are not lost", () => {
  it("sends what is waiting when the player leaves, closes, or opens another game", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const ana = player(h, "ana", { debounceMs: 60_000 });
    await ana.client.online.open(gid(gameId));
    const order = someOrder(ana.views().at(-1), republic);
    ana.client.send({ command: saveOf([order], 1), gameId: gid(gameId), kind: "game" });
    expect(ana.client.online.hasUnsaved()).toBe(true);
    ana.client.send({ gameId: gid(gameId), kind: "leave" });
    await until(async () => (await stored(h, gameId))?.orders[republic]?.revision === 1);
    expect(ana.client.online.hasUnsaved()).toBe(false);

    await ana.client.online.open(gid(gameId));
    ana.client.send({ command: saveOf([order], 2), gameId: gid(gameId), kind: "game" });
    ana.client.online.close();
    await until(async () => (await stored(h, gameId))?.orders[republic]?.revision === 2);

    await ana.client.online.open(gid(gameId));
    ana.client.send({ command: saveOf([order], 3), gameId: gid(gameId), kind: "game" });
    await ana.client.online.open(gid(gameId));
    await until(async () => (await stored(h, gameId))?.orders[republic]?.revision === 3);

    ana.client.send({ command: saveOf([order], 4), gameId: gid(gameId), kind: "game" });
    ana.client.dispose();
    await until(async () => (await stored(h, gameId))?.orders[republic]?.revision === 4);
  });

  it("sends with keepalive when the page is hidden", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const real = handlerFetch(h).fetch;
    const inits: (RequestInit | undefined)[] = [];
    const page = fakePage();
    const ana = player(h, "ana", {
      debounceMs: 60_000,
      fetch: (input, init) => {
        inits.push(init);
        return real(input, init);
      },
      page
    });
    await ana.client.online.open(gid(gameId));
    const order = someOrder(ana.views().at(-1), republic);
    ana.client.send({ command: saveOf([order], 1), gameId: gid(gameId), kind: "game" });
    page.fire("hidden");
    await until(async () => (await stored(h, gameId))?.orders[republic]?.revision === 1);
    expect(inits.at(-1)?.keepalive).toBe(true);
    ana.client.dispose();
  });

  it("keeps a save the network lost, says so, and sends it again when the line is back", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const real = handlerFetch(h).fetch;
    let down = false;
    const page = fakePage();
    const ana = player(h, "ana", {
      fetch: (input, init) => (down ? Promise.reject(new TypeError("offline")) : real(input, init)),
      page
    });
    const flags: boolean[] = [];
    ana.client.online.subscribeUnsaved((value) => {
      flags.push(value);
    });
    await ana.client.online.open(gid(gameId));
    const order = someOrder(ana.views().at(-1), republic);
    down = true;
    ana.client.send({ command: saveOf([order], 1), gameId: gid(gameId), kind: "game" });
    // A save the line lost is the pill's to tell ("Not saved yet"), never an error.
    await until(() => ana.client.online.hasUnsaved());
    expect(refusals(ana)).toHaveLength(0);
    down = false;
    page.fire("online");
    await until(() => !ana.client.online.hasUnsaved());
    expect((await stored(h, gameId))?.orders[republic]?.revision).toBe(1);
    expect(flags).toEqual([true, false]);
    // Nothing is said while it is retried quietly.
    expect(refusals(ana)).toHaveLength(0);
  });

  it("sends it again after the next successful look, and End Turn carries the newest orders", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const real = handlerFetch(h).fetch;
    let down = false;
    const page = fakePage();
    const ana = player(h, "ana", {
      fetch: (input, init) => (down ? Promise.reject(new TypeError("offline")) : real(input, init)),
      page
    });
    await ana.client.online.open(gid(gameId));
    const order = someOrder(ana.views().at(-1), republic);
    down = true;
    ana.client.send({ command: saveOf([order], 1), gameId: gid(gameId), kind: "game" });
    await until(() => ana.client.online.hasUnsaved());
    down = false;
    ana.client.send({ gameId: gid(gameId), kind: "expire", turnNumber: 1 });
    await until(() => !ana.client.online.hasUnsaved());
    expect((await stored(h, gameId))?.orders[republic]?.revision).toBe(1);
    // End Turn that cannot be sent keeps its orders to be sent again.
    down = true;
    ana.client.send({
      command: { factionId: republic, kind: "end-turn", orders: [order], revision: 2, turnNumber: 1 },
      gameId: gid(gameId),
      kind: "game"
    });
    await until(() => refusals(ana).length === 1);
    expect(ana.client.online.hasUnsaved()).toBe(true);
    down = false;
    page.fire("online");
    await until(() => !ana.client.online.hasUnsaved());
    expect((await stored(h, gameId))?.orders[republic]?.revision).toBe(2);
  });
});

describe("M5: two opens racing", () => {
  it("leave one socket and one poll, for the second game", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const sockets = fakeSockets();
    const clock = manualTimers();
    const ana = player(h, "ana", { sockets: sockets.factory, socketUrl: "wss://socket.test", timers: clock.timers });
    const [first, second] = await Promise.all([
      ana.client.online.open(gid(gameId)),
      ana.client.online.open(gid(gameId))
    ]);
    expect(first.ok && second.ok).toBe(true);
    await until(() => sockets.all.length >= 1);
    await tick(20);
    expect(sockets.all.filter((socket) => !socket.closed())).toHaveLength(1);
    // One poll timer is waiting, not two.
    const open = sockets.all.find((socket) => !socket.closed());
    open?.open();
    ana.client.dispose();
    expect(sockets.all.every((socket) => socket.closed())).toBe(true);
    expect(clock.pending()).toBe(0);
  });

  it("drops an open that was closed while its answer was on the way", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const sockets = fakeSockets();
    const ana = player(h, "ana", { sockets: sockets.factory, socketUrl: "wss://socket.test" });
    const opening = ana.client.online.open(gid(gameId));
    ana.client.online.close();
    await opening;
    await tick(20);
    expect(sockets.all).toHaveLength(0);
    expect(ana.views()).toHaveLength(0);
  });
});

describe("S5: End Turn and the save before it", () => {
  it("clears the debounce at once, so no older save follows it", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const fetched = handlerFetch(h);
    const ana = player(h, "ana", { debounceMs: 1, fetch: fetched.fetch });
    await ana.client.online.open(gid(gameId));
    ana.client.send({ command: saveOf([], 1), gameId: gid(gameId), kind: "game" });
    ana.client.send({
      command: { factionId: republic, kind: "end-turn", orders: [], revision: 2, turnNumber: 1 },
      gameId: gid(gameId),
      kind: "game"
    });
    await until(() => fetched.calls.count("StopSeat") === 1);
    await tick(20);
    const sent = fetched.calls.list
      .filter((call) => call.action === "CreateOrders")
      .map((call) => (call.body as { revision: number }).revision);
    expect(sent).toEqual([2]);
  });
});

describe("the page comes back", () => {
  it("makes one version check when it becomes visible, and none for the same version twice", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const fetched = handlerFetch(h);
    const page = fakePage();
    const ana = player(h, "ana", { fetch: fetched.fetch, page });
    await ana.client.online.open(gid(gameId));
    const known = fetched.calls.count("GetGame");
    page.fire("visible");
    await until(() => fetched.calls.count("GetGame") === known + 1);
    expect(fetched.calls.count("GetTurn")).toBe(1);
    ana.client.dispose();
    page.fire("visible");
    await tick();
    expect(fetched.calls.count("GetGame")).toBe(known + 1);
  });
});

describe("what the server may say that this version does not know", () => {
  it("reads an unknown status, holder and reason with fallbacks, and leaves an unreadable game out of the list", async () => {
    const h = harness();
    const { gameId } = await started(h);
    await h.call("ana", "CreateGame", { scenarioId: "x", timerMinutes: 0 });
    const real = handlerFetch(h).fetch;
    const rewrite = (async (input, init) => {
      const reply = await real(input, init);
      const target = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (!target.endsWith("/ListGames")) return reply;
      const body = (await reply.json()) as { games: Record<string, unknown>[] };
      const odd = {
        ...body.games[0],
        reason: "from-the-future",
        seats: (body.games[0]?.["seats"] as { holder: string }[]).map((seat) => ({ ...seat, holder: "ROBOT" })),
        status: "ARCHIVED"
      };
      return new Response(JSON.stringify({ games: [odd, { nonsense: true }] }), { status: 200 });
    }) as typeof fetch;
    const ana = player(h, "ana", { fetch: rewrite });
    const listed = await ana.client.online.list();
    expect(listed.ok && listed.value).toHaveLength(1);
    const game = listed.ok ? listed.value[0] : undefined;
    expect(game).toMatchObject({ gameId, status: "STOPPED" });
    expect(game?.reason).toBeUndefined();
    expect(game?.seats.every((seat) => seat.holder === "COMPUTER")).toBe(true);
  });
});

describe("S2: calls that may be repeated", () => {
  it("does not repeat CreateGame after a network error", async () => {
    const h = harness();
    const fetched = handlerFetch(h);
    const ana = player(h, "ana", {
      fetch: losing(fetched.fetch, "CreateGame", 5),
      retry: { attempts: 4, baseMs: 1, maxMs: 1 }
    });
    const made = await ana.client.online.create({ scenarioId: scenario.id, timerMinutes: 0 });
    expect(made).toEqual({ ok: false, refusal: { code: "network" } });
    expect(fetched.calls.count("CreateGame")).toBe(1);
  });

  it("takes `unknown-game` after a repeated DeleteGame as done", async () => {
    const h = harness();
    const { gameId } = await lobby(h);
    const ana = player(h, "ana", { fetch: losing(handlerFetch(h).fetch, "DeleteGame") });
    expect(await ana.client.online.deleteGame(gid(gameId))).toEqual({ ok: true, value: gameId });
    // Asked once and answered `unknown-game`: that is not a repeat, and it is told.
    expect(await ana.client.online.deleteGame(gid(gameId))).toEqual({ ok: false, refusal: { code: "unknown-game" } });
  });

  it("takes `request-pending` and `no-request` after a repeated seat call as done", async () => {
    const h = harness();
    const { gameId, inviteCode } = await started(h);
    const id = gid(gameId);
    const cara = player(h, "cara", { fetch: losing(handlerFetch(h).fetch, "RequestSeat") });
    const asked = await cara.client.online.requestSeat(id, "south" as never, inviteCode);
    expect(asked.ok).toBe(true);
    const ana = player(h, "ana", { fetch: losing(handlerFetch(h).fetch, "ApproveSeat") });
    const approved = await ana.client.online.answerSeatRequest(id, "south" as never, true);
    expect(approved.ok).toBe(true);
    expect(approved.ok && approved.value.seats.find((seat) => seat.factionId === "south")?.holder).toBe("PERSON");
  });
});

describe("S1: a 401 gets one refresh first", () => {
  it("retries once with the renewed token, and signs out only if that is also turned down", async () => {
    const h = harness();
    const auth = createDevAuth(memoryStorage());
    await auth.signIn("ana");
    let renewed = 0;
    let valid = false;
    const real = handlerFetch(h).fetch;
    const fetching = ((input, init) =>
      valid ? real(input, init) : Promise.resolve(new Response("{}", { status: 401 }))) as typeof fetch;
    const client = createRemoteClient({
      apiUrl: "https://api.test",
      auth: {
        ...auth,
        renew: () => {
          renewed += 1;
          valid = true;
          return Promise.resolve(true);
        }
      },
      fetch: fetching,
      makeSocket: fakeSockets().factory
    });
    expect((await client.online.list()).ok).toBe(true);
    expect(renewed).toBe(1);
    expect(auth.state().kind).toBe("signed-in");
    valid = false;
    const stubborn = createRemoteClient({
      apiUrl: "https://api.test",
      auth: {
        ...auth,
        renew: () => {
          renewed += 1;
          return Promise.resolve(true);
        }
      },
      fetch: fetching,
      makeSocket: fakeSockets().factory
    });
    expect(await stubborn.online.list()).toEqual({ ok: false, refusal: { code: "signed-out" } });
    expect(renewed).toBe(2);
    expect(auth.state().kind).toBe("signed-out");
    await auth.signIn("ana");
    const failing = createRemoteClient({
      apiUrl: "https://api.test",
      auth: { ...auth, renew: () => Promise.reject(new Error("no")) },
      fetch: fetching,
      makeSocket: fakeSockets().factory
    });
    expect(await failing.online.list()).toEqual({ ok: false, refusal: { code: "signed-out" } });
  });
});

describe("version order", () => {
  it("never lets an older game replace a newer one", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const real = handlerFetch(h).fetch;
    let older = false;
    const fetching = (async (input, init) => {
      const reply = await real(input, init);
      const target = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (!older || !/\/(GetGame|StartGame)$/u.test(target)) return reply;
      const body = (await reply.json()) as { game?: { version: number } };
      return new Response(
        JSON.stringify(body.game === undefined ? body : { game: { ...body.game, version: body.game.version - 1 } }),
        { status: 200 }
      );
    }) as typeof fetch;
    const ana = player(h, "ana", { fetch: fetching });
    await ana.client.online.open(gid(gameId));
    const shown = ana.games.length;
    older = true;
    // The answer to a start is taken in at once, but this one is older than what is held, so it is dropped.
    await ana.client.online.start(gid(gameId));
    await tick(20);
    expect(ana.games.length).toBe(shown);
  });

  it("keeps the look de-duplication when a refusal asks for a fresh one", async () => {
    const h = harness();
    const { gameId } = await lobby(h);
    await h.call("ana", "StartGame", { gameId });
    const fetched = handlerFetch(h);
    const ana = player(h, "ana", { fetch: fetched.fetch });
    await ana.client.online.open(gid(gameId));
    await h.call("ana", "StopGame", { gameId });
    const known = fetched.calls.count("GetGame");
    ana.client.send({
      command: { factionId: republic, kind: "open", turnNumber: 1 },
      gameId: gid(gameId),
      kind: "game"
    });
    ana.client.send({ gameId: gid(gameId), kind: "expire", turnNumber: 1 });
    await until(() => refusals(ana).length > 0);
    await tick(20);
    expect(fetched.calls.count("GetGame") - known).toBeLessThanOrEqual(2);
    expect(refusals(ana)[0]?.refusal).toMatchObject({ code: "game-stopped", reason: "host" });
  });
});
