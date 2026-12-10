import { GoneException } from "@aws-sdk/client-apigatewaymanagementapi";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Log } from "../../../server/app/ports";
import { createSocketApp } from "../../../server/app/socket";
import { cloud, socketAdapter, type SocketEvent } from "../../../server/platform/cloud";
import { gatewayPost, gatewayPoster } from "../../../server/platform/cloud/gateway";
import { people } from "../http/harness";
import { socketHarness } from "./support";

const sent = (command: unknown): { ConnectionId: string; Data: Buffer } =>
  (command as { input: { ConnectionId: string; Data: Buffer } }).input;

describe("PostToConnection", () => {
  it("sends the frame as bytes to the connection", async () => {
    const calls: { ConnectionId: string; Data: Buffer }[] = [];
    const post = gatewayPost("https://x/stage", {
      send: (command: unknown) => {
        calls.push(sent(command));
        return Promise.resolve({});
      }
    });
    expect(await post("c1", '{"a":1}')).toBe("ok");
    expect(calls[0]?.ConnectionId).toBe("c1");
    expect(calls[0]?.Data.toString()).toBe('{"a":1}');
  });

  it("treats a 410 as gone, in either form, and rethrows anything else", async () => {
    const gone = gatewayPost("https://x/s", {
      send: () => Promise.reject(new GoneException({ $metadata: {}, message: "gone" }))
    });
    expect(await gone("c", "x")).toBe("gone");
    const status = gatewayPost("https://x/s", {
      send: () => Promise.reject(Object.assign(new Error("x"), { $metadata: { httpStatusCode: 410 } }))
    });
    expect(await status("c", "x")).toBe("gone");
    const other = gatewayPost("https://x/s", {
      send: () => Promise.reject(Object.assign(new Error("throttled"), { $metadata: { httpStatusCode: 429 } }))
    });
    await expect(other("c", "x")).rejects.toThrow("throttled");
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
    const plain = gatewayPost("https://x/s", { send: () => Promise.reject(null) });
    await expect(plain("c", "x")).rejects.toBeNull();
  });

  it("builds a client for the endpoint when none is given", () => {
    expect(typeof gatewayPost("https://abc.execute-api.eu-west-1.amazonaws.com/dev")).toBe("function");
  });
});

describe("the gateway poster", () => {
  it("keeps one client per endpoint, and uses the stack's own endpoint unless the call names one", async () => {
    const made: string[] = [];
    const calls: string[] = [];
    const poster = gatewayPoster("https://own/s", (endpoint) => {
      made.push(endpoint);
      return (connectionId) => {
        calls.push(`${endpoint}:${connectionId}`);
        return Promise.resolve("ok");
      };
    });
    await poster.post("c1", "x");
    await poster.post("c2", "x");
    await poster.post("c3", "x", "https://other/t");
    await poster.post("c4", "x", "https://other/t");
    expect(made).toEqual(["https://own/s", "https://other/t"]);
    expect(calls).toEqual(["https://own/s:c1", "https://own/s:c2", "https://other/t:c3", "https://other/t:c4"]);
  });

  it("refuses a post with no endpoint to send it to", async () => {
    await expect(gatewayPoster(undefined).post("c", "x")).rejects.toThrow("No socket endpoint");
  });

  it("builds a real client for an endpoint it has not seen", async () => {
    // No network: the post fails, and that is all this checks (the default client is made for the endpoint).
    await expect(gatewayPoster("https://d.invalid/s").post("c", "x")).rejects.toBeDefined();
  });

  it("is only used for pushes when the stack names a socket endpoint", () => {
    const client = { send: () => Promise.resolve({}) } as never;
    const env = { STAGE: "test", TABLE_NAME: "t" };
    expect(cloud(env, { client }).settings.socketPush).toBe(false);
    expect(cloud({ ...env, SOCKET_ENDPOINT: "" }, { client }).settings.socketPush).toBe(false);
    expect(cloud({ ...env, SOCKET_ENDPOINT: "https://x/s" }, { client }).settings.socketPush).toBe(true);
  });
});

