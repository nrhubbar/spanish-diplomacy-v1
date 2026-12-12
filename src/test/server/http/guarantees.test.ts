import { jobStaleMs, type Job } from "../../../server/store/port";
import { runJob } from "../../../server/worker";
import { describe, expect, it, vi } from "vitest";
import { describeError } from "../../../server/http/error";
import { maxBodyBytes, type App } from "../../../server/app";
import { createHttp } from "../../../server/app/http";
import { handle } from "../../../server/http/handlers";
import { httpAdapter, purgeAdapter, type HttpEvent } from "../../../server/platform/cloud";
import { inviteCodeFrom, isInviteCode, normalizeInvite } from "../../../server/http/invite";
import { purgeExpired, type ExpiredGame } from "../../../server/app/purge";
import { shippedScenarios } from "../../../server/turn/scenarios";
import type { GameStore, SaveResult } from "../../../server/store/port";
import { createMemoryStore } from "../../../server/store/memory";
import { scenario } from "../fixtures";
import { bodyOf, harness, lobby, north, people, started } from "./harness";

/** A store whose saves fail the first `failures` times with `reason`. */
function flaky(
  reason: "contention" | "version-conflict",
  failures: number
): { readonly saves: () => number; readonly store: GameStore } {
  const inner = createMemoryStore();
  let saves = 0;
  const store: GameStore = {
    ...inner,
    saveGame: async (record, expected, now, change) => {
      // The setup job's own save (from version 0) is not what these tests race.
      if (expected === 0) return inner.saveGame(record, expected, now, change);
      saves += 1;
      if (saves <= failures)
        return reason === "contention" ? { ok: false, reason } : { current: expected + 1, ok: false, reason };
      return inner.saveGame(record, expected, now, change);
    }
  };
  return { saves: () => saves, store };
}

describe("a contended save", () => {
  it.each(["contention", "version-conflict"] as const)(
    "redoes the whole action after %s and succeeds",
    async (reason) => {
      const probe = flaky(reason, 0);
      const base = harness({ store: probe.store });
      const { gameId } = await lobby(base);
      const before = probe.saves();
      const again = flaky(reason, 2);
      const h = harness({ store: again.store });
      const made = await lobby(h);
      expect(made.gameId).toBeDefined();
      const joined = await h.call("bea", "AssociateSeat", {
        factionId: north,
        gameId: made.gameId,
        inviteCode: made.inviteCode
      });
      expect(joined.status).toBe(200);
      expect(again.saves()).toBe(3);
      expect(gameId).toBeDefined();
      expect(before).toBe(0);
    }
  );

  it.each(["contention", "version-conflict"] as const)(
    "gives up after three tries with a retryable code (%s)",
    async (reason) => {
      const bad = flaky(reason, 99);
      const h = harness({ store: bad.store });
      const made = await lobby(h);
      const reply = await h.call("bea", "AssociateSeat", {
        factionId: north,
        gameId: made.gameId,
        inviteCode: made.inviteCode
      });
      expect(reply).toEqual({ body: { code: "busy", retryable: true }, status: 503 });
      expect(bad.saves()).toBe(3);
    }
  );

  it("reloads and sees what the other writer did", async () => {
    const inner = createMemoryStore();
    let first = true;
    const store = {
      ...inner,
      saveGame: async (...args: Parameters<GameStore["saveGame"]>): Promise<SaveResult> => {
        if (first) {
          first = false;
          // Someone else takes the seat first.
          const stored = await inner.loadGame(args[0].gameId, { now: args[2], turns: "none" });
          if (stored === undefined) throw new Error("gone");
          await inner.saveGame(
            {
              ...stored.record,
              seats: { ...stored.record.seats, [north]: { kind: "human", playerId: people.cara } },
              version: stored.record.version + 1
            },
            stored.record.version,
            args[2]
          );
        }
        return inner.saveGame(...args);
      }
    };
    const h = harness({ store });
    const made = await lobby(h);
    expect(
      bodyOf(
        await h.call("bea", "AssociateSeat", { factionId: north, gameId: made.gameId, inviteCode: made.inviteCode })
      )
    ).toEqual({ code: "seat-taken" });
  });

  it("gives up creating a game when the store keeps refusing", async () => {
    const inner = createMemoryStore();
    const h = harness({
      store: { ...inner, createGame: () => Promise.resolve({ ok: false, reason: "invite-code-taken" }) }
    });
    expect((await h.call("ana", "CreateGame", { scenarioId: scenario.id, timerMinutes: 0 })).status).toBe(503);
  });

  it("answers unknown-game when the game is deleted between the load and the save", async () => {
    const inner = createMemoryStore();
    const h = harness({
      store: {
        ...inner,
        saveGame: (record, expected, now, change) =>
          expected === 0
            ? inner.saveGame(record, expected, now, change)
            : Promise.resolve({ ok: false, reason: "unknown-game" })
      }
    });
    const made = await lobby(h);
    expect(
      bodyOf(
        await h.call("bea", "AssociateSeat", { factionId: north, gameId: made.gameId, inviteCode: made.inviteCode })
      )
    ).toEqual({ code: "unknown-game" });
  });
});

