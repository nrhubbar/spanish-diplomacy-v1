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
async function call(name: string | undefined, action: string, body: unknown = {}): Promise<Reply> {
  const headers: Record<string, string> = { "content-type": "application/json" };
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
): Promise<{ readonly frames: Frame[]; readonly socket: WebSocket }> {
  const frames: Frame[] = [];
  const socket = new WebSocket(`${socketUrl}?token=${encodeURIComponent(token)}`);
  socket.addEventListener("message", (event) => {
    frames.push(JSON.parse(String(event.data)) as Record<string, unknown>);
  });
  await new Promise<void>((done, fail) => {
    socket.addEventListener("open", () => {
      done();
    });
    socket.addEventListener("error", () => {
      fail(new Error("the socket was refused"));
    });
  });
  return { frames, socket };
}
const until = async (what: () => boolean): Promise<void> => {
  for (let i = 0; i < 200 && !what(); i += 1) await new Promise((done) => setTimeout(done, 10));
  expect(what()).toBe(true);
};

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
    await until(() => ana.frames.some((frame) => frame["type"] === "watching"));
    // A ping gets a pong, and anything else is refused, as in the cloud.
    ana.socket.send(JSON.stringify({ type: "ping" }));
    ana.socket.send("nonsense");
    await until(
      () =>
        ana.frames.some((frame) => frame["type"] === "pong") && ana.frames.some((frame) => frame["type"] === "refused")
    );

    for (const [who, factionId] of [
      ["ana", "republic"],
      ["bea", "north"]
    ] as const) {
      await call(who, "StartSeat", { factionId, gameId, turnNumber: 1 });
      const orders = await call(who, "CreateOrders", { factionId, gameId, orders: [], revision: 1, turnNumber: 1 });
      await call(who, "StopSeat", { factionId, gameId, revision: orders.body["orders"].revision, turnNumber: 1 });
    }
    await until(() =>
      ana.frames.some(
        (frame) => frame["type"] === "game-changed" && frame["kind"] === "turn-resolved" && frame["turnNumber"] === 2
      )
    );
    expect(dev?.pushes().map((sent) => sent.url)).toEqual([phone.endpoint]);
    ana.socket.close();
  });

  it("refuses a socket without a sign-in, and keeps working when a watcher goes away", async () => {
    await expect(watcher(dev?.socketUrl ?? "", "not a name!")).rejects.toThrow("refused");
    const gone = await watcher(dev?.socketUrl ?? "", "cara");
    gone.socket.close();
    await new Promise((done) => setTimeout(done, 50));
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
    await new Promise((done) => setTimeout(done, 100));
    expect((await call("cara", "ListGames", {})).status).toBe(200);
    other.socket.send(JSON.stringify({ type: "ping" }));
    await until(() => other.frames.some((frame) => frame["type"] === "pong"));
    other.socket.close();
    bad.socket.destroy();
    big.socket.destroy();
  });

  it("runs the deadline sweep on the clock it is given", async () => {
    let now = 1_800_000_000_000;
    const timed = await startDevServer({ clock: () => now, log: () => undefined, port: 0, sweepMs: 20 });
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
      await new Promise((done) => setTimeout(done, 60));
      expect((await ask("ana", "GetGame", { gameId }))["game"]).toMatchObject({ turnNumber: 1 });
      now += 25 * 60_000;
      for (let i = 0; i < 100; i += 1) {
        if ((await ask("ana", "GetGame", { gameId }))["game"].turnNumber === 2) break;
        await new Promise((done) => setTimeout(done, 20));
      }
      expect((await ask("ana", "GetGame", { gameId }))["game"]).toMatchObject({ turnNumber: 2 });
    } finally {
      await timed.close();
    }
  }, 30_000);

  it("with its test seams on, answers a held call after the one it names, and shows and holds the sweep", async () => {
    const seamed = await startDevServer({ log: () => undefined, port: 0, sweepMs: 10, testSeams: true });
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
      await new Promise((done) => setTimeout(done, 60));
      expect((await sweeps()).finished).toBeLessThanOrEqual(held + 1);
      await sweeps({ body: JSON.stringify({ paused: false }), method: "POST" });
      for (let i = 0; i < 100 && (await sweeps()).finished < held + 3; i += 1)
        await new Promise((done) => setTimeout(done, 10));
      expect((await sweeps()).finished).toBeGreaterThanOrEqual(held + 3);
    } finally {
      await seamed.close();
    }
  }, 30_000);

  it("keeps its test seams shut unless asked", async () => {
    expect((await fetch(`${dev?.url ?? ""}/dev/sweeps`)).status).not.toBe(200);
  });
});
