import { createECDH } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import type { GameId, PlayerId } from "../../../main/game/types";
import { handle } from "../../../server/http/handlers";
import { createSweep, settledResolve } from "../../../server/app/turn";
import { vapidFromSecret, pushNotifier, type PushEnvironment } from "../../../server/app/push";
import { composeAfterCommit } from "../../../server/turn/compose";
import type { TurnDeps } from "../../../server/turn";
import type { ActionLog } from "../../../server/http/types";
import { payloadFor, sendTurnNotifications } from "../../../server/notify/send";
import { createDynamoPushStore } from "../../../server/platform/cloud/dynamoPushStore";
import { createMemoryPushStore, subscriptionLimit } from "../../../server/notify/store";
import { vapidKeys } from "../../../server/notify/webpush";
import { createMemoryStore } from "../../../server/store/memory";
import { ana, bea, newGame, nextCode, north, republic, scenario, scenarioVersion } from "../fixtures";
import { harness, people, started } from "../http/harness";
import { decrypt, fakeBrowser, fakeService, verifyVapid } from "./support";

const ecdh = createECDH("prime256v1");
ecdh.generateKeys();
const keys = vapidKeys(ecdh.getPrivateKey().toString("base64url"));

async function world(options: { humans?: readonly (PlayerId | undefined)[] } = {}) {
  const store = createMemoryStore();
  const game = newGame({ humans: options.humans ?? [ana, bea] });
  await store.createGame({ hostId: ana, inviteCode: nextCode(), record: game.record }, 1_800_000_000_000);
  const push = createMemoryPushStore();
  const lines: Record<string, unknown>[] = [];
  const base = {
    log: (line: Record<string, unknown>) => {
      lines.push(line);
    },
    now: () => 1_800_000_000_000,
    push,
    stage: "test",
    store,
    subject: "mailto:ops@example.com",
    vapid: () => Promise.resolve(keys)
  };
  return { base, game, lines, push, store };
}
const turn = (gameId: GameId, over: Partial<{ ended: boolean; nextTurn: number; resolvedTurn: number }> = {}) => ({
  ended: false,
  gameId,
  nextTurn: 7,
  resolvedTurn: 6,
  ...over
});