describe("entropy", () => {
  it("is in no response, whatever the action", async () => {
    const h = harness();
    const seen: string[] = [];
    const run = async (person: Parameters<typeof h.call>[0], action: string, body: unknown): Promise<void> => {
      seen.push(JSON.stringify((await h.call(person, action, body)).body));
    };
    const { gameId, inviteCode } = await started(h);
    await run("ana", "GetGame", { gameId });
    await run("ana", "ListGames", {});
    await run("cara", "RequestSeat", { factionId: "south", gameId, inviteCode });
    await run("ana", "ApproveSeat", { factionId: "south", gameId });
    for (const [person, faction] of [
      ["ana", "republic"],
      ["bea", "north"],
      ["cara", "south"]
    ] as const)
      await run(person, "StopSeat", { factionId: faction, gameId, revision: 0, turnNumber: 1 });
    await run("ana", "GetTurn", { gameId, turnNumber: 1 });
    await run("ana", "GetTurn", { gameId, turnNumber: 2 });
    await run("ana", "ListTurns", { gameId });
    const everything = seen.join("\n");
    expect(everything).toContain('"turnNumber":2');
    const hex = (bytes: Uint8Array): string => Buffer.from(bytes).toString("hex");
    for (const bytes of h.bytes) {
      // No 8-byte window of anything the source handed out appears in any answer, except the 12 bytes the id is made of.
      for (let start = 0; start + 8 <= 48; start += 4)
        expect(everything).not.toContain(hex(bytes.slice(start, start + 8)));
    }
    expect(everything).not.toMatch(/planningEntropy|"entropy"|resolution"?:"[0-9a-f]{20}/u);
    expect(h.bytes.length).toBeGreaterThan(3);
  });

  it("asks for entropy only when a turn may resolve", async () => {
    const h = harness();
    const { gameId } = await started(h);
    const before = h.bytes.length;
    await h.call("ana", "StartSeat", { factionId: "republic", gameId, turnNumber: 1 });
    await h.call("ana", "CreateOrders", { factionId: "republic", gameId, orders: [], revision: 1, turnNumber: 1 });
    await h.call("ana", "StopSeat", { factionId: "republic", gameId, revision: 1, turnNumber: 1 });
    expect(h.bytes.length).toBe(before);
    await h.call("bea", "StopSeat", { factionId: "north", gameId, revision: 0, turnNumber: 1 });
    expect(h.bytes.length).toBe(before + 1);
  });

  it("never resolves a turn itself: only the turn service does, and a failure there does not fail the player", async () => {
    const h = harness();
    const { gameId } = await started(h);
    await h.call("ana", "StopSeat", { factionId: "republic", gameId, revision: 0, turnNumber: 1 });
    const { handle } = await import("../../../server/http/handlers");
    const idle = { ...h.deps, startJob: () => Promise.resolve() };
    const ended = await handle(
      "StopSeat",
      idle,
      { playerId: people.bea },
      { factionId: "north", gameId, revision: 0, turnNumber: 1 }
    );
    expect(bodyOf(ended)["game"].turnNumber).toBe(1);
    expect(bodyOf(ended)["game"].seats.every((seat: { planning: boolean }) => !seat.planning)).toBe(true);
    // The last seat's save left a deadline that is already due: the sweep resolves the turn if the inline call cannot.
    expect(await h.store.getDeadline(gameId as never)).toEqual({ at: h.clock.now, gameId, turnNumber: 1 });
    const failing = { ...h.deps, startJob: () => Promise.reject(new Error("kms is down")) };
    const again = await handle(
      "StopSeat",
      failing,
      { playerId: people.bea },
      { factionId: "north", gameId, revision: 0, turnNumber: 1 }
    );
    expect(again.status).toBe(200);
    expect(bodyOf(again)["game"].turnNumber).toBe(1);
    // The same End Turn again starts no second run while the job's item stands (its run may be under way)...
    expect(
      bodyOf(await h.call("bea", "StopSeat", { factionId: "north", gameId, revision: 0, turnNumber: 1 }))["game"]
        .turnNumber
    ).toBe(1);
    // ...but once that item is older than any run, it was left behind: asked for again, and the turn resolves.
    h.clock.now += jobStaleMs + 1;
    expect(
      bodyOf(await h.call("bea", "StopSeat", { factionId: "north", gameId, revision: 0, turnNumber: 1 }))["game"]
        .turnNumber
    ).toBe(2);
  });
});

