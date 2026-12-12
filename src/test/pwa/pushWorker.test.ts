import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { killSwitchSource, PUSH_TEXT, workerSource } from "../../main/pwa/worker";

type Handler = (event: Record<string, unknown>) => void;
interface Shown {
  readonly options: Record<string, unknown>;
  readonly title: string;
}
interface FakeClient {
  focused: boolean;
  readonly messages: unknown[];
  readonly url: string;
  focus: () => Promise<void>;
  postMessage: (message: unknown) => void;
}

const client = (url: string): FakeClient => {
  const fake: FakeClient = {
    focus: () => {
      fake.focused = true;
      return Promise.resolve();
    },
    focused: false,
    messages: [],
    postMessage: (message) => {
      fake.messages.push(message);
    },
    url
  };
  return fake;
};

/** Runs the worker's push and click handlers against fake events. */
function run(source = workerSource({ shell: ["/"], version: "v", warm: [] }), windows: FakeClient[] = []) {
  const handlers = new Map<string, Handler>();
  const shown: Shown[] = [];
  const opened: string[] = [];
  const subscribed: unknown[] = [];
  let failSubscribe = false;
  const context = {
    Number,
    Object,
    String,
    URL,
    self: {
      addEventListener: (type: string, handler: Handler) => {
        handlers.set(type, handler);
      },
      clients: {
        claim: () => Promise.resolve(),
        matchAll: () => Promise.resolve(windows),
        openWindow: (url: string) => {
          opened.push(url);
          return Promise.resolve();
        }
      },
      location: { origin: "https://x.test" },
      registration: {
        pushManager: {
          subscribe: (options: unknown) => {
            subscribed.push(options);
            return failSubscribe ? Promise.reject(new Error("no")) : Promise.resolve({});
          }
        },
        showNotification: (title: string, options: Record<string, unknown>) => {
          shown.push({ options, title });
          return Promise.resolve();
        },
        unregister: () => Promise.resolve(true)
      }
    }
  };
  vm.runInNewContext(source, context);
  const push = async (data: unknown, json: () => unknown = () => data): Promise<void> => {
    let work: Promise<unknown> = Promise.resolve();
    handlers.get("push")?.({
      data: data === undefined ? null : { json },
      waitUntil: (p: Promise<unknown>) => {
        work = p;
      }
    });
    await work;
  };
  const click = async (data: unknown): Promise<{ closed: boolean }> => {
    let work: Promise<unknown> = Promise.resolve();
    const state = { closed: false };
    handlers.get("notificationclick")?.({
      notification: {
        close: () => {
          state.closed = true;
        },
        data
      },
      waitUntil: (p: Promise<unknown>) => {
        work = p;
      }
    });
    await work;
    return state;
  };
  const change = async (event: Record<string, unknown>, fail = false): Promise<void> => {
    failSubscribe = fail;
    let work: Promise<unknown> = Promise.resolve();
    handlers.get("pushsubscriptionchange")?.({
      ...event,
      waitUntil: (p: Promise<unknown>) => {
        work = p;
      }
    });
    await work;
  };
  return { change, click, handlers, opened, push, shown, subscribed };
}