describe("sending the turn's notification", () => {
  it("sends each human's device one encrypted message that opens to exactly the game, turn and kind", async () => {
    const w = await world();
    const phone = fakeBrowser("fcm.googleapis.com", "phone");
    const laptop = fakeBrowser("updates.push.services.mozilla.com", "laptop");
    const bobs = fakeBrowser("web.push.apple.com", "bob");
    await w.push.add(ana, { endpoint: phone.endpoint, ...phone.keys }, 0, 5);
    await w.push.add(ana, { endpoint: laptop.endpoint, ...laptop.keys }, 0, 5);
    await w.push.add(bea, { endpoint: bobs.endpoint, ...bobs.keys }, 0, 5);
    const service = fakeService();
    const summary = await sendTurnNotifications({ ...w.base, fetch: service.fetch }, turn(w.game.record.gameId));
    expect(summary).toEqual({ failed: 0, removed: 0, sent: 3 });
    const byUrl = new Map(service.calls.map((call) => [call.url, call]));
    for (const browser of [phone, laptop, bobs]) {
      const call = byUrl.get(browser.endpoint)!;
      expect(JSON.parse(decrypt(browser, call.body))).toEqual({
        gameId: w.game.record.gameId,
        kind: "turn",
        turnNumber: 7
      });
      expect(call.headers["Content-Encoding"]).toBe("aes128gcm");
      expect(call.headers["TTL"]).toBe("86400");
      const claims = verifyVapid(call.headers["Authorization"]!, keys.publicKey);
      expect(claims["aud"]).toBe(new URL(browser.endpoint).origin);
    }
    // Nothing identifying in the log line.
    expect(JSON.stringify(w.lines)).not.toMatch(/fcm|mozilla|apple|ana|bea|phone/u);
    expect(w.lines).toEqual([
      { action: "notify", failed: 0, gameId: w.game.record.gameId, removed: 0, sent: 3, stage: "test", turn: 6 }
    ]);
  });

  it("says `final` with the last turn when the game has ended", async () => {
    expect(payloadFor("g" as GameId, { ended: true, nextTurn: 9, resolvedTurn: 9 })).toEqual({
      gameId: "g",
      kind: "final",
      turnNumber: 9
    });
    const w = await world();
    const phone = fakeBrowser();
    await w.push.add(ana, { endpoint: phone.endpoint, ...phone.keys }, 0, 5);
    const service = fakeService();
    await sendTurnNotifications(
      { ...w.base, fetch: service.fetch },
      turn(w.game.record.gameId, { ended: true, nextTurn: 9, resolvedTurn: 9 })
    );
    expect(JSON.parse(decrypt(phone, service.calls[0]!.body))).toEqual({
      gameId: w.game.record.gameId,
      kind: "final",
      turnNumber: 9
    });
  });

  it("never reaches a computer's seat or a stranger, and an unknown game sends nothing", async () => {
    const w = await world({ humans: [ana] });
    const stranger = fakeBrowser();
    await w.push.add(bea, { endpoint: stranger.endpoint, ...stranger.keys }, 0, 5);
    const service = fakeService();
    expect(await sendTurnNotifications({ ...w.base, fetch: service.fetch }, turn(w.game.record.gameId))).toEqual({
      failed: 0,
      removed: 0,
      sent: 0
    });
    expect(await sendTurnNotifications({ ...w.base, fetch: service.fetch }, turn("nope" as GameId))).toEqual({
      failed: 0,
      removed: 0,
      sent: 0
    });
    expect(service.calls).toEqual([]);
  });

  it("deletes a subscription the push service calls gone (404 and 410) and keeps the rest", async () => {
    const w = await world();
    const gone = fakeBrowser("fcm.googleapis.com", "gone");
    const missing = fakeBrowser("fcm.googleapis.com", "missing");
    const busy = fakeBrowser("fcm.googleapis.com", "busy");
    const fine = fakeBrowser("fcm.googleapis.com", "fine");
    for (const b of [gone, missing, busy, fine]) await w.push.add(ana, { endpoint: b.endpoint, ...b.keys }, 0, 5);
    const service = fakeService((url) =>
      url.endsWith("gone") ? 410 : url.endsWith("missing") ? 404 : url.endsWith("busy") ? 503 : 201
    );
    const summary = await sendTurnNotifications({ ...w.base, fetch: service.fetch }, turn(w.game.record.gameId));
    expect(summary).toEqual({ failed: 1, removed: 2, sent: 1 });
    expect((await w.push.list(ana)).map((s) => s.endpoint).sort()).toEqual([busy.endpoint, fine.endpoint].sort());
  });

  it("drops a stored endpoint that is no longer on the allow-list without calling it", async () => {
    const w = await world();
    const bad = fakeBrowser("evil.example", "x");
    await w.push.add(ana, { endpoint: bad.endpoint, ...bad.keys }, 0, 5);
    const service = fakeService();
    expect(await sendTurnNotifications({ ...w.base, fetch: service.fetch }, turn(w.game.record.gameId))).toEqual({
      failed: 0,
      removed: 1,
      sent: 0
    });
    expect(service.calls).toEqual([]);
    expect(await w.push.list(ana)).toEqual([]);
  });

  it("does not follow redirects and counts a network error as a failure", async () => {
    const w = await world();
    const phone = fakeBrowser();
    await w.push.add(ana, { endpoint: phone.endpoint, ...phone.keys }, 0, 5);
    const seen: string[] = [];
    const summary = await sendTurnNotifications(
      {
        ...w.base,
        fetch: (_url, init) => {
          seen.push(init.redirect);
          return Promise.reject(new Error("boom"));
        }
      },
      turn(w.game.record.gameId)
    );
    expect(seen).toEqual(["manual"]);
    expect(summary).toEqual({ failed: 1, removed: 0, sent: 0 });
  });

  it("a slow push service holds up neither the turn nor the other devices", async () => {
    const w = await world();
    const devices = ["a", "b", "c"].map((id) => fakeBrowser("fcm.googleapis.com", id));
    for (const d of devices) await w.push.add(ana, { endpoint: d.endpoint, ...d.keys }, 0, 5);
    const hang = (_url: string, signal: AbortSignal): Promise<number> =>
      new Promise((_resolve, reject) => {
        signal.addEventListener("abort", () => {
          reject(new Error("aborted"));
        });
      });
    const service = fakeService((url, signal) => (url.endsWith("/a") ? hang(url, signal) : 201));
    // A hung device would hold this await for ever; its own timeout lets the turn go on.
    const summary = await sendTurnNotifications(
      { ...w.base, fetch: service.fetch, sendTimeoutMs: 40, totalTimeoutMs: 1000 },
      turn(w.game.record.gameId)
    );
    expect(summary).toEqual({ failed: 1, removed: 0, sent: 2 });
  });

  it("gives up at the total limit even if every call ignores its own timeout", async () => {
    const w = await world();
    const d = fakeBrowser();
    await w.push.add(ana, { endpoint: d.endpoint, ...d.keys }, 0, 5);
    const forever = fakeService(() => new Promise<number>(() => undefined));
    // The per-call timeout (a minute) is past the test's own limit: only the total limit can end this await.
    const summary = await sendTurnNotifications(
      { ...w.base, fetch: forever.fetch, sendTimeoutMs: 60_000, totalTimeoutMs: 50 },
      turn(w.game.record.gameId)
    );
    expect(summary).toEqual({ failed: 0, removed: 0, sent: 0 });
  });

  it("bounds how many calls are in flight, and a failing key or store never throws", async () => {
    const w = await world();
    for (let i = 0; i < 5; i += 1) {
      const d = fakeBrowser("fcm.googleapis.com", `d${String(i)}`);
      await w.push.add(ana, { endpoint: d.endpoint, ...d.keys }, 0, 5);
      await w.push.add(bea, { endpoint: `${d.endpoint}b`, ...d.keys }, 0, 5);
    }
    const service = fakeService(
      () =>
        new Promise<number>((resolve) => {
          setTimeout(() => {
            resolve(201);
          }, 5);
        })
    );
    expect(
      (await sendTurnNotifications({ ...w.base, concurrency: 3, fetch: service.fetch }, turn(w.game.record.gameId)))
        .sent
    ).toBe(10);
    expect(service.peak).toBe(3);
    const broken = await sendTurnNotifications(
      { ...w.base, fetch: service.fetch, vapid: () => Promise.reject(new Error("no secret")) },
      turn(w.game.record.gameId)
    );
    expect(broken).toEqual({ failed: 1, removed: 0, sent: 0 });
  });
});