describe("a repeated End Turn", () => {
  /** A repeat that loaded the game just before this seat's own End Turn was saved, while a due deadline row exists. */
  const staleRepeat = async (timerMinutes: number) => {
    const h = harness();
    const { gameId } = await started(h, timerMinutes);
    const stale = await h.store.loadGame(gameId as never, { now: h.clock.now, turns: "none" });
    await h.call("ana", "StopSeat", { factionId: "republic", gameId, revision: 0, turnNumber: 1 });
    h.clock.now += 3 * 60 * 60_000;
    let loads = 0;
    const store = {
      ...h.store,
      getDeadline: () => Promise.resolve({ at: h.clock.now - 1, gameId: gameId as never, turnNumber: 1 }),
      loadGame: (id: never, options: never) => (loads++ === 0 ? Promise.resolve(stale) : h.store.loadGame(id, options))
    } as GameStore;
    return handle(
      "StopSeat",
      { ...h.deps, store },
      { playerId: people.ana },
      { factionId: "republic", gameId, revision: 0, turnNumber: 1 }
    );
  };

  it("is a safe no-op in a game with no timer, whatever the deadline row says", async () => {
    expect((await staleRepeat(0)).status).toBe(200);
  });

  it("is a safe no-op in a timed game too, when the seat has ended by the time the deadline is read", async () => {
    expect((await staleRepeat(10)).status).toBe(200);
  });
});

describe("the deadline", () => {
  it("takes no orders and no End Turn once it has passed, even before the turn is resolved", async () => {
    const h = harness();
    const { gameId } = await started(h, 10);
    await h.call("ana", "StopSeat", { factionId: "republic", gameId, revision: 0, turnNumber: 1 });
    h.clock.now += 20 * 60_000 - 1;
    expect(
      bodyOf(
        await h.call("bea", "CreateOrders", { factionId: "north", gameId, orders: [], revision: 1, turnNumber: 1 })
      )["orders"]
    ).toBeDefined();
    h.clock.now += 1;
    expect(
      bodyOf(
        await h.call("bea", "CreateOrders", { factionId: "north", gameId, orders: [], revision: 2, turnNumber: 1 })
      )
    ).toEqual({ code: "deadline-passed" });
    expect(bodyOf(await h.call("bea", "StopSeat", { factionId: "north", gameId, revision: 1, turnNumber: 1 }))).toEqual(
      { code: "deadline-passed" }
    );
    // Someone who already ended is told it is done, not refused.
    expect(
      (await h.call("ana", "StopSeat", { factionId: "republic", gameId, revision: 0, turnNumber: 1 })).status
    ).toBe(200);
  });
});

