import { describe, expect, it, vi } from "vitest";
import type { GameId, PlayerId } from "../../main/game/types";
import { cloud, cloudAuthorizer, cloudSocket } from "../../server/platform/cloud";
import { documentClient } from "../../server/platform/cloud/client";
import { lazyPort } from "../../server/platform/cloud/lazy";
import { secretsManager } from "../../server/platform/cloud/secrets";
import { createSocketHub, devTokens, fetchPushSender, local } from "../../server/platform/local";

describe("lazyPort", () => {
  it("builds the adapter at the first call, once, and passes the arguments and the answer through", async () => {
    const load = vi.fn(() => Promise.resolve({ add: (a: number, b: number) => Promise.resolve(a + b) }));
    const port = lazyPort(load);
    expect(load).not.toHaveBeenCalled();
    expect(await Promise.all([port.add(1, 2), port.add(3, 4)])).toEqual([3, 7]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("tries again after a failed load, and is not mistaken for a promise", async () => {
    let calls = 0;
    const port = lazyPort(() => {
      calls += 1;
      return calls === 1
        ? Promise.reject(new Error("no module"))
        : Promise.resolve({ ok: () => Promise.resolve("fine") });
    });
    await expect(port.ok()).rejects.toThrow("no module");
    expect(await port.ok()).toBe("fine");
    expect((port as { then?: unknown }).then).toBeUndefined();
    await expect(Promise.resolve(port)).resolves.toBe(port);
  });
});

describe("the cloud platform", () => {
  const sent: string[] = [];
  const client = {
    send: (command: { constructor: { name: string } }) => {
      sent.push(command.constructor.name);
      return Promise.resolve({});
    }
  } as never;

  it("reaches DynamoDB through one client, only when a port is used", async () => {
    const platform = cloud({ STAGE: "dev", TABLE_NAME: "t" }, { client });
    expect(sent).toEqual([]);
    expect(await platform.store.loadGame("g" as GameId, { now: 1, turns: "none" })).toBeUndefined();
    expect(await platform.push.list("p" as PlayerId)).toEqual([]);
    expect(sent).toEqual(["GetCommand", "QueryCommand"]);
  });

  it("builds the document client and the secrets reader without a network", async () => {
    expect(typeof documentClient().send).toBe("function");
    const secrets = secretsManager({ send: () => Promise.resolve({ SecretString: "key" }) });
    expect(await secrets.read("id")).toBe("key");
    await expect(secretsManager({ send: () => Promise.resolve({ SecretString: "" }) }).read("id")).rejects.toThrow(
      "empty"
    );
    await expect(secretsManager({ send: () => Promise.resolve({}) }).read("id")).rejects.toThrow("empty");
  });

  it("sends a push as a POST with the body as bytes", async () => {
    const fetched = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 201 }));
    const platform = cloud({ STAGE: "dev", TABLE_NAME: "t" }, { client });
    const answer = await platform.pushSender("https://fcm.googleapis.com/x", {
      body: Buffer.from("abc"),
      headers: {},
      method: "POST",
      redirect: "manual",
      signal: new AbortController().signal
    });
    expect(answer.status).toBe(201);
    expect(fetched.mock.calls[0]?.[1]?.body).toBeInstanceOf(Uint8Array);
    fetched.mockRestore();
  });

  it("verifies socket tokens against the pool named in the environment, and refuses a token that is not one", async () => {
    const platform = cloudAuthorizer({ AWS_REGION: "eu-west-1", CLIENT_ID: "c", STAGE: "dev", USER_POOL_ID: "p" });
    expect(await platform.tokens.verify("not.a.token")).toBeUndefined();
    // And never the local sign-in.
    expect(await platform.tokens.verify("Dev ana")).toBeUndefined();
    expect(await platform.tokens.verify("ana")).toBeUndefined();
  });

  it("gives each Lambda only the settings it needs, and fails at cold start without them", async () => {
    expect(() => cloudAuthorizer({ AWS_REGION: "eu-west-1", STAGE: "dev", USER_POOL_ID: "p" })).toThrow("CLIENT_ID");
    expect(() => cloudAuthorizer({ CLIENT_ID: "c", STAGE: "dev", USER_POOL_ID: "p" })).toThrow("AWS_REGION");
    expect(() => cloudSocket({ STAGE: "dev" })).toThrow("TABLE_NAME");
    expect(cloudSocket({ STAGE: "dev", TABLE_NAME: "t" }, { client }).settings).toEqual({ stage: "dev" });
    // The game Lambdas take no socket tokens: the gateway's authorizer does.
    expect(await cloud({ STAGE: "dev", TABLE_NAME: "t" }, { client }).tokens.verify("Dev ana")).toBeUndefined();
  });
});

