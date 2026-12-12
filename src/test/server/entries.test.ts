import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp, type WorkerEvent } from "../../server/app";
import type { Job } from "../../server/store/port";
import type { LocalPlatform } from "../../server/platform/local";
import { local } from "../../server/platform/local";
import { fakeBrowser } from "./notify/support";

/**
 * The Lambda entry files add nothing. The same game is played twice on the same local ports: once
 * by calling the application directly, once through the real entry modules (`src/server/lambda`)
 * fed hand-built AWS events, with `cloud()` swapped for the local platform. Every reply, every
 * socket frame, every recorded push and every log line must be the same.
 */
let current: LocalPlatform | undefined;
vi.mock("../../server/platform/cloud", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../server/platform/cloud")>()),
  cloud: () => current
}));
vi.mock("../../server/platform/cloud/socket", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../server/platform/cloud/socket")>()),
  cloudAuthorizer: () => current,
  cloudSocket: () => current
}));

const noon = 1_800_000_000_000;

/** A fresh local platform: a still clock, entropy that is the same on every run, and every log line kept. */
function world(): { readonly held: Job[]; readonly logs: unknown[]; readonly platform: LocalPlatform } {
  const logs: unknown[] = [];
  // Jobs are held, and the test runs each through the worker (its Lambda entry, or the app), as the state machine would.
  const held: Job[] = [];
  let state = 0x2545f491;
  const next = (): number => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state;
  };
  const platform = local({
    clock: () => noon,
    entropy: { generate: (bytes) => Promise.resolve(Uint8Array.from({ length: bytes }, () => next() & 255)) },
    env: {},
    jobs: {
      started: (job) => {
        held.push(job);
      }
    },
    log: (line) => {
      logs.push(line);
    }
  });
  return { held, logs, platform };
}

interface Reply {
  readonly body: unknown;
  readonly status: number;
}
/** What a transport can do; the two drivers below differ only in how they reach the application. */
interface Driver {
  readonly authorize: (token: string) => Promise<string | undefined>;
  readonly connect: (connectionId: string) => Promise<void>;
  readonly http: (sub: string, action: string, body: unknown) => Promise<Reply>;
  readonly message: (connectionId: string, sub: string, data: string) => Promise<unknown>;
  readonly purge: () => Promise<number>;
  readonly sweep: () => Promise<unknown>;
  readonly work: (event: WorkerEvent) => Promise<unknown>;
}

const direct = (app: ReturnType<typeof createApp>): Driver => {
  // As a Lambda's first request says it is a cold start.
  let served = false;
  return {
    authorize: (token) => app.socket.authorize(token),
    connect: () => {
      app.socket.connect();
      return Promise.resolve();
    },
    http: (sub, action, body) => {
      const cold = !served;
      served = true;
      return app.http({ action, body: JSON.stringify(body), cold, method: "POST", sub });
    },
    message: async (connectionId, sub, data) =>
      (await app.socket.message({ connectionId, data, sub })) === "ok" ? 200 : 403,
    purge: async () => (await app.purge([])).failed.length,
    sweep: () => app.sweep({ source: "aws.events" }),
    work: (event) => app.work(event)
  };
};

/** The entry modules, as Lambda would load them, fed the events API Gateway and EventBridge send. */
async function viaEntries(): Promise<Driver> {
  vi.resetModules();
  const [http, socket, authorizer, turn, purge, worker] = await Promise.all([
    import("../../server/lambda/http"),
    import("../../server/lambda/socket"),
    import("../../server/lambda/authorizer"),
    import("../../server/lambda/turn"),
    import("../../server/lambda/purge"),
    import("../../server/lambda/worker")
  ]);
  const arn = "arn:aws:execute-api:eu-west-1:1:api/stage/$connect";
  return {
    authorize: async (token) => {
      try {
        return (await authorizer.handler({ methodArn: arn, queryStringParameters: { token } })).principalId;
      } catch {
        return undefined;
      }
    },
    connect: async (connectionId) => {
      await socket.handler({ requestContext: { connectionId, routeKey: "$connect" } });
    },
    http: async (sub, action, body) => {
      const result = await http.handler({
        body: JSON.stringify(body),
        rawPath: `/${action}`,
        requestContext: { authorizer: { jwt: { claims: { sub } } }, http: { method: "POST" } }
      });
      return { body: JSON.parse(result.body) as unknown, status: result.statusCode };
    },
    message: async (connectionId, sub, data) =>
      (
        await socket.handler({
          body: data,
          requestContext: {
            authorizer: { principalId: sub },
            connectionId,
            domainName: "d.invalid",
            routeKey: "$default",
            stage: "s"
          }
        })
      ).statusCode,
    purge: async () => (await purge.handler({ Records: [] })).batchItemFailures.length,
    sweep: () => turn.handler({ source: "aws.events" }),
    work: (event) => worker.handler(event)
  };
}