describe("errors leave a trace", () => {
  it("logs an error's name and message on the action line, and nothing it carries", async () => {
    const h = harness();
    const marker = Buffer.from(Uint8Array.from({ length: 16 }, (_unused, index) => 0xa0 + index)).toString("hex");
    const failure = Object.assign(new TypeError("table is unreachable"), {
      dice: marker,
      record: { planningEntropy: marker }
    });
    const broken = { ...h.deps, store: { ...h.deps.store, loadGame: () => Promise.reject(failure) } as GameStore };
    const { handle } = await import("../../../server/http/handlers");
    const reply = await handle("GetGame", broken, { playerId: people.ana }, { gameId: "g-1" });
    expect(reply).toEqual({ body: { code: "internal" }, status: 500 });
    const line = h.logs.at(-1);
    expect(line).toMatchObject({ action: "GetGame", error: "TypeError: table is unreachable", outcome: "internal" });
    expect(JSON.stringify(h.logs)).not.toContain(marker);
    expect(JSON.stringify(reply)).not.toContain("unreachable");
  });

  it("logs why the job runner could not be told, while the player still succeeds", async () => {
    const h = harness();
    const { gameId } = await started(h);
    await h.call("ana", "StopSeat", { factionId: "republic", gameId, revision: 0, turnNumber: 1 });
    const { handle } = await import("../../../server/http/handlers");
    const failing = {
      ...h.deps,
      startJob: () => Promise.reject(Object.assign(new Error("kms is down"), { bytes: "abababababababab" }))
    };
    const reply = await handle(
      "StopSeat",
      failing,
      { playerId: people.bea },
      { factionId: "north", gameId, revision: 0, turnNumber: 1 }
    );
    expect(reply.status).toBe(200);
    expect(reply).not.toHaveProperty("error");
    expect(h.logs.at(-1)).toMatchObject({
      action: "StopSeat",
      error: expect.stringContaining("kms is down") as unknown,
      outcome: "ok"
    });
    expect(JSON.stringify(h.logs)).not.toContain("abababab");
  });

  it("logs a purge that failed, by game, with the error's name and message", async () => {
    const lines: Record<string, string>[] = [];
    const store = {
      purgeGame: () => Promise.reject(Object.assign(new Error("throttled\nby dynamodb"), { secret: "marker-bytes" }))
    };
    const event = {
      Records: [
        {
          dynamodb: { Keys: { PK: { S: "GAME#g-9" }, SK: { S: "GAME" } }, SequenceNumber: "7" },
          eventName: "REMOVE",
          userIdentity: { principalId: "dynamodb.amazonaws.com", type: "Service" }
        }
      ]
    };
    const purge = purgeAdapter({
      purge: (games: readonly ExpiredGame[]) =>
        purgeExpired(store, games, (line) => lines.push(line as Record<string, string>))
    } as unknown as App);
    expect(await purge(event)).toEqual({ batchItemFailures: [{ itemIdentifier: "7" }] });
    expect(lines).toEqual([
      { action: "PurgeGame", error: "Error: throttled by dynamodb", gameId: "g-9", outcome: "error" }
    ]);
    expect(JSON.stringify(lines)).not.toContain("marker-bytes");
  });

  it("describes a thrown value that is not an error without guessing at it", () => {
    expect(describeError("text with a secret")).toBe("a value that is not an error was thrown"); // wording-ok: author or tool message, fixture or id, not player wording
    expect(describeError(new Error("x".repeat(1000))).length).toBe(300);
  });
});

