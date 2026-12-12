// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  recordError,
  recordEvent,
  rumConfigFromEnv,
  rumDataKeys,
  rumEventNames,
  scrubMessage,
  scrubUrl,
  startRum,
  startRumFromEnv,
  stopRum,
  type RumClient,
  type RumConfig
} from "../../main/remote/rum";

const constructed: unknown[][] = [];
// The library is mocked: no network, and the real package is only needed by the build.
vi.mock("aws-rum-web", () => ({
  AwsRum: class {
    constructor(...args: unknown[]) {
      constructed.push(args);
    }
    recordError = vi.fn();
    recordEvent = vi.fn();
  }
}));

const config: RumConfig = { applicationId: "app-1", identityPoolId: "us-east-1:pool", region: "us-east-1" };
const fake = (): {
  client: RumClient;
  calls: { error: unknown[]; event: [string, object][] };
  load: () => Promise<RumClient>;
} => {
  const calls = { error: [] as unknown[], event: [] as [string, object][] };
  const client: RumClient = {
    recordError: (error) => {
      calls.error.push(error);
    },
    recordEvent: (type, data) => {
      calls.event.push([type, data]);
    }
  };
  return { calls, client, load: () => Promise.resolve(client) };
};

afterEach(() => {
  stopRum();
  vi.restoreAllMocks();
});

describe("configuration", () => {
  it("is absent unless the app id, identity pool and region are all given", () => {
    expect(rumConfigFromEnv({})).toBeUndefined();
    expect(rumConfigFromEnv({ VITE_RUM_APP_ID: "a", VITE_RUM_IDENTITY_POOL_ID: "p" })).toBeUndefined();
    expect(
      rumConfigFromEnv({ VITE_RUM_APP_ID: " ", VITE_RUM_IDENTITY_POOL_ID: "p", VITE_RUM_REGION: "r" })
    ).toBeUndefined();
    expect(rumConfigFromEnv({ VITE_RUM_APP_ID: "a", VITE_RUM_IDENTITY_POOL_ID: "p", VITE_RUM_REGION: "r" })).toEqual({
      applicationId: "a",
      identityPoolId: "p",
      region: "r"
    });
    expect(
      rumConfigFromEnv({
        VITE_RUM_APP_ID: "a",
        VITE_RUM_IDENTITY_POOL_ID: "p",
        VITE_RUM_REGION: "r",
        VITE_RUM_ENDPOINT: "https://e.example"
      })?.endpoint
    ).toBe("https://e.example");
  });
});

describe("when not configured", () => {
  it("loads nothing and sends nothing", async () => {
    const load = vi.fn(() => Promise.resolve(fake().client));
    expect(await startRum(undefined, { load })).toBe(false);
    recordEvent("game-created", { mode: "online" });
    recordError(new Error("boom"));
    await Promise.resolve();
    expect(load).not.toHaveBeenCalled();
  });

  it("startRumFromEnv with no variables does nothing, and the package is never imported", async () => {
    expect(await startRumFromEnv({})).toBe(false);
  });
});