describe("the local platform", () => {
  it("signs developers in as dev-<name>, with or without the scheme, and nobody else", async () => {
    expect(await devTokens.verify("Dev ana")).toBe("dev-ana");
    expect(await devTokens.verify("ana")).toBe("dev-ana");
    expect(await devTokens.verify("a.b-c_9")).toBe("dev-a.b-c_9");
    expect(await devTokens.verify("not.a.token")).toBeUndefined();
    for (const bad of ["", "Dev ", "Dev  ana", "Bearer ana", "-ana", "a b", "x".repeat(65), "Dev ana\n"])
      expect(await devTokens.verify(bad)).toBeUndefined();
  });

  it("holds open connections in process: a post reaches them, and a closed or broken one is gone", async () => {
    const hub = createSocketHub();
    const got: string[] = [];
    hub.open("a", (data) => {
      got.push(data);
    });
    hub.open("broken", () => {
      throw new Error("socket closed");
    });
    expect(hub.size()).toBe(2);
    expect(await hub.post("a", "one")).toBe("ok");
    expect(await hub.post("broken", "two")).toBe("gone");
    expect(hub.size()).toBe(1);
    hub.close("a");
    expect(await hub.post("a", "three")).toBe("gone");
    expect(await hub.post("nobody", "x")).toBe("gone");
    expect(got).toEqual(["one"]);
  });

  it("records pushes instead of sending them, signs with a key of its own or the one given, and logs as JSON", async () => {
    const lines: string[] = [];
    const spy = vi.spyOn(console, "log").mockImplementation((line: string) => {
      lines.push(line);
    });
    const platform = local({ env: {} });
    platform.log({ action: "x" });
    expect(lines).toEqual(['{"action":"x"}']);
    spy.mockRestore();
    expect(
      (
        await platform.pushSender("https://fcm.googleapis.com/x", {
          body: Buffer.from("b"),
          headers: { a: "b" },
          method: "POST",
          redirect: "manual",
          signal: new AbortController().signal
        })
      ).status
    ).toBe(201);
    expect(platform.sent).toMatchObject([{ headers: { a: "b" }, url: "https://fcm.googleapis.com/x" }]);
    const mine = await platform.secrets.read("any");
    expect(mine).toMatch(/^[\w-]{43}$/u);
    expect(await platform.secrets.read("again")).toBe(mine);
    expect(await local({ env: { VAPID_PRIVATE_KEY: "given-key" } }).secrets.read("any")).toBe("given-key");
    expect(await local({ env: { VAPID_PRIVATE_KEY: "" } }).secrets.read("any")).toMatch(/^[\w-]{43}$/u);
    expect(platform.settings).toMatchObject({
      socketPush: true,
      stage: "dev-local",
      webPush: { subject: "https://spanish-diplomacy.invalid" }
    });
    expect(local({ env: { VAPID_SUBJECT: "mailto:a@b.c" }, stage: "s" }).settings).toMatchObject({
      stage: "s",
      webPush: { subject: "mailto:a@b.c" }
    });
    expect((await platform.entropy.generate(64)).length).toBe(64);
    expect(platform.clock()).toBeGreaterThan(0);
    expect(typeof fetchPushSender).toBe("function");
  });
});

describe("small guarantees", () => {
  it("lazyPort says which method is missing", async () => {
    const port = lazyPort(() => Promise.resolve({ here: () => Promise.resolve(1) })) as {
      here: () => Promise<number>;
      gone: () => Promise<number>;
    };
    await expect(port.gone()).rejects.toThrow('no method "gone"');
  });

  it("the cloud platform writes an error line to stderr and the rest to stdout", () => {
    const out = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const err = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const platform = cloud({ STAGE: "dev", TABLE_NAME: "t" }, { client: { send: () => Promise.resolve({}) } as never });
    platform.log({ a: 1 });
    platform.log({ b: 2 }, "error");
    local({ env: {} }).log({ c: 3 }, "error");
    expect(out.mock.calls).toEqual([['{"a":1}']]);
    expect(err.mock.calls).toEqual([['{"b":2}'], ['{"c":3}']]);
    out.mockRestore();
    err.mockRestore();
  });

  it("writes the lines at LOG_LEVEL and above (info by default, and for a level it does not know)", () => {
    const out = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const client = { send: () => Promise.resolve({}) } as never;
    cloud({ STAGE: "dev", TABLE_NAME: "t" }, { client }).log({ hidden: 1 }, "debug");
    cloud({ LOG_LEVEL: "debug", STAGE: "dev", TABLE_NAME: "t" }, { client }).log({ shown: 2 }, "debug");
    cloud({ LOG_LEVEL: "error", STAGE: "dev", TABLE_NAME: "t" }, { client }).log({ hidden: 3 });
    local({ env: { LOG_LEVEL: "debug" } }).log({ shown: 4 }, "debug");
    local({ env: { LOG_LEVEL: "loud" } }).log({ hidden: 5 }, "debug");
    cloud({ LOG_LEVEL: "warn", STAGE: "dev", TABLE_NAME: "t" }, { client }).log({ hidden: 6 });
    local({ env: { LOG_LEVEL: "warn" } }).log({ hidden: 7 });
    expect(out.mock.calls).toEqual([['{"shown":2}'], ['{"shown":4}']]);
    // A level it does not know is info, and it says so.
    out.mockClear();
    const loud = cloud({ LOG_LEVEL: "loud", STAGE: "dev", TABLE_NAME: "t" }, { client });
    loud.log({ hidden: 8 }, "debug");
    loud.log({ shown: 9 });
    expect(out.mock.calls.map(([line]) => JSON.parse(line as string) as unknown)).toEqual([
      expect.objectContaining({ outcome: "bad-log-level", value: "loud" }),
      { shown: 9 }
    ]);
    out.mockRestore();
  });

  it("the cloud platform leaves jobs to the table's stream; the local one runs them, and idles", async () => {
    const client = { send: () => Promise.resolve({}) } as never;
    const run = vi.fn(() => Promise.resolve());
    const work = { fail: vi.fn(() => Promise.resolve()), run };
    const job = { gameId: "g-1" as GameId, kind: "setup" as const };
    cloud({ STAGE: "dev", TABLE_NAME: "t" }, { client }).jobs.started(job, work);
    const platform = local({ env: {}, log: () => undefined });
    platform.jobs.started(job, work);
    await platform.idle();
    expect(run).toHaveBeenCalledTimes(1);
    const given = local({ env: {}, jobs: { started: () => undefined } });
    await given.idle();
  });
});