describe("the log line", () => {
  it("is one line per action with its shape, and holds nothing private", async () => {
    const h = harness();
    const { gameId } = await lobby(h);
    expect(h.logs).toHaveLength(1);
    const unit = scenario.units.find((candidate) => candidate.factionId === north)?.id;
    await h.call("ana", "StartGame", { gameId });
    await h.call("ana", "CreateOrders", {
      factionId: "republic",
      gameId,
      orders: [{ factionId: "republic", kind: "disband", unitId: unit }],
      revision: 1,
      turnNumber: 1,
      chat: "secret words",
      email: "ana@example.com",
      token: "Bearer abc"
    });
    await h.call("stranger", "GetGame", { gameId });
    await h.call("ana", "Nonsense", {});
    expect(h.logs).toHaveLength(5);
    expect(h.logs[0]).toEqual({
      action: "CreateGame",
      durationMs: 0,
      gameId,
      outcome: "ok",
      stage: "test",
      steps: { scenario: 0, store: 0 },
      time: new Date(h.clock.now).toISOString()
    });
    expect(h.logs[2]).toMatchObject({
      action: "CreateOrders",
      faction: "republic",
      gameId,
      outcome: "bad-orders",
      turn: 1
    });
    expect(h.logs[3]).toMatchObject({ action: "GetGame", gameId, outcome: "unknown-game" });
    expect(h.logs[4]).toMatchObject({ action: "unknown", outcome: "unknown-action" });
    const text = JSON.stringify(h.logs);
    for (const secret of [
      people.ana,
      people.stranger,
      "secret words",
      "ana@example.com",
      "Bearer",
      "disband",
      String(unit)
    ])
      expect(text).not.toContain(secret);
    expect(Object.keys(h.logs[2] ?? {}).sort()).toEqual([
      "action",
      "durationMs",
      "faction",
      "gameId",
      "outcome",
      "stage",
      "time",
      "turn"
    ]);
  });

  it("measures its duration with the clock it is given", async () => {
    const h = harness();
    const slow = {
      ...h.deps,
      store: {
        ...h.deps.store,
        listGames: async (...args: Parameters<GameStore["listGames"]>) => {
          h.clock.now += 250;
          return h.deps.store.listGames(...args);
        }
      }
    };
    const { handle } = await import("../../../server/http/handlers");
    await handle("ListGames", slow, { playerId: people.ana }, {});
    expect(h.logs.at(-1)?.durationMs).toBe(250);
  });

  it("drops an id that is not plain, and survives a store that throws", async () => {
    const h = harness();
    await h.call("ana", "GetGame", { gameId: "has spaces and an email a@b.c" });
    expect(h.logs.at(-1)?.gameId).toBeUndefined();
    const broken = {
      ...h.deps,
      store: { ...h.deps.store, loadGame: () => Promise.reject(new Error("table secret-name exploded")) } as GameStore
    };
    const { handle } = await import("../../../server/http/handlers");
    const reply = await handle("GetGame", broken, { playerId: people.ana }, { gameId: "g-1" });
    expect(reply).toEqual({ body: { code: "internal" }, status: 500 });
    expect(JSON.stringify(reply)).not.toContain("secret-name");
    expect(h.logs.at(-1)).toMatchObject({ error: "Error: table secret-name exploded", outcome: "internal" });
  });
});

