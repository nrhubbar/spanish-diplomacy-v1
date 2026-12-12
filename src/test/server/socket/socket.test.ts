import { describe, expect, it, vi } from "vitest";
import type { PlayerId } from "../../../main/game/types";
import { handle } from "../../../server/http/handlers";
import { handleDisconnect, handleMessage, maxMessageChars, maxWatchesPerPlayer } from "../../../server/socket/handlers";
import { maxPostsPerChange, notifyGameChanged, postConcurrency } from "../../../server/socket/notify";
import type { GameChange, SocketDeps } from "../../../server/socket/types";
import { createApp } from "../../../server/app";
import { local } from "../../../server/platform/local";
import { scenario, scenarioVersion } from "../fixtures";
import { bodyOf, harness, lobby, north, people, republic, started } from "../http/harness";
import { socketHarness } from "./support";

const watch = (gameId: string): string => JSON.stringify({ gameId, type: "watch" });
const peer = (
  who: keyof typeof people,
  connectionId = `conn-${who}`
): { connectionId: string; playerId: PlayerId } => ({ connectionId, playerId: people[who] });
const parsed = (frames: readonly string[] | undefined): unknown[] =>
  (frames ?? []).map((frame) => JSON.parse(frame) as unknown);

/** The API handlers and the socket on one store: every successful action pushes through the fake post. */
function world(): ReturnType<typeof harness> & {
  socket: ReturnType<typeof socketHarness>;
  call: (who: keyof typeof people, action: string, body?: unknown) => ReturnType<typeof handle>;
} {
  const h = harness();
  const socket = socketHarness(h.store);
  const deps = {
    ...h.deps,
    changed: (change: GameChange) => notifyGameChanged(socket.deps, change).then(() => undefined)
  };
  return { ...h, call: (who, action, body = {}) => handle(action, deps, { playerId: people[who] }, body), socket };
}

describe("watching", () => {
  it("subscribes a seat holder and the host, and tells them where the game stands", async () => {
    const w = world();
    const { gameId } = await started(w);
    await handleMessage(w.socket.deps, peer("bea"), watch(gameId));
    await handleMessage(w.socket.deps, peer("ana"), watch(gameId));
    expect(parsed(w.socket.frames.get("conn-bea"))).toEqual([
      { gameId, turnNumber: 1, type: "watching", version: expect.any(Number) }
    ]);
    expect((await w.store.listConnections(gameId as never)).map((c) => c.playerId).sort()).toEqual([
      people.ana,
      people.bea
    ]);
  });

  it("lets the host watch a lobby they hold no seat in", async () => {
    const w = world();
    const { gameId } = await lobby(w);
    const game = (await w.store.loadGame(gameId as never, { now: w.socket.deps.now(), turns: "none" }))!;
    await handleMessage(w.socket.deps, { connectionId: "host", playerId: game.meta.hostId }, watch(gameId));
    expect(await w.store.listConnections(gameId as never)).toHaveLength(1);
  });

  it("refuses a non-member, an unknown game and every malformed message with the same bare answer", async () => {
    const w = world();
    const { gameId } = await started(w);
    const bad = [
      watch(gameId),
      watch("no-such-game"),
      "not json",
      "null",
      "[]",
      JSON.stringify({ type: "watch" }),
      JSON.stringify({ gameId: 5, type: "watch" }),
      JSON.stringify({ gameId: "a/b", type: "watch" }),
      JSON.stringify({ gameId, type: "other" }),
      "x".repeat(maxMessageChars + 1)
    ];
    for (const [index, raw] of bad.entries())
      await handleMessage(w.socket.deps, peer("stranger", `s${String(index)}`), raw);
    await handleMessage(w.socket.deps, peer("stranger", "none"), undefined);
    for (const [id, frames] of w.socket.frames) expect(frames, id).toEqual([JSON.stringify({ type: "refused" })]);
    expect(w.socket.frames.size).toBe(bad.length + 1);
    expect(await w.store.listConnections(gameId as never)).toEqual([]);
    expect(w.socket.logs.filter((line) => line.action === "Message").every((line) => line.outcome === "refused")).toBe(
      true
    );
  });

  it("watches one game per connection: watching another replaces the first", async () => {
    const w = world();
    const first = await started(w);
    const second = await started(w);
    await handleMessage(w.socket.deps, peer("ana"), watch(first.gameId));
    await handleMessage(w.socket.deps, peer("ana"), watch(second.gameId));
    expect(await w.store.listConnections(first.gameId as never)).toEqual([]);
    expect(await w.store.listConnections(second.gameId as never)).toHaveLength(1);
    // A refused watch keeps the existing one.
    await handleMessage(w.socket.deps, peer("ana"), watch("nowhere"));
    expect(await w.store.listConnections(second.gameId as never)).toHaveLength(1);
  });

  it("answers refused, not an error, when the store fails", async () => {
    const w = socketHarness();
    const store = { ...w.store, loadGame: () => Promise.reject(new Error("down")) } as unknown as SocketDeps["store"];
    await handleMessage({ ...w.deps, store }, peer("ana"), watch("g"));
    expect(parsed(w.frames.get("conn-ana"))).toEqual([{ type: "refused" }]);
    expect(w.logs.at(-1)?.outcome).toBe("error");
  });

  it("does not fail when the client is already gone or the answer cannot be sent", async () => {
    const w = world();
    w.socket.gone.add("conn-stranger");
    await handleMessage(w.socket.deps, peer("stranger"), "junk");
    w.socket.failing.add("conn-ana");
    await handleMessage(w.socket.deps, peer("ana"), "junk");
    expect(w.socket.frames.size).toBe(0);
  });
});