describe("the socket Lambda", () => {
  const event = (
    routeKey: string,
    extra: Partial<NonNullable<SocketEvent["requestContext"]>> = {},
    body?: string
  ): SocketEvent => ({ body: body ?? null, requestContext: { connectionId: "c1", routeKey, ...extra } });

  it("answers $connect, watches on $default with the authorizer's player, and forgets on $disconnect", async () => {
    const h = socketHarness();
    const run = socketAdapter(
      createSocketApp({
        clock: h.deps.now,
        log: h.deps.log as Log,
        settings: { stage: "test" },
        sockets: { post: h.deps.post },
        store: h.store
      })
    );
    await run(event("$connect", { authorizer: { principalId: people.ana } }));
    expect(h.logs.at(-1)).toMatchObject({ action: "Connect", outcome: "ok" });
    // No game: refused, but the Lambda itself answers 200.
    expect(
      await run(
        event("$default", { authorizer: { principalId: people.ana } }, JSON.stringify({ gameId: "g", type: "watch" }))
      )
    ).toEqual({ statusCode: 200 });
    expect(JSON.parse(h.frames.get("c1")?.[0] ?? "")).toEqual({ type: "refused" });
    expect(await run(event("$disconnect"))).toEqual({ statusCode: 200 });
    expect(h.logs.at(-1)).toMatchObject({ action: "Disconnect", outcome: "ok" });
  });

  it("refuses a message with no authorizer identity, and an event with no connection", async () => {
    const h = socketHarness();
    const run = socketAdapter(
      createSocketApp({
        clock: h.deps.now,
        log: h.deps.log as Log,
        settings: { stage: "test" },
        sockets: { post: h.deps.post },
        store: h.store
      })
    );
    expect(await run(event("$default"))).toEqual({ statusCode: 403 });
    expect(h.logs.at(-1)).toMatchObject({ action: "Message", outcome: "no-identity" });
    expect(await run(event("$default", { authorizer: { principalId: "" } }))).toEqual({ statusCode: 403 });
    expect(await run(event("$default", { authorizer: { principalId: 5 } }))).toEqual({ statusCode: 403 });
    expect(await run({})).toEqual({ statusCode: 400 });
    expect(await run({ requestContext: { connectionId: "" } })).toEqual({ statusCode: 400 });
    expect(await run({ requestContext: { connectionId: "c", routeKey: undefined as never } })).toEqual({
      statusCode: 403
    });
    expect(h.frames.size).toBe(0);
  });

  it("uses a post bound to the event's own API and stage", async () => {
    const h = socketHarness();
    const seen: (string | undefined)[] = [];
    const run = socketAdapter(
      createSocketApp({
        clock: h.deps.now,
        log: h.deps.log as Log,
        settings: { stage: "test" },
        sockets: {
          post: (id, data, via) => {
            seen.push(via);
            return h.deps.post(id, data);
          }
        },
        store: h.store
      })
    );
    await run(event("$default", { authorizer: { principalId: people.ana }, domainName: "d", stage: "s" }, "junk"));
    expect(seen).toEqual(["https://d/s"]);
  });
});

describe("the Lambda entry points", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("the socket entry answers a $connect without touching AWS", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    vi.stubEnv("STAGE", "test");
    vi.stubEnv("TABLE_NAME", "table-for-test");
    const { handler: lambdaHandler } = await import("../../../server/lambda/socket");
    expect(await lambdaHandler({ requestContext: { connectionId: "c", routeKey: "$connect" } })).toEqual({
      statusCode: 200
    });
    // A second call reuses the handler; a message posts to the endpoint named by the event (no network: the store call fails first and is only logged).
    expect(
      await lambdaHandler({
        requestContext: {
          connectionId: "c",
          domainName: "d.invalid",
          routeKey: "$default",
          stage: "s",
          authorizer: { principalId: "p" }
        },
        body: "junk"
      })
    ).toEqual({ statusCode: 200 });
    expect(
      await lambdaHandler({
        requestContext: {
          connectionId: "c",
          domainName: "d.invalid",
          routeKey: "$default",
          stage: "s",
          authorizer: { principalId: "p" }
        },
        body: "junk"
      })
    ).toEqual({ statusCode: 200 });
    log.mockRestore();
  });

  it("the authorizer entry refuses a missing token and logs one line without it", async () => {
    vi.stubEnv("STAGE", "test");
    vi.stubEnv("AWS_REGION", "eu-west-1");
    vi.stubEnv("USER_POOL_ID", "pool");
    vi.stubEnv("CLIENT_ID", "client");
    vi.resetModules();
    const { handler: authorizerHandler } = await import("../../../server/lambda/authorizer");
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    await expect(authorizerHandler({ methodArn: "arn", queryStringParameters: { token: "a.b.c" } })).rejects.toThrow(
      "Unauthorized"
    );
    await expect(authorizerHandler({ methodArn: "arn" })).rejects.toThrow("Unauthorized");
    expect(log).toHaveBeenCalledTimes(2);
    expect(String(log.mock.calls[0]?.[0])).not.toContain("a.b.c");
    log.mockRestore();
  });
});
