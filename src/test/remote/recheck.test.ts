import { describe, expect, it } from "vitest";
import { harness, lobby, republic, started } from "../server/http/harness";
import { fakePage, gid, handlerFetch, player, someOrder, tick, until, fakeTimeEachTest } from "./support";

fakeTimeEachTest();

const refusals = (p: ReturnType<typeof player>) =>
  p.events.flatMap((event) => (event.kind === "refused" ? [event] : []));
const target = (input: string | URL | Request): string =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
const save = (orders: unknown[], revision: number, turnNumber = 1) => ({
  factionId: republic,
  kind: "save-orders" as const,
  orders: orders as never,
  revision,
  turnNumber
});
const record = async (h: ReturnType<typeof harness>, gameId: string) =>
  (await h.store.loadGame(gameId as never, { now: h.clock.now, turns: "none" }))?.record;

/** Holds the first `CreateOrders` until `release()`, and records every one with its init. */
function gated(real: typeof fetch) {
  const seen: { revision: number; keepalive: boolean | undefined }[] = [];
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let first = true;
  const fetching = (async (input, init) => {
    if (!target(input).endsWith("/CreateOrders")) return real(input, init);
    seen.push({
      keepalive: init?.keepalive,
      revision: (JSON.parse(typeof init?.body === "string" ? init.body : "{}") as { revision: number }).revision
    });
    if (first) {
      first = false;
      await gate;
    }
    return real(input, init);
  }) as typeof fetch;
  return {
    fetching,
    release: () => {
      release();
    },
    seen
  };
}

describe("two devices of one player", () => {
  it("a save at the same revision with other orders is a conflict: the server's copy is shown and the player is told", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const a = player(h, "ana", { debounceMs: 2 });
    await a.client.online.open(gid(gameId));
    const order = someOrder(a.views().at(-1), republic);
    await h.call("ana", "CreateOrders", { factionId: republic, gameId, orders: [order], revision: 1, turnNumber: 1 });
    a.client.send({ command: save([], 1), gameId: gid(gameId), kind: "game" });
    await until(() => refusals(a).length === 1);
    expect(refusals(a)[0]?.refusal).toMatchObject({ code: "orders-changed" });
    expect(a.views().at(-1)?.saved?.orders).toHaveLength(1);
    expect(a.client.online.hasUnsaved()).toBe(false);
    expect((await record(h, gameId))?.orders[republic]?.orders).toHaveLength(1);
  });

  it("End Turn does not stop the seat on the other device's orders without the player seeing them", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const fetched = handlerFetch(h);
    const a = player(h, "ana", { fetch: fetched.fetch });
    await a.client.online.open(gid(gameId));
    const order = someOrder(a.views().at(-1), republic);
    await h.call("ana", "CreateOrders", { factionId: republic, gameId, orders: [order], revision: 1, turnNumber: 1 });
    a.client.send({
      command: { factionId: republic, kind: "end-turn", orders: [], revision: 1, turnNumber: 1 },
      gameId: gid(gameId),
      kind: "game"
    });
    await until(() => refusals(a).length === 1);
    expect(refusals(a)[0]?.refusal).toMatchObject({ code: "orders-changed" });
    expect(fetched.calls.count("StopSeat")).toBe(0);
    expect((await record(h, gameId))?.orders[republic]?.ended).toBe(false);
    expect(a.views().at(-1)?.saved?.orders).toHaveLength(1);
  });

  it("a newer local draft goes on top of an older save the server already passed", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const gate = gated(handlerFetch(h).fetch);
    const a = player(h, "ana", { debounceMs: 2, fetch: gate.fetching });
    await a.client.online.open(gid(gameId));
    const real = someOrder(a.views().at(-1), republic);
    // The server holds revision 3; this client's revision 1 is on its way when it edits again.
    await h.call("ana", "CreateOrders", { factionId: republic, gameId, orders: [real], revision: 3, turnNumber: 1 });
    a.client.send({ command: save([], 1), gameId: gid(gameId), kind: "game" });
    await until(() => gate.seen.length === 1);
    a.client.send({ command: save([], 5), gameId: gid(gameId), kind: "game" });
    await tick(10);
    gate.release();
    await until(async () => (await record(h, gameId))?.orders[republic]?.revision === 5);
    expect(gate.seen.map((entry) => entry.revision)).toEqual([1, 5]);
    expect(refusals(a)).toEqual([]);
    expect(a.client.online.hasUnsaved()).toBe(false);
  });
});

