// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import {
  browserPushHost,
  disablePush,
  enablePush,
  gameFromHash,
  keyBytes,
  onOpenGame,
  pushState,
  refreshPush,
  type BrowserSubscription,
  type PushHost,
  type PushSender
} from "../../main/pwa/push";

const KEY = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";

interface Options {
  existing?: boolean;
  heldKey?: ArrayBuffer | null;
  ios?: boolean;
  json?: unknown;
  permission?: "default" | "denied" | "granted";
  answer?: "default" | "denied" | "granted";
  registration?: boolean;
  standalone?: boolean;
  support?: boolean;
  throws?: boolean;
}

function fake(options: Options = {}) {
  const request = vi.fn(() => Promise.resolve(options.answer ?? "granted"));
  const unsubscribe = vi.fn(() => Promise.resolve(true));
  const made: BrowserSubscription = {
    endpoint: "https://fcm.googleapis.com/x",
    ...(options.heldKey === undefined ? {} : { options: { applicationServerKey: options.heldKey } }),
    toJSON: () => options.json ?? { endpoint: "https://fcm.googleapis.com/x", keys: { auth: "A", p256dh: "P" } },
    unsubscribe
  };
  const subscribe = vi.fn(() => Promise.resolve(made));
  const host: PushHost = {
    ios: options.ios ?? false,
    ...(options.support === false
      ? {}
      : { notification: { permission: options.permission ?? "default", requestPermission: request } }),
    pushManager: options.support !== false,
    ...(options.support === false
      ? {}
      : {
          serviceWorker: {
            getRegistration: () =>
              options.throws === true
                ? Promise.reject(new Error("no"))
                : Promise.resolve(
                    options.registration === false
                      ? undefined
                      : {
                          pushManager: {
                            getSubscription: () => Promise.resolve(options.existing === true ? made : null),
                            subscribe
                          }
                        }
                  )
          }
        }),
    standalone: options.standalone ?? false
  };
  const sender: PushSender = { create: vi.fn(() => Promise.resolve()), remove: vi.fn(() => Promise.resolve()) };
  return { host, request, sender, subscribe, unsubscribe };
}

describe("push state", () => {
  it.each<[string, Options, string]>([
    ["unsupported", { support: false }, "unsupported"],
    ["with no worker registered", { registration: false }, "unsupported"],
    ["when the worker lookup fails", { throws: true }, "unsupported"],
    ["not yet asked", {}, "default"],
    ["blocked", { permission: "denied" }, "denied"],
    ["allowed", { permission: "granted" }, "granted"],
    ["subscribed", { existing: true, permission: "granted" }, "subscribed"],
    ["on iPhone in the browser", { ios: true }, "install-first"],
    ["on iPhone installed", { ios: true, standalone: true }, "default"]
  ])("is %s", async (_name, options, state) => {
    expect(await pushState(fake(options).host, KEY)).toBe(state);
  });

  it("is unsupported when the deploy has no key, and reading never asks", async () => {
    const f = fake();
    expect(await pushState(f.host, "")).toBe("unsupported");
    await pushState(f.host, KEY);
    expect(f.request).not.toHaveBeenCalled();
  });
});