describe("keep-alive", () => {
  it("answers a ping with a pong, for anyone, and reveals nothing", async () => {
    const w = socketHarness();
    await handleMessage(w.deps, peer("stranger"), JSON.stringify({ type: "ping" }));
    expect(parsed(w.frames.get("conn-stranger"))).toEqual([{ type: "pong" }]);
  });
});

describe("watch limits", () => {
  it("refuses a player's sixth connection on a game, and lets one of the five replace itself", async () => {
    const w = world();
    const { gameId } = await started(w);
    for (let i = 0; i < maxWatchesPerPlayer; i += 1)
      await handleMessage(w.socket.deps, peer("ana", `tab-${String(i)}`), watch(gameId));
    expect(await w.store.listConnections(gameId as never)).toHaveLength(maxWatchesPerPlayer);
    await handleMessage(w.socket.deps, peer("ana", "tab-6"), watch(gameId));
    expect(parsed(w.socket.frames.get("tab-6"))).toEqual([{ type: "refused" }]);
    await handleMessage(w.socket.deps, peer("ana", "tab-0"), watch(gameId));
    expect(parsed(w.socket.frames.get("tab-0")).at(-1)).toMatchObject({ type: "watching" });
    // Another player is not counted against them.
    await handleMessage(w.socket.deps, peer("bea", "bea-1"), watch(gameId));
    expect(parsed(w.socket.frames.get("bea-1"))).toMatchObject([{ type: "watching" }]);
  });
});

