import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { connect } from "node:net";
import { startDevServer, type DevServer } from "../../../scripts/dev-server.ts";
import { fakeBrowser } from "./notify/support";

/** The `npm run dev:server` script, started in-process on a free port: the same handlers, in memory. */
let dev: DevServer | undefined;
beforeAll(async () => {
  dev = await startDevServer({ log: () => undefined, port: 0 });
}, 60_000);
afterAll(async () => {
  await dev?.close();
});

interface Reply {
  readonly body: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  readonly headers: Headers;
  readonly status: number;
}

/** POST /<action> as a browser would, with `Authorization: Dev <name>` unless no name is given. */
async function call(
  name: string | undefined,
  action: string,
  body: unknown = {},
  extra: Record<string, string> = {}
): Promise<Reply> {
  const headers: Record<string, string> = { "content-type": "application/json", ...extra };
  if (name !== undefined) headers["authorization"] = `Dev ${name}`;
  const response = await fetch(`${dev?.url ?? ""}/${action}`, { body: JSON.stringify(body), headers, method: "POST" });
  return {
    body: (await response.json()) as Record<string, unknown>,
    headers: response.headers,
    status: response.status
  };
}

describe("npm run dev:server", () => {
  it("plays one turn over plain HTTP: create, join by invite code, start, orders, end turn", async () => {
    const made = await call("ana", "CreateGame", { scenarioId: "spanish-civil-war-1936", timerMinutes: 0 });
    expect(made.status).toBe(200);
    const { gameId, inviteCode } = made.body["game"];

    expect((await call("bea", "AssociateSeat", { factionId: "north", gameId, inviteCode })).status).toBe(200);
    expect((await call("bea", "ReadySeat", { gameId, ready: true })).status).toBe(200);
    expect((await call("ana", "StartGame", { gameId })).status).toBe(200);

    expect((await call("ana", "StartSeat", { factionId: "republic", gameId, turnNumber: 1 })).status).toBe(200);
    expect((await call("bea", "StartSeat", { factionId: "north", gameId, turnNumber: 1 })).status).toBe(200);
    const anaOrders = await call("ana", "CreateOrders", {
      factionId: "republic",
      gameId,
      orders: [],
      revision: 1,
      turnNumber: 1
    });
    const beaOrders = await call("bea", "CreateOrders", {
      factionId: "north",
      gameId,
      orders: [],
      revision: 1,
      turnNumber: 1
    });
    expect(anaOrders.status).toBe(200);
    expect(beaOrders.status).toBe(200);
    expect(
      (
        await call("ana", "StopSeat", {
          factionId: "republic",
          gameId,
          revision: anaOrders.body["orders"].revision,
          turnNumber: 1
        })
      ).status
    ).toBe(200);
    expect(
      (
        await call("bea", "StopSeat", {
          factionId: "north",
          gameId,
          revision: beaOrders.body["orders"].revision,
          turnNumber: 1
        })
      ).status
    ).toBe(200);

    const shown = await call("ana", "GetGame", { gameId });
    expect(shown.body["game"]).toMatchObject({ turnNumber: 2 });
  });

  /** One solo game on turn 1 with empty orders, ended; the report of what the dice and the computer seats did. */
  async function playedOnce(seed: string | undefined): Promise<string> {
    const extra = seed === undefined ? {} : { "x-dev-seed": seed };
    const made = await call(
      "seed",
      "CreateGame",
      { factionId: "republic", scenarioId: "spanish-civil-war-1936", timerMinutes: 0 },
      extra
    );
    const { gameId } = made.body["game"];
    const until = async (done: (game: { status: string; turnNumber: number }) => boolean): Promise<void> => {
      for (let look = 0; look < 750; look += 1) {
        const game = (await call("seed", "GetGame", { gameId })).body["game"];
        if (done(game)) return;
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      throw new Error("The game never got there.");
    };
    await until((game) => game.status !== "SETTING_UP");
    await call("seed", "StartGame", { gameId });
    await until((game) => game.status === "PLAYING" && game.turnNumber === 1);
    await call("seed", "StartSeat", { factionId: "republic", gameId, turnNumber: 1 });
    const saved = await call("seed", "CreateOrders", {
      factionId: "republic",
      gameId,
      orders: [],
      revision: 1,
      turnNumber: 1
    });
    await call("seed", "StopSeat", {
      factionId: "republic",
      gameId,
      revision: saved.body["orders"].revision,
      turnNumber: 1
    });
    await until((game) => game.turnNumber === 2 || game.status === "ENDED");
    const turn = await call("seed", "GetTurn", { factionId: "republic", gameId, turnNumber: 2 });
    return JSON.stringify(turn.body["turn"]["report"]).replaceAll(gameId, "game");
  }

  it("gives a game with a seed the same dice every time, and different ones for another seed", async () => {
    const first = await playedOnce("one");
    expect(await playedOnce("one")).toBe(first);
    expect(await playedOnce("two")).not.toBe(first);
  }, 60_000);

  it("ignores a seed sent with any other action", async () => {
    const reply = await call("seed", "ListGames", {}, { "x-dev-seed": "no spaces allowed" });
    expect(reply.status).toBe(200);
  });

  it("refuses a seed that is not a short plain word", async () => {
    const reply = await call(
      "seed",
      "CreateGame",
      { scenarioId: "spanish-civil-war-1936", timerMinutes: 0 },
      { "x-dev-seed": "no spaces allowed" }
    );
    expect(reply).toMatchObject({ body: { code: "malformed" }, status: 400 });
  });

  it("refuses a request with no Authorization header", async () => {
    const reply = await call(undefined, "ListGames", {});
    expect(reply).toMatchObject({ body: { code: "unauthorized" }, status: 401 });
  });

  it("answers the CORS preflight for the local UI's origins only", async () => {
    const allowed = await fetch(`${dev?.url ?? ""}/CreateGame`, {
      headers: { origin: "http://localhost:5173" },
      method: "OPTIONS"
    });
    expect(allowed.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
    const other = await fetch(`${dev?.url ?? ""}/CreateGame`, {
      headers: { origin: "https://example.com" },
      method: "OPTIONS"
    });
    expect(other.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("refuses to start under NODE_ENV=production", async () => {
    await expect(startDevServer({ env: { NODE_ENV: "production" }, log: () => undefined, port: 0 })).rejects.toThrow(
      /production/u
    );
  });
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Frame = Record<string, any>;

/** A browser's WebSocket (Node's own), collecting what the server sends. */
async function watcher(
  socketUrl: string,
  token: string
): Promise<{ readonly frames: Frame[]; readonly socket: WebSocket; readonly until: (what: Frame) => Promise<void> }> {
  const frames: Frame[] = [];
  const socket = new WebSocket(`${socketUrl}?token=${encodeURIComponent(token)}`);
  const waiting = new Set<() => void>();
  socket.addEventListener("message", (event) => {
    frames.push(JSON.parse(String(event.data)) as Record<string, unknown>);
    for (const check of [...waiting]) check();
  });
  /** Resolves when a frame carrying every field of `what` has arrived (now or later); a hang is the test's timeout. */
  const until = (what: Frame): Promise<void> =>
    new Promise<void>((done) => {
      const check = (): void => {
        if (frames.some((frame) => Object.entries(what).every(([key, value]) => frame[key] === value))) {
          waiting.delete(check);
          done();
        }
      };
      waiting.add(check);
      check();
    });
  await new Promise<void>((done, fail) => {
    socket.addEventListener("open", () => {
      done();
    });
    socket.addEventListener("error", () => {
      fail(new Error("the socket was refused"));
    });
  });
  return { frames, socket, until };
}

describe("npm run dev:server, the socket and the clock", () => {
  it("tells a watcher that the turn resolved, and records the push to a subscribed phone", async () => {
    const made = await call("ana", "CreateGame", { scenarioId: "spanish-civil-war-1936", timerMinutes: 0 });
    const { gameId, inviteCode } = made.body["game"];
    await call("bea", "AssociateSeat", { factionId: "north", gameId, inviteCode });
    await call("bea", "ReadySeat", { gameId, ready: true });
    await call("ana", "StartGame", { gameId });
    const phone = fakeBrowser();
    expect((await call("bea", "CreatePushSubscription", { endpoint: phone.endpoint, keys: phone.keys })).status).toBe(
      200
    );

    const ana = await watcher(dev?.socketUrl ?? "", "ana");
    ana.socket.send(JSON.stringify({ gameId, type: "watch" }));
    await ana.until({ type: "watching" });
    // A ping gets a pong, and anything else is refused, as in the cloud.
    ana.socket.send(JSON.stringify({ type: "ping" }));
    ana.socket.send("nonsense");
    await Promise.all([ana.until({ type: "pong" }), ana.until({ type: "refused" })]);

    for (const [who, factionId] of [
      ["ana", "republic"],
      ["bea", "north"]
    ] as const) {
      await call(who, "StartSeat", { factionId, gameId, turnNumber: 1 });
      const orders = await call(who, "CreateOrders", { factionId, gameId, orders: [], revision: 1, turnNumber: 1 });
      await call(who, "StopSeat", { factionId, gameId, revision: orders.body["orders"].revision, turnNumber: 1 });
    }
    await ana.until({ kind: "turn-resolved", turnNumber: 2, type: "game-changed" });
    expect(dev?.pushes().map((sent) => sent.url)).toEqual([phone.endpoint]);
    ana.socket.close();
  });

  it("refuses a socket without a sign-in, and keeps working when a watcher goes away", async () => {
    await expect(watcher(dev?.socketUrl ?? "", "not a name!")).rejects.toThrow("refused");
    const gone = await watcher(dev?.socketUrl ?? "", "cara");
    const closed = new Promise<void>((done) => {
      gone.socket.addEventListener("close", () => {
        done();
      });
    });
    gone.socket.close();
    await closed;
    expect((await call("cara", "ListGames", {})).status).toBe(200);
  });

  /** A hand-written upgrade request, so a test can send what a browser never would. Resolves with the first reply line and the socket. */
  const raw = (
    path: string,
    headers: Record<string, string> = {}
  ): Promise<{ status: string; socket: ReturnType<typeof connect> }> =>
    new Promise((done, fail) => {
      const url = new URL(dev?.url ?? "");
      const socket = connect(Number(url.port), "127.0.0.1", () => {
        const lines = [
          `GET ${path} HTTP/1.1`,
          `Host: 127.0.0.1:${url.port}`,
          "Upgrade: websocket",
          "Connection: Upgrade",
          "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==",
          "Sec-WebSocket-Version: 13",
          ...Object.entries(headers).map(([k, v]) => `${k}: ${v}`),
          "",
          ""
        ];
        socket.write(lines.join("\r\n"));
      });
      socket.once("data", (chunk: Buffer) => {
        done({ socket, status: chunk.toString("latin1").split("\r\n")[0] ?? "" });
      });
      socket.on("error", fail);
    });

  it("survives a malformed or oversize frame, a vanished client and a foreign origin, and keeps serving others", async () => {
    const other = await watcher(dev?.socketUrl ?? "", "dora");
    // An unmasked text frame is a protocol error from a client; an oversize one is over the limit.
    const bad = await raw("/?token=eve");
    expect(bad.status).toContain("101");
    bad.socket.write(Buffer.from([0x81, 0x02, 0x68, 0x69]));
    const big = await raw("/?token=eve");
    big.socket.write(
      Buffer.concat([Buffer.from([0x81, 0xff, 0, 0, 0, 0, 0, 0x04, 0, 0, 0, 0, 0, 0]), Buffer.alloc(0x40000)])
    );
    // A client that goes away in the middle of the handshake, and a page from another origin.
    const quick = raw("/?token=fay");
    (await quick).socket.destroy();
    expect((await raw("/?token=gus", { Origin: "https://example.com" })).status).toContain("403");
    expect((await raw("/?token=hal", { Origin: "http://localhost:5173" })).status).toContain("101");
    expect((await call("cara", "ListGames", {})).status).toBe(200);
    other.socket.send(JSON.stringify({ type: "ping" }));
    await other.until({ type: "pong" });
    other.socket.close();
    bad.socket.destroy();
    big.socket.destroy();
  });

  it("runs the deadline sweep on the clock it is given", async () => {
    let now = 1_800_000_000_000;
    let sweep: () => Promise<void> = () => Promise.resolve();
    const timed = await startDevServer({
      clock: () => now,
      log: () => undefined,
      port: 0,
      sweepScheduler: (pass) => {
        sweep = pass;
        return () => undefined;
      }
    });
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const ask = async (name: string, action: string, body: unknown): Promise<Record<string, any>> =>
        (await (
          await fetch(`${timed.url}/${action}`, {
            body: JSON.stringify(body),
            headers: { authorization: `Dev ${name}` },
            method: "POST"
          })
        ).json()) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
      const { gameId, inviteCode } = (
        await ask("ana", "CreateGame", { scenarioId: "spanish-civil-war-1936", timerMinutes: 10 })
      )["game"];
      await ask("bea", "AssociateSeat", { factionId: "north", gameId, inviteCode });
      await ask("bea", "ReadySeat", { gameId, ready: true });
      await ask("ana", "StartGame", { gameId });
      expect((await ask("ana", "GetGame", { gameId }))["game"]).toMatchObject({ turnNumber: 1 });
      await sweep();
      expect((await ask("ana", "GetGame", { gameId }))["game"]).toMatchObject({ turnNumber: 1 });
      now += 25 * 60_000;
      await sweep();
      expect((await ask("ana", "GetGame", { gameId }))["game"]).toMatchObject({ turnNumber: 2 });
    } finally {
      await timed.close();
    }
  }, 30_000);

  it("with its test seams on, answers a held call after the one it names, and shows and holds the sweep", async () => {
    let sweep: () => Promise<void> = () => Promise.resolve();
    const seamed = await startDevServer({
      log: () => undefined,
      port: 0,
      sweepScheduler: (pass) => {
        sweep = pass;
        return () => undefined;
      },
      testSeams: true
    });
    try {
      const sweeps = async (init?: RequestInit) =>
        (await (await fetch(`${seamed.url}/dev/sweeps`, init)).json()) as { finished: number; paused: boolean };
      const answered: string[] = [];
      const post = (action: string, headers: Record<string, string>) =>
        fetch(`${seamed.url}/${action}`, {
          body: "{}",
          headers: { authorization: "Dev ana", ...headers },
          method: "POST"
        }).then(() => {
          answered.push(action);
        });
      // Sent first, but held until the other is answered.
      await Promise.all([post("ListGames", { "x-dev-after": "t" }), post("GetGame", { "x-dev-tag": "t" })]);
      expect(answered).toEqual(["GetGame", "ListGames"]);
      expect(await sweeps({ body: JSON.stringify({ paused: true }), method: "POST" })).toMatchObject({ paused: true });
      const held = (await sweeps()).finished;
      await sweep();
      await sweep();
      expect((await sweeps()).finished).toBe(held);
      await sweeps({ body: JSON.stringify({ paused: false }), method: "POST" });
      await sweep();
      await sweep();
      await sweep();
      expect((await sweeps()).finished).toBe(held + 3);
    } finally {
      await seamed.close();
    }
  }, 30_000);

  it("keeps its test seams shut unless asked", async () => {
    expect((await fetch(`${dev?.url ?? ""}/dev/sweeps`)).status).not.toBe(200);
  });
});