describe("the two actions", () => {
  const phone = fakeBrowser();
  const body = { endpoint: phone.endpoint, keys: phone.keys };
  const setup = () => {
    const h = harness();
    const push = createMemoryPushStore();
    const logs: ActionLog[] = [];
    const deps = {
      ...h.deps,
      log: (line: ActionLog) => {
        logs.push(line);
      },
      push
    };
    const call = (who: keyof typeof people, action: string, input: unknown = body) =>
      handle(action, deps, { playerId: people[who] }, input);
    return { call, logs, push };
  };

  it("stores the caller's own subscription and deletes it", async () => {
    const s = setup();
    expect((await s.call("ana", "CreatePushSubscription")).status).toBe(200);
    expect(await s.push.list(people.ana)).toEqual([{ endpoint: phone.endpoint, ...phone.keys }]);
    expect((await s.call("ana", "CreatePushSubscription")).status).toBe(200);
    expect(await s.push.list(people.ana)).toHaveLength(1);
    expect((await s.call("ana", "DeletePushSubscription", { endpoint: phone.endpoint })).status).toBe(200);
    expect(await s.push.list(people.ana)).toEqual([]);
    expect((await s.call("ana", "DeletePushSubscription", { endpoint: phone.endpoint })).status).toBe(200);
  });

  it("takes identity from the token alone: a player id in the body goes nowhere, and one player cannot delete another's", async () => {
    const s = setup();
    await s.call("ana", "CreatePushSubscription", { ...body, playerId: people.bea, sub: people.bea });
    expect(await s.push.list(people.bea)).toEqual([]);
    expect(await s.push.list(people.ana)).toHaveLength(1);
    await s.call("bea", "DeletePushSubscription", { endpoint: phone.endpoint, playerId: people.ana });
    expect(await s.push.list(people.ana)).toHaveLength(1);
  });

  it("refuses an endpoint outside the allow-list, bad keys and a malformed body", async () => {
    const s = setup();
    const refusal = await s.call("ana", "CreatePushSubscription", { ...body, endpoint: "https://evil.example/x" });
    expect([refusal.status, (refusal.body as { code: string }).code]).toEqual([409, "endpoint-not-allowed"]);
    expect(
      (await s.call("ana", "CreatePushSubscription", { ...body, endpoint: "http://fcm.googleapis.com/x" })).body
    ).toMatchObject({ code: "endpoint-not-allowed" });
    expect(
      (
        await s.call("ana", "CreatePushSubscription", {
          endpoint: phone.endpoint,
          keys: { auth: "AAAA", p256dh: "AAAA" }
        })
      ).body
    ).toMatchObject({ code: "malformed" });
    expect((await s.call("ana", "CreatePushSubscription", { endpoint: phone.endpoint })).body).toMatchObject({
      code: "malformed"
    });
    expect((await s.call("ana", "CreatePushSubscription", null)).body).toMatchObject({ code: "malformed" });
    expect((await s.call("ana", "DeletePushSubscription", {})).body).toMatchObject({ code: "malformed" });
    expect((await s.call("ana", "DeletePushSubscription", null)).body).toMatchObject({ code: "malformed" });
    expect(await s.push.list(people.ana)).toEqual([]);
  });

  it(`holds at most ${String(subscriptionLimit)} a player`, async () => {
    const s = setup();
    for (let i = 0; i < subscriptionLimit; i += 1) {
      const d = fakeBrowser("fcm.googleapis.com", `n${String(i)}`);
      expect((await s.call("ana", "CreatePushSubscription", { endpoint: d.endpoint, keys: d.keys })).status).toBe(200);
    }
    const extra = fakeBrowser("fcm.googleapis.com", "extra");
    expect(
      (await s.call("ana", "CreatePushSubscription", { endpoint: extra.endpoint, keys: extra.keys })).body
    ).toMatchObject({ code: "too-many-subscriptions" });
    expect((await s.call("bea", "CreatePushSubscription", { endpoint: extra.endpoint, keys: extra.keys })).status).toBe(
      200
    );
  });

  it("answers unavailable where no store is wired, and logs no endpoint or key", async () => {
    const h = harness();
    const logs: ActionLog[] = [];
    const bare = {
      ...h.deps,
      log: (line: ActionLog) => {
        logs.push(line);
      }
    };
    expect((await handle("CreatePushSubscription", bare, { playerId: people.ana }, body)).body).toMatchObject({
      code: "unavailable"
    });
    expect((await handle("DeletePushSubscription", bare, { playerId: people.ana }, body)).body).toMatchObject({
      code: "unavailable"
    });
    const s = setup();
    await s.call("ana", "CreatePushSubscription");
    expect(JSON.stringify([...logs, ...s.logs])).not.toMatch(/fcm|p256dh|auth|endpoint/u);
    expect(s.logs[0]).toMatchObject({ action: "CreatePushSubscription", outcome: "ok" });
  });
});