describe("a slow gateway", () => {
  const never = (): Promise<never> => new Promise<never>(() => undefined);

  it("cannot hold the fan-out past its deadline, and the connections it reached still count", async () => {
    const w = socketHarness();
    for (const id of ["fast", "slow"])
      await w.store.addConnection({ connectedAt: 1, connectionId: id, gameId: "g" as never, playerId: "p" as never });
    const deps = { ...w.deps, post: (id: string, data: string) => (id === "slow" ? never() : w.deps.post(id, data)) };
    // The slow connection never answers: only the 50 ms deadline can end this await.
    const result = await notifyGameChanged(
      deps,
      { gameId: "g" as never, kind: "status", turnNumber: 1, version: 1 },
      50
    );
    expect(result).toEqual({ failed: 0, gone: 0, sent: 1 });
    expect(w.logs.at(-1)).toMatchObject({ outcome: "timeout", sent: 1 });
  });

  it("cannot hold the store either", async () => {
    const w = socketHarness();
    const store = { ...w.store, listConnections: never } as unknown as SocketDeps["store"];
    const result = await notifyGameChanged(
      { ...w.deps, store },
      { gameId: "g" as never, kind: "status", turnNumber: 1, version: 1 },
      30
    );
    expect(result).toEqual({ failed: 0, gone: 0, sent: 0 });
    expect(w.logs.at(-1)?.outcome).toBe("timeout");
  });

  it("uses a one-second bound by default", async () => {
    const w = socketHarness();
    await w.store.addConnection({ connectedAt: 1, connectionId: "slow", gameId: "g" as never, playerId: "p" as never });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      let done = false;
      const notifying = notifyGameChanged(
        { ...w.deps, post: never },
        { gameId: "g" as never, kind: "status", turnNumber: 1, version: 1 }
      ).then(() => {
        done = true;
      });
      await vi.advanceTimersByTimeAsync(999);
      expect(done).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await notifying;
      expect(done).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not delay an api action or the turn service's afterCommit past the bound", async () => {
    const h = harness();
    const socket = socketHarness(h.store);
    const stuck: SocketDeps = { ...socket.deps, post: never };
    const changed = (change: GameChange): Promise<void> => notifyGameChanged(stuck, change, 100).then(() => undefined);
    const deps = { ...h.deps, changed };
    const made = bodyOf(
      await handle("CreateGame", deps, { playerId: people.ana }, { scenarioId: scenario.id, timerMinutes: 0 })
    )["game"];
    await h.store.addConnection({ connectedAt: 1, connectionId: "hung", gameId: made.gameId, playerId: people.ana });
    const reply = await handle(
      "AssociateSeat",
      deps,
      { playerId: people.bea },
      { factionId: north, gameId: made.gameId, inviteCode: made.inviteCode }
    );
    expect(reply.status).toBe(200);
    // The hung connection never answers: both awaits end only because the 100 ms bound holds.
    await changed({ gameId: made.gameId, kind: "turn-resolved", turnNumber: 2, version: 3 });
  });

  it("posts to at most the cap of connections, a few at a time", async () => {
    const w = socketHarness();
    for (let i = 0; i < maxPostsPerChange + 20; i += 1)
      await w.store.addConnection({
        connectedAt: 1,
        connectionId: `c${String(i)}`,
        gameId: "g" as never,
        playerId: "p" as never
      });
    let active = 0;
    let peak = 0;
    const post = async (): Promise<"ok"> => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 1));
      active -= 1;
      return "ok";
    };
    const result = await notifyGameChanged(
      { ...w.deps, post },
      { gameId: "g" as never, kind: "status", turnNumber: 1, version: 1 }
    );
    expect(result.sent).toBe(maxPostsPerChange);
    expect(peak).toBeLessThanOrEqual(postConcurrency);
    expect(peak).toBeGreaterThan(1);
  });
});

