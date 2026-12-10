import { afterEach, beforeEach, expect, vi } from "vitest";
import type { FactionId, Order } from "../../main/engine/types";
import type { GameEvent, OnlineGame } from "../../main/game/client";
import type { GameId, PlayerView } from "../../main/game/types";
import { createDevAuth } from "../../main/remote/devAuth";
import { createRemoteClient, type RemoteClient, type RemoteClientOptions } from "../../main/remote/client";
import type { Page } from "../../main/remote/page";
import type { SocketFactory, SocketHandlers } from "../../main/remote/socket";
import type { Harness, Person } from "../server/http/harness";

export const memoryStorage = (): Pick<Storage, "getItem" | "removeItem" | "setItem"> => {
  const kept = new Map<string, string>();
  return {
    getItem: (key) => kept.get(key) ?? null,
    removeItem: (key) => {
      kept.delete(key);
    },
    setItem: (key, value) => {
      kept.set(key, value);
    }
  };
};

export const addressOf = (input: string | URL | Request): string =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

export interface Calls {
  readonly actions: () => string[];
  readonly count: (action: string) => number;
  readonly list: { action: string; body: unknown }[];
}

/** A `fetch` that runs the real handlers in-process: `Authorization: Dev <person>` names who is calling; anything else is a forged token. */
export function handlerFetch(
  h: Harness,
  around?: (action: string, call: () => Promise<Response>) => Promise<Response>
): { readonly calls: Calls; readonly fetch: typeof fetch } {
  const list: Calls["list"] = [];
  const fetchHandlers = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const action = addressOf(input).split("/").pop() ?? "";
    const header = new Headers(init?.headers).get("authorization") ?? "";
    const body = JSON.parse(typeof init?.body === "string" ? init.body : "{}") as unknown;
    list.push({ action, body });
    const call = async (): Promise<Response> => {
      if (!header.startsWith("Dev ")) return new Response(JSON.stringify({ message: "Unauthorized" }), { status: 401 });
      const reply = await h.call(header.slice(4) as Person, action, body);
      return new Response(JSON.stringify(reply.body), { status: reply.status });
    };
    return around === undefined ? call() : around(action, call);
  };
  return {
    calls: {
      actions: () => list.map((entry) => entry.action),
      count: (action) => list.filter((entry) => entry.action === action).length,
      list
    },
    fetch: fetchHandlers
  };
}

export interface FakeSocket {
  readonly address: string;
  readonly closed: () => boolean;
  readonly drop: () => void;
  readonly message: (value: unknown) => void;
  readonly open: () => void;
  readonly sent: string[];
}

/** A socket factory whose connections the test drives by hand. */
export function fakeSockets(): { readonly all: FakeSocket[]; readonly factory: SocketFactory } {
  const all: FakeSocket[] = [];
  const factory: SocketFactory = (address, handlers: SocketHandlers) => {
    let closed = false;
    const sent: string[] = [];
    all.push({
      address,
      closed: () => closed,
      drop: () => {
        closed = true;
        handlers.onClose();
      },
      message: (value) => {
        handlers.onMessage(JSON.stringify(value));
      },
      open: () => {
        handlers.onOpen();
      },
      sent
    });
    return {
      close: () => {
        closed = true;
      },
      send: (text) => {
        sent.push(text);
      }
    };
  };
  return { all, factory };
}

/** Timers the test runs by hand. */
export function manualTimers(): {
  readonly pending: () => number;
  readonly run: () => void;
  readonly timers: { clear: (id: unknown) => void; set: (run: () => void, ms: number) => unknown };
  readonly waits: number[];
} {
  let next = 0;
  const queue = new Map<number, () => void>();
  const waits: number[] = [];
  return {
    pending: () => queue.size,
    run: () => {
      const [first] = [...queue];
      if (first !== undefined) {
        queue.delete(first[0]);
        first[1]();
      }
    },
    timers: {
      clear: (id) => {
        queue.delete(id as number);
      },
      set: (run, ms) => {
        next += 1;
        queue.set(next, run);
        waits.push(ms);
        return next;
      }
    },
    waits
  };
}

export interface Player {
  readonly client: RemoteClient;
  readonly events: GameEvent[];
  readonly games: OnlineGame[];
  readonly views: () => PlayerView[];
}

export function player(
  h: Harness,
  person: Person,
  options: Partial<RemoteClientOptions> & { readonly fetch?: typeof fetch; readonly sockets?: SocketFactory } = {}
): Player {
  const auth = createDevAuth(memoryStorage());
  void auth.signIn(person);
  const { sockets, ...rest } = options;
  const client = createRemoteClient({
    apiUrl: "https://api.test",
    auth,
    debounceMs: 5,
    fetch: handlerFetch(h).fetch,
    makeSocket: sockets ?? fakeSockets().factory,
    retry: { attempts: 3, baseMs: 1, maxMs: 2 },
    sleep: () => Promise.resolve(),
    visible: () => true,
    ...rest
  });
  const events: GameEvent[] = [];
  const games: OnlineGame[] = [];
  client.subscribe((event) => {
    events.push(event);
  });
  client.online.subscribeGame((game) => {
    games.push(game);
  });
  return { client, events, games, views: () => events.flatMap((event) => (event.kind === "view" ? [event.view] : [])) };
}

export const faction = (id: string): FactionId => id as FactionId;
export const gid = (id: string): GameId => id as GameId;

/**
 * The client's waits (the debounce, a resend, a retry) run on fake time: a test moves it on by hand,
 * so nothing hangs on the wall clock and a run is the same every time. Call once per file.
 */
export function fakeTimeEachTest(): void {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });
}

/** Moves fake time on, running every wait and every answer that falls due. */
export const tick = async (ms = 15): Promise<void> => {
  await vi.advanceTimersByTimeAsync(ms);
};

/** Fake time this far at most is waited for a check to pass. */
const untilMs = 5000;

/** Moves fake time on, a little at a time, until the check passes (a check may read the store, so it may be async); fails if it never does within `untilMs`. */
export async function until(check: () => unknown): Promise<void> {
  for (let waited = 0; waited < untilMs && !(await check()); waited += 5) await tick(5);
  expect(await check()).toBeTruthy();
}

/** A real order for a faction's first unit (a disband), so that saved orders differ from empty ones. */
export function someOrder(view: PlayerView | undefined, factionId: string): Order {
  const entry = Object.entries(view?.state.units ?? {}).find(([, unit]) => unit.factionId === factionId);
  return { factionId: factionId as FactionId, kind: "disband", unitId: entry?.[0] } as Order;
}

/** A page the test drives by hand. */
export function fakePage(): Page & {
  readonly fire: (event: "hidden" | "online" | "visible") => void;
  visibleNow: boolean;
} {
  const handlers = { hidden: new Set<() => void>(), online: new Set<() => void>(), visible: new Set<() => void>() };
  const on = (set: Set<() => void>) => (run: () => void) => {
    set.add(run);
    return () => {
      set.delete(run);
    };
  };
  const page = {
    fire: (event: "hidden" | "online" | "visible") => {
      for (const run of [...handlers[event]]) run();
    },
    onHidden: on(handlers.hidden),
    onOnline: on(handlers.online),
    onVisible: on(handlers.visible),
    visible: () => page.visibleNow,
    visibleNow: true
  };
  return page;
}