describe("enabling", () => {
  it("asks, subscribes with the deploy's key and tells the server", async () => {
    const f = fake();
    expect(await enablePush(f.host, f.sender, KEY)).toEqual({ ok: true });
    expect(f.request).toHaveBeenCalledTimes(1);
    expect(f.subscribe).toHaveBeenCalledWith({ applicationServerKey: keyBytes(KEY), userVisibleOnly: true });
    expect(f.sender.create).toHaveBeenCalledWith({
      endpoint: "https://fcm.googleapis.com/x",
      keys: { auth: "A", p256dh: "P" }
    });
    expect(keyBytes(KEY)).toHaveLength(65);
  });

  it("does not ask again once allowed, and reuses a subscription it already has", async () => {
    const f = fake({ existing: true, permission: "granted" });
    expect(await enablePush(f.host, f.sender, KEY)).toEqual({ ok: true });
    expect(f.request).not.toHaveBeenCalled();
    expect(f.subscribe).not.toHaveBeenCalled();
  });

  it("stops where it must: a no, a dismissal, iPhone in the browser, no support", async () => {
    const no = fake({ answer: "denied" });
    expect(await enablePush(no.host, no.sender, KEY)).toEqual({ ok: false, reason: "denied" });
    const later = fake({ answer: "default" });
    expect(await enablePush(later.host, later.sender, KEY)).toEqual({ ok: false, reason: "dismissed" });
    const blocked = fake({ permission: "denied" });
    expect(await enablePush(blocked.host, blocked.sender, KEY)).toEqual({ ok: false, reason: "denied" });
    expect(blocked.request).not.toHaveBeenCalled();
    const ios = fake({ ios: true });
    expect(await enablePush(ios.host, ios.sender, KEY)).toEqual({ ok: false, reason: "install-first" });
    expect(ios.request).not.toHaveBeenCalled();
    const none = fake({ support: false });
    expect(await enablePush(none.host, none.sender, KEY)).toEqual({ ok: false, reason: "unsupported" });
    for (const f of [no, later, blocked, ios, none]) expect(f.sender.create).not.toHaveBeenCalled();
  });

  it("drops the browser subscription when the server refuses or the subscription is unusable", async () => {
    const refused = fake();
    vi.mocked(refused.sender.create).mockRejectedValueOnce(new Error("409"));
    expect(await enablePush(refused.host, refused.sender, KEY)).toEqual({ ok: false, reason: "failed" });
    expect(refused.unsubscribe).toHaveBeenCalled();
    const kept = fake({ existing: true, permission: "granted" });
    vi.mocked(kept.sender.create).mockRejectedValueOnce(new Error("409"));
    expect(await enablePush(kept.host, kept.sender, KEY)).toEqual({ ok: false, reason: "failed" });
    expect(kept.unsubscribe).not.toHaveBeenCalled();
    const bare = fake({ json: { endpoint: "https://fcm.googleapis.com/x" } });
    expect(await enablePush(bare.host, bare.sender, KEY)).toEqual({ ok: false, reason: "failed" });
    expect(bare.unsubscribe).toHaveBeenCalled();
    const broken = fake();
    broken.request.mockRejectedValueOnce(new Error("x"));
    expect(await enablePush(broken.host, broken.sender, KEY)).toEqual({ ok: false, reason: "failed" });
  });

  it("reports no registration at subscribe time as unsupported", async () => {
    const f = fake();
    let first = true;
    const original = f.host.serviceWorker!.getRegistration;
    (f.host.serviceWorker as { getRegistration: () => ReturnType<typeof original> }).getRegistration = () => {
      const r = first ? original() : Promise.resolve(undefined);
      first = false;
      return r;
    };
    expect(await enablePush(f.host, f.sender, KEY)).toEqual({ ok: false, reason: "unsupported" });
  });
});

describe("disabling", () => {
  it("tells the server, then the browser", async () => {
    const f = fake({ existing: true, permission: "granted" });
    expect(await disablePush(f.host, f.sender)).toBe(true);
    expect(f.sender.remove).toHaveBeenCalledWith("https://fcm.googleapis.com/x");
    expect(f.unsubscribe).toHaveBeenCalled();
  });

  it("is done when there is nothing, and stays subscribed when the server call fails", async () => {
    const none = fake();
    expect(await disablePush(none.host, none.sender)).toBe(true);
    expect(none.sender.remove).not.toHaveBeenCalled();
    const f = fake({ existing: true, permission: "granted" });
    vi.mocked(f.sender.remove).mockRejectedValueOnce(new Error("503"));
    expect(await disablePush(f.host, f.sender)).toBe(false);
    expect(f.unsubscribe).not.toHaveBeenCalled();
  });
});

describe("opening a game from a notification", () => {
  it("reads the game from the hash, and only a plain id", () => {
    expect(gameFromHash("#game=g-1_A")).toBe("g-1_A");
    expect(gameFromHash("#game=")).toBeUndefined();
    expect(gameFromHash("#game=../x")).toBeUndefined();
    expect(gameFromHash("#other")).toBeUndefined();
  });

  it("listens for the worker's message and stops listening", () => {
    const listeners = new Set<(event: MessageEvent) => void>();
    const target = {
      addEventListener: (_t: string, l: (event: MessageEvent) => void) => listeners.add(l),
      removeEventListener: (_t: string, l: (event: MessageEvent) => void) => listeners.delete(l)
    };
    const open = vi.fn();
    const stop = onOpenGame(open, target as never);
    const send = (data: unknown): void => {
      for (const l of listeners) l({ data } as MessageEvent);
    };
    send({ gameId: "g-1", type: "open-game" });
    send({ gameId: "../x", type: "open-game" });
    send({ gameId: 3, type: "open-game" });
    send({ gameId: "g-2", type: "other" });
    send(null);
    expect(open.mock.calls).toEqual([["g-1"]]);
    stop();
    expect(listeners.size).toBe(0);
  });

  it("reads the real browser, which here has no push", () => {
    const host = browserPushHost();
    expect(host.ios).toBe(false);
    expect(host.pushManager).toBe(false);
  });
});