describe("the DynamoDB push store", () => {
  it("keeps subscriptions in the player's own partition with an expiry, and deletes by endpoint", async () => {
    const sent: { name: string; input: Record<string, unknown> }[] = [];
    const rows = new Map<string, Record<string, unknown>>();
    const client = {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      send: (command: { constructor: { name: string }; input: Record<string, any> }) => {
        sent.push({ input: command.input, name: command.constructor.name });
        if (command.constructor.name === "PutCommand") {
          rows.set(
            `${command.input["Item"].PK as string}|${command.input["Item"].SK as string}`,
            command.input["Item"]
          );
          return Promise.resolve({});
        }
        if (command.constructor.name === "QueryCommand")
          return Promise.resolve({
            Items: [...rows.values()].filter((r) => r["PK"] === command.input["ExpressionAttributeValues"][":pk"])
          });
        const key = `${command.input["Key"].PK as string}|${command.input["Key"].SK as string}`;
        const old = rows.get(key);
        rows.delete(key);
        return Promise.resolve(old === undefined ? {} : { Attributes: old });
      }
    };
    const store = createDynamoPushStore({ client: client as never, tableName: "T" });
    const s1 = { auth: "a", endpoint: "https://fcm.googleapis.com/1", p256dh: "p" };
    expect(await store.add("p1" as PlayerId, s1, 2_000_000, 2)).toBe("added");
    expect(await store.add("p1" as PlayerId, s1, 2_000_000, 2)).toBe("refreshed");
    expect(await store.add("p1" as PlayerId, { ...s1, endpoint: "https://fcm.googleapis.com/2" }, 2_000_000, 2)).toBe(
      "added"
    );
    expect(await store.add("p1" as PlayerId, { ...s1, endpoint: "https://fcm.googleapis.com/3" }, 2_000_000, 2)).toBe(
      "too-many"
    );
    expect(await store.list("p2" as PlayerId)).toEqual([]);
    expect(await store.list("p1" as PlayerId)).toHaveLength(2);
    const put = sent.find((c) => c.name === "PutCommand")!.input["Item"] as Record<string, unknown>;
    expect(put["PK"]).toBe("PUSH#p1");
    expect(String(put["SK"])).toMatch(/^SUB#[\w-]{43}$/u);
    expect(put["ttl"]).toBe(2000 + 180 * 86_400);
    expect(Object.keys(put).some((k) => k.startsWith("GSI"))).toBe(false);
    expect(await store.remove("p1" as PlayerId, s1.endpoint)).toBe(true);
    expect(await store.remove("p1" as PlayerId, s1.endpoint)).toBe(false);
  });
});

describe("wiring", () => {
  it("reads the secret once, derives the public key, and tries again after a failure", async () => {
    let calls = 0;
    const read = vi.fn(() => {
      calls += 1;
      return calls === 1 ? Promise.reject(new Error("denied")) : Promise.resolve(`${keys.privateKey}\n`);
    });
    const load = vapidFromSecret("spanish-diplomacy/dev/vapid-private-key", { read });
    await expect(load()).rejects.toThrow("denied");
    expect(await load()).toEqual(keys);
    await load();
    expect(read).toHaveBeenCalledTimes(2);
    expect(read).toHaveBeenCalledWith("spanish-diplomacy/dev/vapid-private-key");
  });

  it("builds nothing until the settings name a secret", () => {
    const wiring: PushEnvironment = {
      clock: () => 0,
      log: () => undefined,
      push: createMemoryPushStore(),
      secrets: { read: () => Promise.resolve("") },
      sender: () => Promise.resolve({ status: 201 }),
      settings: { socketPush: false, stage: "t" },
      store: createMemoryStore()
    };
    expect(pushNotifier(wiring)).toBeUndefined();
    expect(
      pushNotifier({
        ...wiring,
        settings: { ...wiring.settings, webPush: { secretId: "s", subject: "https://x.invalid" } }
      })
    ).toBeDefined();
  });
});

describe("what the review asked for", () => {
  it("treats 403 like gone, cancels every response body and logs only error classes", async () => {
    const w = await world();
    const a = fakeBrowser("fcm.googleapis.com", "a");
    const b = fakeBrowser("fcm.googleapis.com", "b");
    const c = fakeBrowser("fcm.googleapis.com", "c");
    for (const d of [a, b, c]) await w.push.add(ana, { endpoint: d.endpoint, ...d.keys }, 0, 5);
    const cancelled: string[] = [];
    const summary = await sendTurnNotifications(
      {
        ...w.base,
        fetch: (url) => {
          if (url.endsWith("/c")) return Promise.reject(new TypeError("secret detail https://fcm.googleapis.com/c"));
          return Promise.resolve({
            body: {
              cancel: () => {
                cancelled.push(url);
              }
            },
            status: url.endsWith("/a") ? 403 : 201
          });
        }
      },
      turn(w.game.record.gameId)
    );
    expect(summary).toEqual({ failed: 1, removed: 1, sent: 1 });
    expect(cancelled.sort()).toEqual([a.endpoint, b.endpoint]);
    expect(w.lines[0]).toMatchObject({ errors: { TypeError: 1 } });
    expect(JSON.stringify(w.lines)).not.toMatch(/secret detail|fcm/u);
    // A body that will not cancel changes nothing.
    const d = fakeBrowser("fcm.googleapis.com", "d");
    await w.push.add(bea, { endpoint: d.endpoint, ...d.keys }, 0, 5);
    const again = await sendTurnNotifications(
      {
        ...w.base,
        fetch: () => Promise.resolve({ body: { cancel: () => Promise.reject(new Error("x")) }, status: 201 })
      },
      turn(w.game.record.gameId)
    );
    expect(again.sent).toBe(3);
  });

  it("stores and hashes the normalised address, so a different spelling is the same subscription", async () => {
    const push = createMemoryPushStore();
    const h = harness();
    const deps = { ...h.deps, push };
    const phone = fakeBrowser();
    const upper = phone.endpoint.replace("fcm.googleapis.com", "FCM.GOOGLEAPIS.COM");
    await handle("CreatePushSubscription", deps, { playerId: people.ana }, { endpoint: upper, keys: phone.keys });
    await handle(
      "CreatePushSubscription",
      deps,
      { playerId: people.ana },
      { endpoint: phone.endpoint, keys: phone.keys }
    );
    expect((await push.list(people.ana)).map((s) => s.endpoint)).toEqual([phone.endpoint]);
    await handle("DeletePushSubscription", deps, { playerId: people.ana }, { endpoint: upper });
    expect(await push.list(people.ana)).toEqual([]);
  });

  it("composes afterCommit: every part runs, a failure is reported after the rest ran", async () => {
    const ran: string[] = [];
    const turnOf = {
      ended: false,
      gameId: "g" as GameId,
      nextTurn: 2,
      reason: "all-sent",
      resolvedTurn: 1,
      version: 3
    } as const;
    expect(composeAfterCommit([undefined, undefined])).toBeUndefined();
    const all = composeAfterCommit([
      () => {
        ran.push("a");
      },
      undefined,
      async () => {
        await Promise.resolve();
        ran.push("b");
      }
    ])!;
    await all(turnOf);
    expect(ran).toEqual(["a", "b"]);
    const mixed = composeAfterCommit([
      () => {
        throw new Error("first fails");
      },
      () => {
        ran.push("c");
      },
      () => Promise.reject(new Error("third fails"))
    ])!;
    await expect(mixed(turnOf)).rejects.toThrow("2 of 3");
    expect(ran).toEqual(["a", "b", "c"]);
  });

  it("starts notifications without waiting, and 50 games with a stalled push service cost the sweep no more than the shared budget", async () => {
    const store = createMemoryStore();
    const push = createMemoryPushStore();
    const ids: GameId[] = [];
    for (let i = 0; i < 50; i += 1) {
      const game = newGame({ humans: [ana, bea] });
      await store.createGame({ hostId: ana, inviteCode: nextCode(), record: game.record }, 1_800_000_000_000);
      ids.push(game.record.gameId);
    }
    const phone = fakeBrowser();
    await push.add(ana, { endpoint: phone.endpoint, ...phone.keys }, 0, 5);
    // A push service that never answers and ignores the abort signal.
    const stalled = fakeService(() => new Promise<number>(() => undefined));
    const notifier = pushNotifier({
      clock: () => 1_800_000_000_000,
      log: () => undefined,
      push,
      secrets: { read: () => Promise.resolve(keys.privateKey) },
      sender: stalled.fetch,
      settings: {
        socketPush: false,
        stage: "t",
        webPush: { budgetMs: 300, secretId: "s", subject: "mailto:ops@example.com" }
      },
      store
    });
    // Fake time, so nothing here reads the real clock (CLAUDE.md). If afterCommit waited for the pushes, this loop would never end.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      for (const gameId of ids)
        await notifier!.afterCommit({
          ended: false,
          gameId,
          nextTurn: 2,
          reason: "deadline",
          resolvedTurn: 1,
          version: 2
        });
      // The real work (encryption, the store) reaches the stalled service before the clock moves.
      while (stalled.calls.length < 50)
        await new Promise((resolve) => {
          setImmediate(resolve);
        });
      let settled = false;
      const settling = notifier!.settle().then(() => {
        settled = true;
      });
      await vi.advanceTimersByTimeAsync(299);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await settling;
      expect(stalled.calls.length).toBe(50);
      // Nothing is left for the next invocation to wait for.
      let again = false;
      void notifier!.settle().then(() => {
        again = true;
      });
      await new Promise((resolve) => {
        setImmediate(resolve);
      });
      expect(again).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("the turn Lambda settles notifications before it returns, even when a game failed", async () => {
    const settle = vi.fn(() => Promise.resolve());
    const base = {
      entropy: () => Promise.reject(new Error("no")),
      log: () => undefined,
      now: () => 1,
      scenarios: () => {
        throw new Error("none");
      },
      settle,
      stage: "t",
      store: createMemoryStore()
    };
    await createSweep(base)({ source: "aws.events" });
    expect(settle).toHaveBeenCalledTimes(1);
    const failing = {
      ...base,
      settle,
      store: { ...createMemoryStore(), dueDeadlines: () => Promise.reject(new Error("store down")) } as never
    };
    await expect(createSweep(failing)({})).rejects.toThrow("store down");
    expect(settle).toHaveBeenCalledTimes(2);
  });

  it("through the game API: the StopSeat that resolves the turn sends the push before it answers", async () => {
    const h = harness();
    const push = createMemoryPushStore();
    const service = fakeService();
    const phone = fakeBrowser("fcm.googleapis.com", "ana");
    const tablet = fakeBrowser("updates.push.services.mozilla.com", "bea");
    await push.add(people.ana, { endpoint: phone.endpoint, ...phone.keys }, 0, 5);
    await push.add(people.bea, { endpoint: tablet.endpoint, ...tablet.keys }, 0, 5);
    const notifier = pushNotifier({
      clock: () => h.clock.now,
      log: () => undefined,
      push,
      secrets: { read: () => Promise.resolve(keys.privateKey) },
      sender: service.fetch,
      settings: { socketPush: false, stage: "t", webPush: { secretId: "s", subject: "mailto:ops@example.com" } },
      store: h.store
    })!;
    const turnDeps: TurnDeps = {
      afterCommit: notifier.afterCommit,
      entropy: () =>
        Promise.resolve({ nextPlanning: new Uint8Array(32).fill(1), resolution: new Uint8Array(32).fill(2) }),
      log: () => undefined,
      now: () => h.clock.now,
      scenarios: () => ({ scenario, version: scenarioVersion }),
      settle: notifier.settle,
      stage: "t",
      store: h.store
    };
    const deps = { ...h.deps, push, resolve: settledResolve(turnDeps) };
    const call = (who: keyof typeof people, action: string, body: unknown) =>
      handle(action, deps, { playerId: people[who] }, body);
    const { gameId } = await started(h);
    await call("ana", "StopSeat", { factionId: republic, gameId, revision: 0, turnNumber: 1 });
    expect(service.calls).toEqual([]);
    const last = await call("bea", "StopSeat", { factionId: north, gameId, revision: 0, turnNumber: 1 });
    expect(last.status).toBe(200);
    expect(service.calls.map((c) => c.url).sort()).toEqual([phone.endpoint, tablet.endpoint].sort());
    expect(JSON.parse(decrypt(phone, service.calls.find((c) => c.url === phone.endpoint)!.body))).toEqual({
      gameId,
      kind: "turn",
      turnNumber: 2
    });
  });
});