describe("the Lambda adapter", () => {
  const event = (over: Partial<HttpEvent> & { sub?: unknown; method?: string } = {}): HttpEvent => ({
    body: JSON.stringify({ scenarioId: scenario.id, timerMinutes: 0 }),
    rawPath: "/CreateGame",
    requestContext: {
      authorizer: { jwt: { claims: { sub: over.sub === undefined ? "sub-ana" : over.sub, email: "ana@example.com" } } },
      http: { method: over.method ?? "POST" }
    },
    ...Object.fromEntries(Object.entries(over).filter(([name]) => name !== "sub" && name !== "method"))
  });
  const setup = () => {
    const h = harness();
    return { h, run: httpAdapter({ http: createHttp(h.deps) } as unknown as App) };
  };

  it("routes POST /<Action> with the caller from the token's claims, and answers JSON that is never cached", async () => {
    const { h, run } = setup();
    const result = await run(event());
    expect(result.statusCode).toBe(200);
    expect(result.headers).toEqual({ "cache-control": "no-store", "content-type": "application/json" });
    const game = JSON.parse(result.body).game;
    expect(game.host).toBe(true);
    expect(JSON.stringify(h.logs)).not.toContain("ana@example.com");
    const stored = await h.store.loadGame(game.gameId, { now: h.clock.now, turns: "none" });
    expect(stored?.meta.hostId).toBe("sub-ana");
  });

  it("refuses the local test seam for seeded dice, and makes no game", async () => {
    const { h, run } = setup();
    const result = await run(event({ headers: { "x-dev-seed": "anything" } }));
    expect(result.statusCode).toBe(400);
    expect(JSON.parse(result.body)).toEqual({ code: "malformed" });
    expect((await h.store.listGames("sub-ana" as never, h.clock.now)).items).toEqual([]);
  });

  it("logs the request's id, and says which request was the first of a cold start", async () => {
    const { h, run } = setup();
    await run(event(), { awsRequestId: "req-1" });
    await run(event());
    expect(h.logs.map((line) => [line.requestId, line.cold === true])).toEqual([
      ["req-1", true],
      [undefined, false]
    ]);
  });

  it("ignores an identity in the body", async () => {
    const { h, run } = setup();
    const made = JSON.parse(
      (
        await run(
          event({
            body: JSON.stringify({ playerId: "sub-bea", scenarioId: scenario.id, sub: "sub-bea", timerMinutes: 0 })
          })
        )
      ).body
    ).game;
    const stored = await h.store.loadGame(made.gameId, { now: h.clock.now, turns: "none" });
    expect(stored?.meta.hostId).toBe("sub-ana");
  });

  it("refuses a call with no verified subject, whatever else it has", async () => {
    const { h, run } = setup();
    for (const sub of [undefined, "", 42, "x".repeat(200)]) {
      const none = event({ sub });
      const stripped: HttpEvent = sub === undefined ? { ...none, requestContext: { http: { method: "POST" } } } : none;
      expect(await run(stripped)).toMatchObject({ body: JSON.stringify({ code: "unauthorized" }), statusCode: 401 });
    }
    expect(await run({ rawPath: "/CreateGame" })).toMatchObject({ statusCode: 401 });
    expect(h.logs.every((line) => line.outcome === "unauthorized")).toBe(true);
    expect(await h.store.listGames(people.ana, h.clock.now)).toEqual({ items: [] });
  });

  it("refuses an unknown route, a path that only looks like one, and any method but POST", async () => {
    const { run } = setup();
    for (const rawPath of [
      "/Nope",
      "/",
      "",
      "/CreateGame/",
      "/createGame",
      "/toString",
      "/__proto__",
      "//CreateGame"
    ]) {
      expect((await run(event({ rawPath }))).statusCode).toBe(404);
    }
    expect((await run({ ...event(), rawPath: undefined } as never)).statusCode).toBe(404);
    expect(await run(event({ method: "GET" }))).toMatchObject({
      body: JSON.stringify({ code: "unknown-action" }),
      statusCode: 405
    });
  });

  it("refuses bad JSON, an oversize body, and reads base64 and empty bodies", async () => {
    const { run } = setup();
    expect(await run(event({ body: "{nope" }))).toMatchObject({
      body: JSON.stringify({ code: "malformed" }),
      statusCode: 400
    });
    expect((await run(event({ body: "x".repeat(maxBodyBytes + 1) }))).statusCode).toBe(413);
    const encoded = Buffer.from(JSON.stringify({ scenarioId: scenario.id, timerMinutes: 0 })).toString("base64");
    expect((await run(event({ body: encoded, isBase64Encoded: true }))).statusCode).toBe(200);
    expect((await run(event({ body: null }))).statusCode).toBe(400);
    expect((await run(event({ body: "", rawPath: "/ListGames" }))).statusCode).toBe(200);
    expect((await run(event({ body: "[]", rawPath: "/ListGames" }))).statusCode).toBe(400);
    expect((await run(event({ body: "null", rawPath: "/ListGames" }))).statusCode).toBe(200);
    expect((await run(event({ body: "7" }))).statusCode).toBe(400);
  });

  it("answers every refusal with the status of its code", async () => {
    const { run } = setup();
    const missing = await run(event({ body: JSON.stringify({ gameId: "g-none" }), rawPath: "/GetGame" }));
    expect(missing).toMatchObject({ body: JSON.stringify({ code: "unknown-game" }), statusCode: 404 });
  });
});