describe("the worker's push handler", () => {
  it("words a new turn from its own strings and keeps one notification per game", async () => {
    const w = run();
    await w.push({ gameId: "g-1", kind: "turn", turnNumber: 7 });
    expect(w.shown).toHaveLength(1);
    // wording-ok: the worker's own string
    expect(w.shown[0]?.title).toBe("Turn 7 is ready");
    expect(w.shown[0]?.options).toMatchObject({
      body: "Your report is in. Your move.",
      data: { gameId: "g-1" },
      tag: "game-g-1"
    });
    expect(JSON.stringify(w.shown)).not.toMatch(/turnNumber|kind/u);
  });

  it("words the end of a game", async () => {
    const w = run();
    await w.push({ gameId: "g-1", kind: "final", turnNumber: 12 });
    expect(w.shown[0]).toMatchObject({ options: { body: PUSH_TEXT.final.body }, title: PUSH_TEXT.final.title });
  });

  it.each([
    ["no data", undefined],
    ["text", "hello"],
    ["unparsable", "{"],
    ["a wrong kind", { gameId: "g", kind: "fallback", turnNumber: 1 }],
    ["an unknown kind", { gameId: "g", kind: "<b>x</b>", turnNumber: 1 }],
    ["an inherited kind", { gameId: "g", kind: "constructor", turnNumber: 1 }],
    ["a bad game id", { gameId: "../x", kind: "turn", turnNumber: 1 }],
    ["a text turn", { gameId: "g", kind: "turn", turnNumber: "7" }],
    ["a huge turn", { gameId: "g", kind: "turn", turnNumber: 1e9 }],
    ["a missing game", { kind: "turn", turnNumber: 1 }]
  ])("shows only the plain fallback for %s, never the sender's words", async (_name, data) => {
    const w = run();
    await w.push(
      data,
      data === "{"
        ? () => {
            throw new SyntaxError("bad");
          }
        : () => data
    );
    expect(w.shown).toEqual([{ options: { body: PUSH_TEXT.fallback.body }, title: PUSH_TEXT.fallback.title }]);
  });
});

describe("the worker's notification click", () => {
  it("focuses the open app and tells it which game", async () => {
    const other = client("https://other.test/");
    const mine = client("https://x.test/#/anything");
    const w = run(undefined, [other, mine]);
    expect((await w.click({ gameId: "g-1" })).closed).toBe(true);
    expect(mine.focused).toBe(true);
    expect(mine.messages).toEqual([{ gameId: "g-1", type: "open-game" }]);
    expect(other.focused).toBe(false);
    expect(w.opened).toEqual([]);
  });

  it("opens the app at the game when none is open", async () => {
    const w = run(undefined, [client("https://other.test/")]);
    await w.click({ gameId: "g-1" });
    expect(w.opened).toEqual(["/#game=g-1"]);
  });

  it("opens the plain app for a notification with no usable game, and focuses without a message", async () => {
    const w = run();
    await w.click(undefined);
    await w.click({ gameId: "../evil" });
    expect(w.opened).toEqual(["/", "/"]);
    const mine = client("https://x.test/");
    const v = run(undefined, [mine]);
    await v.click({ gameId: 5 });
    expect(mine.focused).toBe(true);
    expect(mine.messages).toEqual([]);
  });
});

describe("with the kill switch", () => {
  it("the no-op worker has no push handlers, so a broken worker can always be removed", () => {
    const w = run(killSwitchSource());
    expect([...w.handlers.keys()].sort()).toEqual(["activate", "install"]);
  });

  it("the offline worker keeps its cache handlers beside the push ones", () => {
    const w = run();
    expect([...w.handlers.keys()].sort()).toEqual([
      "activate",
      "fetch",
      "install",
      "notificationclick",
      "push",
      "pushsubscriptionchange"
    ]);
  });
});

describe("the worker when the browser rotates the subscription", () => {
  it("subscribes again with the same key, so the app finds a live one on its next load", async () => {
    const w = run();
    await w.change({ oldSubscription: { options: { applicationServerKey: new Uint8Array([1, 2]).buffer } } });
    expect(w.subscribed).toHaveLength(1);
    expect(w.subscribed[0]).toMatchObject({ userVisibleOnly: true });
    await w.change({ oldSubscription: { options: { applicationServerKey: new Uint8Array([1, 2]).buffer } } }, true);
    expect(w.subscribed).toHaveLength(2);
  });

  it("does nothing when it does not know the old key", async () => {
    const w = run();
    await w.change({});
    await w.change({ oldSubscription: { options: {} } });
    expect(w.subscribed).toEqual([]);
  });
});