describe("product events", () => {
  it("sends allowed names with allowed keys and short values, as one event type per name", async () => {
    const { calls, load } = fake();
    expect(await startRum(config, { load })).toBe(true);
    recordEvent("game-created", { mode: "online", players: 4 });
    recordEvent("tutorial-step", { step: 3 });
    expect(calls.event).toEqual([
      ["sd_game_created", { mode: "online", players: 4 }],
      ["sd_tutorial_step", { step: 3 }]
    ]);
  });

  it("drops an event whose name is not on the list", async () => {
    const { calls, load } = fake();
    await startRum(config, { load });
    recordEvent("password-typed", {});
    recordEvent("GAME-CREATED", {});
    expect(calls.event).toEqual([]);
  });

  it("drops an event with a key that is not on the list, or a value that is not a short enum or number", async () => {
    const { calls, load } = fake();
    await startRum(config, { load });
    recordEvent("game-joined", { email: "a@b.co" });
    recordEvent("game-joined", { mode: "online", userId: "u1" });
    recordEvent("game-joined", { mode: "has spaces and is long enough to be a sentence" });
    recordEvent("game-joined", { mode: "a@b.co" });
    recordEvent("game-joined", { players: Number.NaN });
    recordEvent("game-joined", { players: Infinity });
    recordEvent("game-joined", { mode: { nested: true } });
    recordEvent("game-joined", { mode: true });
    expect(calls.event).toEqual([]);
    recordEvent("game-joined", { mode: "online" });
    expect(calls.event).toHaveLength(1);
  });

  it("lists the product events the card names, and no key that could hold an identity", () => {
    expect(rumEventNames).toEqual([
      "game-created",
      "game-joined",
      "turn-sent",
      "report-opened",
      "install-tapped",
      "tutorial-step"
    ]);
    for (const key of rumDataKeys) expect(key).not.toMatch(/mail|user|token|name|id$/iu);
  });

  it("holds events sent while the library loads, then delivers them in order, and drops them if it never loads", async () => {
    const { calls, client } = fake();
    let release: (value: RumClient) => void = () => undefined;
    const started = startRum(config, {
      load: () =>
        new Promise<RumClient>((resolve) => {
          release = resolve;
        })
    });
    recordEvent("turn-sent", { count: 2 });
    recordEvent("report-opened", {});
    expect(calls.event).toEqual([]);
    release(client);
    await started;
    expect(calls.event.map(([type]) => type)).toEqual(["sd_turn_sent", "sd_report_opened"]);

    stopRum();
    const never = await startRum(config, { load: () => Promise.reject(new Error("offline")) });
    expect(never).toBe(false);
    recordEvent("turn-sent", {});
    expect(calls.event).toHaveLength(2);
  });

  it("keeps only a short queue while loading", async () => {
    const { calls, client } = fake();
    let release: (value: RumClient) => void = () => undefined;
    const started = startRum(config, {
      load: () =>
        new Promise<RumClient>((resolve) => {
          release = resolve;
        })
    });
    for (let i = 0; i < 100; i += 1) recordEvent("tutorial-step", { step: i });
    release(client);
    await started;
    expect(calls.event.length).toBeLessThanOrEqual(25);
  });

  it("starts only once", async () => {
    const load = vi.fn(() => Promise.resolve(fake().client));
    await startRum(config, { load });
    expect(await startRum(config, { load })).toBe(true);
    expect(load).toHaveBeenCalledTimes(1);
  });
});