describe("fan-out", () => {
  it("reaches this game's watchers only, and says nothing of state", async () => {
    const w = world();
    const one = await started(w);
    const two = await started(w);
    await handleMessage(w.socket.deps, peer("ana", "ana-1"), watch(one.gameId));
    await handleMessage(w.socket.deps, peer("bea", "bea-1"), watch(one.gameId));
    await handleMessage(w.socket.deps, peer("ana", "ana-2"), watch(two.gameId));
    await handleMessage(w.socket.deps, peer("stranger", "stranger"), watch(one.gameId));
    for (const frames of w.socket.frames.values()) frames.length = 0;
    w.socket.frames.clear();

    const reply = await w.call("bea", "StopSeat", { factionId: north, gameId: one.gameId, revision: 0, turnNumber: 1 });
    expect(reply.status).toBe(200);
    const message = {
      gameId: one.gameId,
      kind: "orders-sent",
      turnNumber: 1,
      type: "game-changed",
      version: expect.any(Number)
    };
    expect(parsed(w.socket.frames.get("ana-1"))).toEqual([message]);
    expect(parsed(w.socket.frames.get("bea-1"))).toEqual([message]);
    expect(w.socket.frames.has("ana-2")).toBe(false);
    expect(w.socket.frames.has("stranger")).toBe(false);
  });

  it("carries exactly four fields and survives marker bytes in everything else", async () => {
    const w = socketHarness();
    await w.store.addConnection({ connectedAt: 1, connectionId: "c1", gameId: "g1" as never, playerId: "p" as never });
    const marker = "MARKER-ORDERS-ENTROPY-7f3a";
    const change = {
      gameId: "g1",
      kind: "seats",
      orders: [marker],
      entropy: marker,
      state: { marker },
      turnNumber: 4,
      version: 9
    } as unknown as GameChange;
    await notifyGameChanged(w.deps, change);
    const [frame] = w.frames.get("c1") ?? [];
    expect(frame).not.toContain("MARKER");
    expect(JSON.parse(frame ?? "")).toEqual({
      gameId: "g1",
      kind: "seats",
      turnNumber: 4,
      type: "game-changed",
      version: 9
    });
  });

  it("pushes after a real mutation without any game state or entropy in the frame", async () => {
    const w = world();
    const { gameId } = await started(w);
    await handleMessage(w.socket.deps, peer("ana"), watch(gameId));
    w.socket.frames.clear();
    await w.call("ana", "StopSeat", { factionId: republic, gameId, revision: 0, turnNumber: 1 });
    const frames = w.socket.frames.get("conn-ana") ?? [];
    expect(frames.length).toBeGreaterThan(0);
    for (const frame of frames) {
      expect(Object.keys(JSON.parse(frame) as object).sort()).toEqual([
        "gameId",
        "kind",
        "turnNumber",
        "type",
        "version"
      ]);
      for (const bytes of w.bytes) expect(frame).not.toContain(Buffer.from(bytes).toString("base64"));
    }
  });

  it("forgets a gone connection (410), counts a failing one, and still reaches the rest", async () => {
    const w = socketHarness();
    for (const id of ["ok", "gone", "bad"])
      await w.store.addConnection({ connectedAt: 1, connectionId: id, gameId: "g" as never, playerId: "p" as never });
    w.gone.add("gone");
    w.failing.add("bad");
    const result = await notifyGameChanged(w.deps, { gameId: "g" as never, kind: "status", turnNumber: 1, version: 2 });
    expect(result).toEqual({ failed: 1, gone: 1, sent: 1 });
    expect((await w.store.listConnections("g" as never)).map((c) => c.connectionId).sort()).toEqual(["bad", "ok"]);
    expect(w.logs.at(-1)).toMatchObject({ action: "Notify", failed: 1, gone: 1, outcome: "ok", sent: 1 });
  });

  it("never throws when the store fails", async () => {
    const w = socketHarness();
    const store = {
      ...w.store,
      listConnections: () => Promise.reject(new Error("down"))
    } as unknown as SocketDeps["store"];
    await expect(
      notifyGameChanged({ ...w.deps, store }, { gameId: "g" as never, kind: "status", turnNumber: 1, version: 1 })
    ).resolves.toEqual({ failed: 0, gone: 0, sent: 0 });
    expect(w.logs.at(-1)?.outcome).toBe("error");
  });

  it("logs no player id, token or connection id", async () => {
    const w = world();
    const { gameId } = await started(w);
    await handleMessage(w.socket.deps, peer("ana"), watch(gameId));
    await w.call("ana", "StopSeat", { factionId: republic, gameId, revision: 0, turnNumber: 1 });
    const text = JSON.stringify(w.socket.logs);
    for (const secret of Object.values(people)) expect(text).not.toContain(secret);
    expect(text).not.toContain("conn-ana");
  });
});