describe("what is waiting when the page goes", () => {
  it("sends the newest draft with keepalive even while an older save is on its way", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const gate = gated(handlerFetch(h).fetch);
    const page = fakePage();
    const a = player(h, "ana", { debounceMs: 40, fetch: gate.fetching, page });
    await a.client.online.open(gid(gameId));
    const order = someOrder(a.views().at(-1), republic);
    a.client.send({ command: save([order], 1), gameId: gid(gameId), kind: "game" });
    await until(() => gate.seen.length === 1);
    a.client.send({ command: save([order], 2), gameId: gid(gameId), kind: "game" });
    page.fire("hidden");
    await until(() => gate.seen.length === 2);
    expect(gate.seen[1]).toEqual({ keepalive: true, revision: 2 });
    await until(async () => (await record(h, gameId))?.orders[republic]?.revision === 2);
    gate.release();
    await tick(30);
    expect(refusals(a)).toEqual([]);
    a.client.dispose();
  });

  it("keeps trying, quietly, when the last send as the game is dropped fails", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const real = handlerFetch(h).fetch;
    let failures = 3;
    const a = player(h, "ana", {
      debounceMs: 2,
      fetch: (input, init) =>
        target(input).endsWith("/CreateOrders") && failures-- > 0
          ? Promise.reject(new TypeError("offline"))
          : real(input, init)
    });
    await a.client.online.open(gid(gameId));
    const order = someOrder(a.views().at(-1), republic);
    a.client.send({ command: save([order], 1), gameId: gid(gameId), kind: "game" });
    a.client.dispose();
    await until(async () => (await record(h, gameId))?.orders[republic]?.revision === 1);
    expect(refusals(a)).toEqual([]);
  });
});

describe("a draft of a turn that is over", () => {
  it("is dropped when the game moves on, never sent into the next turn, and the player is not told", async () => {
    const h = harness();
    const { gameId } = await lobby(h);
    await h.call("ana", "StartGame", { gameId });
    const real = handlerFetch(h);
    let down = false;
    const a = player(h, "ana", {
      debounceMs: 2,
      fetch: (input, init) => (down ? Promise.reject(new TypeError("offline")) : real.fetch(input, init))
    });
    await a.client.online.open(gid(gameId));
    const order = someOrder(a.views().at(-1), republic);
    down = true;
    a.client.send({ command: save([order], 1), gameId: gid(gameId), kind: "game" });
    await until(() => a.client.online.hasUnsaved());
    down = false;
    await h.call("ana", "StopSeat", { factionId: republic, gameId, revision: 0, turnNumber: 1 });
    const sent = real.calls.count("CreateOrders");
    a.client.send({ gameId: gid(gameId), kind: "expire", turnNumber: 1 });
    await until(() => a.views().at(-1)?.state.turnNumber === 2);
    await tick(30);
    expect(real.calls.count("CreateOrders")).toBe(sent);
    expect(a.client.online.hasUnsaved()).toBe(false);
    expect(refusals(a)).toHaveLength(0);
  });
});

describe("a draft the server keeps refusing for a reason of the moment", () => {
  it("is sent again a few times, then left for the player, with the unsaved state still shown", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const real = handlerFetch(h);
    let broken = true;
    const fetching = ((input, init) =>
      broken && target(input).endsWith("/CreateOrders")
        ? Promise.resolve(new Response(JSON.stringify({ code: "internal" }), { status: 500 }))
        : real.fetch(input, init)) as typeof fetch;
    const a = player(h, "ana", { debounceMs: 1, fetch: fetching });
    await a.client.online.open(gid(gameId));
    const order = someOrder(a.views().at(-1), republic);
    a.client.send({ command: save([order], 1), gameId: gid(gameId), kind: "game" });
    await until(() => real.calls.count("CreateOrders") === 1 || a.client.online.hasUnsaved());
    for (let look = 0; look < 40; look += 1) {
      a.client.send({ gameId: gid(gameId), kind: "expire", turnNumber: 1 });
      await tick(25);
    }
    expect(real.calls.count("GetGame")).toBeGreaterThan(30);
    expect(a.client.online.hasUnsaved()).toBe(true);
    expect(refusals(a)).toHaveLength(0);
    // The player edits again: it is sent, and now it works.
    broken = false;
    a.client.send({ command: save([order], 2), gameId: gid(gameId), kind: "game" });
    await until(() => !a.client.online.hasUnsaved());
    expect((await record(h, gameId))?.orders[republic]?.revision).toBe(2);
  });

  it("counts the sends: one, then five more at most", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const real = handlerFetch(h).fetch;
    let sends = 0;
    const fetching = ((input, init) => {
      if (!target(input).endsWith("/CreateOrders")) return real(input, init);
      sends += 1;
      return Promise.resolve(new Response(JSON.stringify({ code: "internal" }), { status: 500 }));
    }) as typeof fetch;
    const a = player(h, "ana", { debounceMs: 1, fetch: fetching });
    await a.client.online.open(gid(gameId));
    const order = someOrder(a.views().at(-1), republic);
    a.client.send({ command: save([order], 1), gameId: gid(gameId), kind: "game" });
    for (let look = 0; look < 40; look += 1) {
      a.client.send({ gameId: gid(gameId), kind: "expire", turnNumber: 1 });
      await tick(25);
    }
    expect(sends).toBe(6);
    expect(a.client.online.hasUnsaved()).toBe(true);
  });
});