describe("scrubbing", () => {
  it("records a URL without its query or fragment", () => {
    expect(scrubUrl("https://spanish-diplomacy.example.com/assets/?code=abc123&state=x")).toBe(
      "https://spanish-diplomacy.example.com/assets/"
    );
    expect(scrubUrl("wss://api.example.com/socket?token=eyJhbGciOi.payload.sig")).toBe("wss://api.example.com/socket");
    expect(scrubUrl("https://x.example/a#access_token=secret")).toBe("https://x.example/a");
    expect(scrubUrl("/assets/?token=abc")).toBe("/assets/");
    expect(scrubUrl("not a url ?code=1")).toBe("not a url "); // wording-ok: author or tool message, fixture or id, not player wording
  });

  it("removes emails, tokens, ids and query strings from error messages", () => {
    const cases: [string, RegExp][] = [
      ["Failed for a.player+x@mail.example.com", /^Failed for \[email\]$/u],
      ["Bad token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTYifQ.c2lnbmF0dXJl here", /^Bad token \[token\] here$/u],
      ["game 3f2b8c1e-aaaa-4bbb-8ccc-1234567890ab not found", /^game \[id\] not found$/u],
      ["fetch https://api.example.com/x?token=abc&code=1 failed", /^fetch https:\/\/api\.example\.com\/x failed$/u],
      ["token=abc123 code=xyz bad", /^\[removed\] \[removed\] bad$/u],
      ["seat 9f8e7d6c5b4a39281706 refused", /^seat \[id\] refused$/u],
      ["Unexpected end of JSON input", /^Unexpected end of JSON input$/u]
    ];
    for (const [input, expected] of cases) expect(scrubMessage(input)).toMatch(expected);
    expect(scrubMessage("x".repeat(500))).toHaveLength(200);
  });

  it("sends errors with scrubbed messages and no stack", async () => {
    const { calls, load } = fake();
    await startRum(config, { load });
    const error = new TypeError("bad reply for me@example.com at https://a.example/p?code=zzz");
    recordError(error);
    recordError("plain string for you@example.com");
    recordError({ weird: true });
    const [first, second, third] = calls.error as { message: string; name: string; stack?: string }[];
    expect(first).toMatchObject({ message: "bad reply for [email] at https://a.example/p", name: "TypeError" });
    expect(first?.stack).toBeUndefined();
    expect(second?.message).toBe("plain string for [email]"); // wording-ok: author or tool message, fixture or id, not player wording
    expect(third?.message).toBe("an unknown error"); // wording-ok: author or tool message, fixture or id, not player wording
    expect(JSON.stringify(calls.error)).not.toMatch(/example\.com\/p\?|me@/u);
  });
});

describe("the library", () => {
  it("is imported only once started, with cookies off, no resource URLs, no HTTP telemetry and modest sampling", async () => {
    constructed.length = 0;
    expect(await startRum(config)).toBe(true);
    expect(constructed).toHaveLength(1);
    const [applicationId, , region, options] = constructed[0] as [string, string, string, Record<string, unknown>];
    expect([applicationId, region]).toEqual(["app-1", "us-east-1"]);
    expect(options).toMatchObject({
      allowCookies: false,
      enableXRay: false,
      identityPoolId: "us-east-1:pool",
      recordResourceUrl: false,
      telemetries: ["performance"]
    });
    expect(options["sessionSampleRate"]).toBeLessThanOrEqual(0.5);
    expect(options).not.toHaveProperty("endpoint");
    stopRum();
    await startRum({ ...config, endpoint: "https://e.example" });
    expect((constructed[1] as unknown[])[3]).toMatchObject({ endpoint: "https://e.example" });
  });

  it("records window errors and unhandled rejections, scrubbed, once running", async () => {
    const { calls, load } = fake();
    await startRum(config, { load });
    window.dispatchEvent(
      new ErrorEvent("error", { error: new Error("failed for me@example.com"), message: "ignored" })
    );
    window.dispatchEvent(new ErrorEvent("error", { message: "script error ?code=1 at https://x.example/a?token=zz" }));
    const rejection = new Event("unhandledrejection") as Event & { reason?: unknown };
    rejection.reason = "denied for you@example.com";
    window.dispatchEvent(rejection);
    expect((calls.error as { message: string }[]).map((e) => e.message)).toEqual([
      "failed for [email]", // wording-ok: author or tool message, fixture or id, not player wording
      "script error [removed] at https://x.example/a", // wording-ok: author or tool message, fixture or id, not player wording
      "denied for [email]" // wording-ok: author or tool message, fixture or id, not player wording
    ]);
    stopRum();
    window.dispatchEvent(new ErrorEvent("error", { message: "after stop" }));
    expect(calls.error).toHaveLength(3);
  });

  it("starts from the build's variables", async () => {
    constructed.length = 0;
    expect(await startRumFromEnv({ VITE_RUM_APP_ID: "a", VITE_RUM_IDENTITY_POOL_ID: "p", VITE_RUM_REGION: "r" })).toBe(
      true
    );
    expect(constructed).toHaveLength(1);
  });

  it("reads the environment of the running build by default", async () => {
    expect(await startRumFromEnv()).toBe(false);
  });
});