describe("the key a subscription was made with", () => {
  const other = new Uint8Array(65).fill(7).buffer;
  const same = keyBytes(KEY).buffer;

  it("is reused when it matches or the browser does not say, and replaced when it differs", async () => {
    for (const heldKey of [same, null, undefined]) {
      const f = fake({ existing: true, heldKey: heldKey as ArrayBuffer | null, permission: "granted" });
      expect(await enablePush(f.host, f.sender, KEY)).toEqual({ ok: true });
      expect(f.subscribe).not.toHaveBeenCalled();
    }
    const f = fake({ existing: true, heldKey: other, permission: "granted" });
    expect(await enablePush(f.host, f.sender, KEY)).toEqual({ ok: true });
    expect(f.unsubscribe).toHaveBeenCalledTimes(1);
    expect(f.subscribe).toHaveBeenCalledTimes(1);
    const short = fake({ existing: true, heldKey: new Uint8Array(3).buffer, permission: "granted" });
    await enablePush(short.host, short.sender, KEY);
    expect(short.subscribe).toHaveBeenCalledTimes(1);
  });
});

describe("refreshing on app load", () => {
  it("sends the current subscription again, and never asks", async () => {
    const f = fake({ existing: true, permission: "granted" });
    expect(await refreshPush(f.host, f.sender, KEY)).toBe(true);
    expect(f.sender.create).toHaveBeenCalledWith({
      endpoint: "https://fcm.googleapis.com/x",
      keys: { auth: "A", p256dh: "P" }
    });
    expect(f.request).not.toHaveBeenCalled();
  });

  it("does nothing unless the device is already subscribed", async () => {
    for (const options of [
      {},
      { permission: "granted" as const },
      { permission: "denied" as const },
      { ios: true },
      { support: false }
    ]) {
      const f = fake(options);
      expect(await refreshPush(f.host, f.sender, KEY)).toBe(false);
      expect(f.sender.create).not.toHaveBeenCalled();
      expect(f.request).not.toHaveBeenCalled();
    }
  });

  it("makes a new subscription when the deploy's key changed, without asking", async () => {
    const f = fake({ existing: true, heldKey: new Uint8Array(65).buffer, permission: "granted" });
    expect(await refreshPush(f.host, f.sender, KEY)).toBe(true);
    expect(f.unsubscribe).toHaveBeenCalledTimes(1);
    expect(f.subscribe).toHaveBeenCalledTimes(1);
    expect(f.request).not.toHaveBeenCalled();
  });

  it("reports false for an unusable subscription or a server that says no", async () => {
    const bare = fake({ existing: true, json: { endpoint: "https://fcm.googleapis.com/x" }, permission: "granted" });
    expect(await refreshPush(bare.host, bare.sender, KEY)).toBe(false);
    const down = fake({ existing: true, permission: "granted" });
    vi.mocked(down.sender.create).mockRejectedValueOnce(new Error("503"));
    expect(await refreshPush(down.host, down.sender, KEY)).toBe(false);
    const gone = fake({ existing: true, permission: "granted" });
    let first = true;
    const original = gone.host.serviceWorker!.getRegistration;
    (gone.host.serviceWorker as { getRegistration: () => ReturnType<typeof original> }).getRegistration = () => {
      const r = first ? original() : Promise.resolve(undefined);
      first = false;
      return r;
    };
    expect(await refreshPush(gone.host, gone.sender, KEY)).toBe(false);
  });
});

describe("signing out", () => {
  it("drops the browser's subscription even when the server cannot be told", async () => {
    const f = fake({ existing: true, permission: "granted" });
    vi.mocked(f.sender.remove).mockRejectedValueOnce(new Error("offline"));
    expect(await disablePush(f.host, f.sender, { always: true })).toBe(false);
    expect(f.unsubscribe).toHaveBeenCalledTimes(1);
    const ok = fake({ existing: true, permission: "granted" });
    expect(await disablePush(ok.host, ok.sender, { always: true })).toBe(true);
  });
});