describe("api handlers", () => {
  const kinds = async (run: (w: ReturnType<typeof world>) => Promise<void>): Promise<string[]> => {
    const w = world();
    await run(w);
    return [...w.socket.frames.values()]
      .flat()
      .map((frame) => JSON.parse(frame) as { kind?: string; type: string })
      .filter((message) => message.type === "game-changed")
      .map((message) => message.kind ?? "");
  };
  const watchAll = async (w: ReturnType<typeof world>, gameId: string): Promise<void> => {
    await handleMessage(w.socket.deps, peer("ana"), watch(gameId));
  };

  it("push seats, status and orders-sent for the mutating actions", async () => {
    expect(
      await kinds(async (w) => {
        const { gameId, inviteCode } = await lobby(w);
        await watchAll(w, gameId);
        await w.call("bea", "AssociateSeat", { factionId: north, gameId, inviteCode });
        await w.call("bea", "DisassociateSeat", { factionId: north, gameId });
        await w.call("bea", "AssociateSeat", { factionId: north, gameId, inviteCode });
        await w.call("bea", "ReadySeat", { gameId, ready: true });
        await w.call("ana", "StartGame", { gameId });
        await w.call("bea", "StopSeat", { factionId: north, gameId, revision: 0, turnNumber: 1 });
      })
    ).toEqual(["seats", "seats", "seats", "seats", "status", "orders-sent"]);
  });

  it("push seat requests and their answer, and a pause", async () => {
    expect(
      await kinds(async (w) => {
        const { gameId } = await started(w);
        await watchAll(w, gameId);
        const south = scenario.factions.find((f) => f.id !== republic && f.id !== north)!.id;
        await w.call("cara", "RequestSeat", {
          factionId: south,
          gameId,
          inviteCode: bodyOf(await w.call("ana", "GetGame", { gameId }))["game"].inviteCode
        });
        await w.call("ana", "ApproveSeat", { approve: false, factionId: south, gameId });
      })
    ).toEqual(["seats", "seats"]);
  });

  it("push nothing for a refused action, a repeat, a draft or a read", async () => {
    expect(
      await kinds(async (w) => {
        const { gameId } = await started(w);
        await watchAll(w, gameId);
        await w.call("stranger", "StopSeat", { factionId: republic, gameId, revision: 0, turnNumber: 1 });
        await w.call("bea", "StartGame", { gameId });
        await w.call("ana", "GetGame", { gameId });
        await w.call("ana", "CreateOrders", { factionId: republic, gameId, orders: [], revision: 0, turnNumber: 1 });
      })
    ).toEqual([]);
  });

  it("drop a player's watch when they give up their seat, but not the host's or another seat holder's", async () => {
    const w = world();
    const { gameId, inviteCode } = await lobby(w);
    await w.call("bea", "AssociateSeat", { factionId: north, gameId, inviteCode });
    await handleMessage(w.socket.deps, peer("ana"), watch(gameId));
    await handleMessage(w.socket.deps, peer("bea"), watch(gameId));
    // The host gives up a seat they hold nowhere else: still the host, still watching.
    await w.call("ana", "DisassociateSeat", { factionId: republic, gameId });
    expect((await w.store.listConnections(gameId as never)).map((c) => c.connectionId)).toEqual(
      ["conn-ana", "conn-bea"].filter((id) => id !== "x")
    );
    await w.call("bea", "DisassociateSeat", { factionId: north, gameId });
    expect((await w.store.listConnections(gameId as never)).map((c) => c.connectionId)).toEqual(["conn-ana"]);
  });

  it("keep a watch when the player still holds another seat, and survive a store failure while dropping", async () => {
    const w = world();
    const { gameId, inviteCode } = await lobby(w);
    await w.call("bea", "AssociateSeat", { factionId: north, gameId, inviteCode });
    await w.call("bea", "AssociateSeat", {
      factionId: scenario.factions.find((f) => f.id !== republic && f.id !== north)!.id,
      gameId,
      inviteCode
    });
    await handleMessage(w.socket.deps, peer("bea"), watch(gameId));
    await w.call("bea", "DisassociateSeat", { factionId: north, gameId });
    expect(await w.store.listConnections(gameId as never)).toHaveLength(1);
    const broken = {
      ...w.deps,
      store: { ...w.store, listConnections: () => Promise.reject(new Error("down")) } as never
    };
    const reply = await handle(
      "DisassociateSeat",
      broken,
      { playerId: people.bea },
      { factionId: scenario.factions.find((f) => f.id !== republic && f.id !== north)!.id, gameId }
    );
    expect(reply.status).toBe(200);
  });

  it("push nothing when ApproveSeat is refused", async () => {
    expect(
      await kinds(async (w) => {
        const { gameId } = await started(w);
        await watchAll(w, gameId);
        const south = scenario.factions.find((f) => f.id !== republic && f.id !== north)!.id;
        await w.call("cara", "RequestSeat", {
          factionId: south,
          gameId,
          inviteCode: bodyOf(await w.call("ana", "GetGame", { gameId }))["game"].inviteCode
        });
        w.socket.frames.clear();
        // Approving a request that does not exist (or one the turn rules refuse) saves nothing.
        await w.call("ana", "ApproveSeat", { factionId: north, gameId });
        expect((await w.call("ana", "ApproveSeat", { factionId: south, gameId, approve: false })).status).toBe(200);
        w.socket.frames.clear();
        expect((await w.call("ana", "ApproveSeat", { factionId: south, gameId })).status).toBeGreaterThanOrEqual(400);
      })
    ).toEqual([]);
  });

  it("do not fail when the push does", async () => {
    const h = harness();
    const deps = { ...h.deps, changed: () => Promise.reject(new Error("socket down")) };
    const made = bodyOf(
      await handle("CreateGame", deps, { playerId: people.ana }, { scenarioId: scenario.id, timerMinutes: 0 })
    )["game"];
    const reply = await handle(
      "AssociateSeat",
      deps,
      { playerId: people.bea },
      { factionId: north, gameId: made.gameId, inviteCode: made.inviteCode }
    );
    expect(reply.status).toBe(200);
    expect(bodyOf(reply)["game"].version).toBe(2);
  });
});