/** Create, join, start, both end the turn, the turn resolves, a watcher is told, the players' phones are notified. */
async function play(
  driver: Driver,
  { held, platform }: ReturnType<typeof world>
): Promise<{ readonly frames: string[]; readonly pushes: string[]; readonly replies: unknown[] }> {
  const replies: unknown[] = [];
  /** Every job asked for so far, through the worker, in order. */
  const work = async (): Promise<void> => {
    for (let job = held.shift(); job !== undefined; job = held.shift()) replies.push(await driver.work(job));
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const call = async (who: string, action: string, body: unknown): Promise<Record<string, any>> => {
    const reply = await driver.http(`dev-${who}`, action, body);
    replies.push({ action, ...reply });
    return reply.body as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const phones = {
    ana: fakeBrowser("fcm.googleapis.com", "ana"),
    bea: fakeBrowser("updates.push.services.mozilla.com", "bea")
  };
  for (const [who, phone] of Object.entries(phones))
    await call(who, "CreatePushSubscription", { endpoint: phone.endpoint, keys: phone.keys });
  const made = await call("ana", "CreateGame", { scenarioId: "spanish-civil-war-1936", timerMinutes: 0 });
  const { gameId, inviteCode } = made["game"] as { gameId: string; inviteCode: string };
  expect(made["status"]).toBe("SETTING_UP");
  await work();
  await call("bea", "AssociateSeat", { factionId: "north", gameId, inviteCode });
  await call("bea", "ReadySeat", { gameId, ready: true });
  await call("ana", "StartGame", { gameId });
  await work();

  // A watcher: the socket's own sign-in (the token is what the browser puts in the query string), then `watch`.
  const frames: string[] = [];
  const sub = await driver.authorize("ana");
  expect(sub).toBe("dev-ana");
  expect(await driver.authorize("not a token!")).toBeUndefined();
  platform.hub.open("watcher", (data) => {
    frames.push(data);
  });
  await driver.connect("watcher");
  replies.push(await driver.message("watcher", sub ?? "", JSON.stringify({ gameId, type: "watch" })));

  await call("ana", "StartSeat", { factionId: "republic", gameId, turnNumber: 1 });
  await call("bea", "StartSeat", { factionId: "north", gameId, turnNumber: 1 });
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
  await call("ana", "StopSeat", {
    factionId: "republic",
    gameId,
    revision: anaOrders["orders"].revision,
    turnNumber: 1
  });
  await call("bea", "StopSeat", { factionId: "north", gameId, revision: beaOrders["orders"].revision, turnNumber: 1 });
  await work();
  const shown = await call("ana", "GetGame", { gameId });
  expect(shown["game"]).toMatchObject({ turnNumber: 2 });
  // The clock's wake-up and the expiry stream have nothing to do, and say so the same way.
  replies.push(await driver.sweep(), await driver.purge());
  await call("ana", "Nope", {});
  return { frames, pushes: platform.sent.map((sent) => sent.url).sort(), replies };
}

afterEach(() => {
  current = undefined;
});

describe("the Lambda entries add nothing to the application", () => {
  it("play the same game, with the same replies, frames, pushes and log lines", async () => {
    const a = world();
    const direct_ = await play(direct(createApp(a.platform)), a);

    const b = world();
    current = b.platform;
    const entries = await play(await viaEntries(), b);

    // The game itself moved, the watcher was told, and both phones were notified.
    expect(direct_.frames.map((frame) => JSON.parse(frame) as unknown)).toContainEqual(
      expect.objectContaining({ kind: "turn-resolved", turnNumber: 2, type: "game-changed" })
    );
    expect(direct_.pushes).toHaveLength(2);
    expect(direct_.replies.length).toBeGreaterThan(15);

    expect(entries.replies).toEqual(direct_.replies);
    expect(entries.frames).toEqual(direct_.frames);
    expect(entries.pushes).toEqual(direct_.pushes);
    expect(b.logs).toEqual(a.logs);
  }, 60_000);
});