describe("the pieces behind it", () => {
  it("makes invite codes people can type: 8 symbols, no look-alikes, any case or dashes", () => {
    const code = inviteCodeFrom(Uint8Array.from({ length: 64 }, (_unused, index) => index * 7));
    expect(code).toHaveLength(8);
    expect(isInviteCode(code)).toBe(true);
    expect(normalizeInvite(` ${code.slice(0, 4).toLowerCase()}-${code.slice(4)} `)).toBe(code);
    expect(isInviteCode("ABCDEFG0")).toBe(false);
    expect(isInviteCode("ABC")).toBe(false);
    const all = new Set<string>();
    for (let byte = 0; byte < 256; byte += 1) all.add(inviteCodeFrom(new Uint8Array(8).fill(byte)).charAt(0));
    expect(all.size).toBe(32);
    expect([...all].some((char) => "IO01".includes(char))).toBe(false);
  });

  it("loads both shipped scenarios by name and nothing else", () => {
    const scenarios = shippedScenarios();
    expect(scenarios("spanish-civil-war-1936")?.scenario.factions.length).toBe(3);
    expect(scenarios("third-coalition-1805")?.scenario.factions.length).toBe(22);
    expect(scenarios("nowhere")).toBeUndefined();
  });

  it("can open a lobby and start a game of the big scenario", async () => {
    const h = harness();
    const real = shippedScenarios();
    const turn = { ...h.turn, scenarios: real };
    const deps = {
      ...h.deps,
      scenarios: real,
      startJob: async (job: Job) => {
        await runJob({ log: () => undefined, turn }, job);
      }
    };
    const { handle } = await import("../../../server/http/handlers");
    const made = await handle(
      "CreateGame",
      deps,
      { playerId: people.ana },
      { scenarioId: "third-coalition-1805", timerMinutes: 1440 }
    );
    const { gameId } = (made.body as { game: { gameId: string } }).game;
    await handle("StartGame", deps, { playerId: people.ana }, { gameId });
    expect(
      ((await handle("GetGame", deps, { playerId: people.ana }, { gameId })).body as { game: { status: string } }).game
        .status
    ).toBe("PLAYING");
  }, 60_000);

  it("purges a game when the stream reports its expiry, and reports only the ones that failed", async () => {
    const purged: string[] = [];
    const store = {
      purgeGame: (gameId: string, known?: { inviteCode?: string }) => {
        if (gameId === "g-bad") return Promise.reject(new Error("boom"));
        purged.push(`${gameId}:${known?.inviteCode ?? "-"}`);
        return Promise.resolve();
      }
    };
    const expiry = (gameId: string, sequence: string, code?: string) => ({
      dynamodb: {
        Keys: { PK: { S: `GAME#${gameId}` }, SK: { S: "GAME" } },
        OldImage: code === undefined ? {} : { inviteCode: { S: code } },
        SequenceNumber: sequence
      },
      eventName: "REMOVE",
      userIdentity: { principalId: "dynamodb.amazonaws.com", type: "Service" }
    });
    const result = await purgeAdapter({
      purge: (games: readonly ExpiredGame[]) => purgeExpired(store, games, () => undefined)
    } as unknown as App)({
      Records: [
        expiry("g-1", "1", "ABCDEFGH"),
        expiry("g-bad", "2"),
        expiry("g-2", "3"),
        { dynamodb: { Keys: { PK: { S: "GAME#g-3" }, SK: { S: "GAME" } } }, eventName: "REMOVE" },
        { ...expiry("g-bad", ""), dynamodb: { Keys: { PK: { S: "GAME#g-bad" }, SK: { S: "GAME" } } } }
      ]
    });
    expect(purged).toEqual(["g-1:ABCDEFGH", "g-2:-"]);
    expect(result).toEqual({ batchItemFailures: [{ itemIdentifier: "2" }, { itemIdentifier: "" }] });
  });
});

describe("the deployed entry points", () => {
  it("build their clients on first use and answer a call with no subject without touching AWS", async () => {
    vi.stubEnv("STAGE", "test");
    vi.stubEnv("TABLE_NAME", "table-for-test");
    const { handler } = await import("../../../server/lambda/http");
    expect(await handler({ rawPath: "/CreateGame" })).toMatchObject({ statusCode: 401 });
    expect(await handler({ rawPath: "/CreateGame" })).toMatchObject({ statusCode: 401 });
    const { handler: purge } = await import("../../../server/lambda/purge");
    expect(await purge({ Records: [] })).toEqual({ batchItemFailures: [] });
    expect(await purge({ Records: [] })).toEqual({ batchItemFailures: [] });
    vi.unstubAllEnvs();
  });
});