describe("the turn service", () => {
  const turnApp = (w: ReturnType<typeof world>, posts: string[], socketPush: boolean): ReturnType<typeof createApp> => {
    const base = local({ clock: w.deps.now, log: () => undefined, store: w.store });
    return createApp({
      ...base,
      scenarios: () => ({ scenario, version: scenarioVersion }),
      settings: { socketPush, stage: "test" },
      sockets: {
        post: (id, data) => {
          posts.push(data);
          return w.socket.deps.post(id, data);
        }
      }
    });
  };

  it("tells the watchers when a turn resolves, through the app's afterCommit", async () => {
    const w = world();
    const { gameId } = await started(w);
    await handleMessage(w.socket.deps, peer("ana"), watch(gameId));
    w.socket.frames.clear();
    const posts: string[] = [];
    const app = turnApp(w, posts, true);
    await w.call("ana", "StopSeat", { factionId: republic, gameId, revision: 0, turnNumber: 1 });
    // Bea's End Turn is saved without resolving; the turn service (with its push wired) resolves.
    await handle(
      "StopSeat",
      { ...w.deps, startJob: () => Promise.resolve() },
      { playerId: people.bea },
      { factionId: north, gameId, revision: 0, turnNumber: 1 }
    );
    const result = await app.work({ gameId, kind: "resolve", turnNumber: 1 });
    expect(result.outcome).toBe("resolved");
    const all = [...parsed(w.socket.frames.get("conn-ana")), ...posts.map((p) => JSON.parse(p) as unknown)];
    expect(all).toContainEqual(
      expect.objectContaining({ gameId, kind: "turn-resolved", turnNumber: 2, type: "game-changed" })
    );
  });

  it("has no push when no socket is configured", async () => {
    const w = world();
    const { gameId } = await started(w);
    await handleMessage(w.socket.deps, peer("ana"), watch(gameId));
    const posts: string[] = [];
    const app = turnApp(w, posts, false);
    await w.call("ana", "StopSeat", { factionId: republic, gameId, revision: 0, turnNumber: 1 });
    await handle(
      "StopSeat",
      { ...w.deps, startJob: () => Promise.resolve() },
      { playerId: people.bea },
      { factionId: north, gameId, revision: 0, turnNumber: 1 }
    );
    w.socket.frames.clear();
    expect((await app.work({ gameId, kind: "resolve", turnNumber: 1 })).outcome).toBe("resolved");
    expect(posts).toEqual([]);
    expect(w.socket.frames.size).toBe(0);
  });
});

describe("disconnect", () => {
  it("forgets the connection, twice is fine, and a store failure is only logged", async () => {
    const w = world();
    const { gameId } = await started(w);
    await handleMessage(w.socket.deps, peer("ana"), watch(gameId));
    await handleDisconnect(w.socket.deps, "conn-ana");
    await handleDisconnect(w.socket.deps, "conn-ana");
    expect(await w.store.listConnections(gameId as never)).toEqual([]);
    const store = {
      ...w.store,
      removeConnection: () => Promise.reject(new Error("down"))
    } as unknown as SocketDeps["store"];
    await handleDisconnect({ ...w.socket.deps, store }, "x");
    expect(w.socket.logs.at(-1)).toMatchObject({ action: "Disconnect", outcome: "error" });
  });

  it("a gone client found while answering a watch is cleaned up", async () => {
    const w = world();
    const { gameId } = await started(w);
    w.socket.gone.add("conn-ana");
    await handleMessage(w.socket.deps, peer("ana"), watch(gameId));
    expect(await w.store.listConnections(gameId as never)).toEqual([]);
  });
});
