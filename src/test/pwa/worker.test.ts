import vm from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { killSwitchSource, workerSource } from "../../main/pwa/worker";

type Handler = (event: Record<string, unknown>) => void;

/** Runs the worker's text against fake `caches`, `fetch` and `self`. */
function run(options: { hang?: boolean; online?: boolean; stored?: Record<string, string[]> } = {}) {
  const handlers = new Map<string, Handler>();
  const stores = new Map<string, Map<string, string>>();
  for (const [name, urls] of Object.entries(options.stored ?? {}))
    stores.set(name, new Map(urls.map((u) => [u, "old"])));
  const fetched: string[] = [];
  const key = (input: unknown): string =>
    new URL(typeof input === "string" ? input : (input as { url: string }).url, "https://x.test").pathname;
  const open = (name: string) => {
    const store = stores.get(name) ?? new Map<string, string>();
    stores.set(name, store);
    return {
      add: async (url: string) => {
        const r = await fakeFetch(url);
        if (!r.ok) throw new Error("bad");
        store.set(key(url), r.body);
      },
      addAll: async (urls: string[]) => {
        for (const url of urls) await open(name).add(url);
      },
      match: (input: unknown) =>
        Promise.resolve(store.has(key(input)) ? { body: store.get(key(input)), cached: true } : undefined),
      put: (input: unknown, response: { body: string }) => {
        store.set(key(input), response.body);
        return Promise.resolve();
      }
    };
  };
  const fakeFetch = (input: unknown): Promise<{ body: string; clone: () => unknown; ok: boolean }> => {
    const path = key(input);
    fetched.push(path);
    if (options.hang === true) return new Promise(() => undefined);
    if (options.online === false) return Promise.reject(new Error("offline"));
    const response = {
      body: path === "/missing.js" ? "" : `net:${path}`,
      clone: () => response,
      ok: path !== "/missing.js"
    };
    return Promise.resolve(response);
  };
  let claimed = false;
  const context = {
    URL,
    clearTimeout,
    setTimeout,
    caches: {
      delete: (name: string) => Promise.resolve(stores.delete(name)),
      keys: () => Promise.resolve([...stores.keys()]),
      open: (name: string) => Promise.resolve(open(name))
    },
    fetch: fakeFetch,
    self: {
      addEventListener: (type: string, handler: Handler) => {
        handlers.set(type, handler);
      },
      clients: {
        claim: () => {
          claimed = true;
          return Promise.resolve();
        }
      },
      location: { origin: "https://x.test" }
    }
  };
  vm.runInNewContext(
    workerSource({
      shell: ["/", "/index.html", "/assets/index-AAAAAAAA.js"],
      version: "v2",
      warm: ["/assets/lazy-BBBBBBBB.js", "/missing.js"]
    }),
    context
  );
  const lifecycle = async (type: string): Promise<void> => {
    let work: Promise<unknown> = Promise.resolve();
    handlers.get(type)?.({
      waitUntil: (p: Promise<unknown>) => {
        work = p;
      }
    });
    await work;
  };
  const request = (path: string, extra: Record<string, unknown> = {}) => ({
    destination: "",
    headers: { has: () => false },
    method: "GET",
    mode: "cors",
    url: `https://x.test${path}`,
    ...extra
  });
  const get = async (req: Record<string, unknown>): Promise<unknown> => {
    let answer: Promise<unknown> | undefined;
    handlers.get("fetch")?.({
      request: req,
      respondWith: (p: Promise<unknown>) => {
        answer = p;
      }
    });
    return answer === undefined ? "passed" : answer;
  };
  return { claimed: () => claimed, fetched, get, lifecycle, request, stores };
}

describe("service worker", () => {
  it("precaches the shell and the warm files, tolerating one warm failure, and never skips waiting", async () => {
    const w = run();
    await w.lifecycle("install");
    const cache = w.stores.get("sd-v2");
    expect([...(cache?.keys() ?? [])].sort()).toEqual([
      "/",
      "/assets/index-AAAAAAAA.js",
      "/assets/lazy-BBBBBBBB.js",
      "/index.html"
    ]);
    expect(workerSource({ shell: [], version: "v", warm: [] })).not.toContain("skipWaiting");
  });

  it("deletes older versions on activation and claims clients, leaving other caches alone", async () => {
    const w = run({ stored: { "other-app": ["/"], "sd-v1": ["/"], "sd-v2": ["/"] } });
    await w.lifecycle("activate");
    expect([...w.stores.keys()].sort()).toEqual(["other-app", "sd-v2"]);
    expect(w.claimed()).toBe(true);
  });

  it("serves the HTML network-first so a release is seen at once", async () => {
    const w = run({ stored: { "sd-v2": ["/"] } });
    const response = (await w.get(w.request("/", { mode: "navigate" }))) as { body: string };
    expect(response.body).toBe("net:/");
  });

  it("falls back to the cached page offline, and fails when it has none", async () => {
    const offline = run({ online: false, stored: { "sd-v2": ["/index.html"] } });
    expect(await offline.get(offline.request("/assets/", { mode: "navigate" }))).toMatchObject({ cached: true });
    const empty = run({ online: false });
    await expect(empty.get(empty.request("/", { mode: "navigate" }))).rejects.toThrow("offline");
  });

  it("serves hashed files from the cache first, and caches them on first use", async () => {
    const w = run({ stored: { "sd-v2": ["/assets/a-CCCCCCCC.js"] } });
    expect(await w.get(w.request("/assets/a-CCCCCCCC.js"))).toMatchObject({ cached: true });
    expect(w.fetched).toEqual([]);
    expect(await w.get(w.request("/assets/b-DDDDDDDD.js"))).toMatchObject({ body: "net:/assets/b-DDDDDDDD.js" });
    expect(w.stores.get("sd-v2")?.has("/assets/b-DDDDDDDD.js")).toBe(true);
  });

  it("serves other files from the cache while refreshing them", async () => {
    const w = run({ stored: { "sd-v2": ["/icons/icon-192.png"] } });
    expect(await w.get(w.request("/icons/icon-192.png"))).toMatchObject({ cached: true });
    expect(await w.get(w.request("/other.json"))).toMatchObject({ body: "net:/other.json" });
  });

  it("leaves the worker, ranges, other origins and non-GET alone", async () => {
    const w = run();
    expect(await w.get(w.request("/sw.js"))).toBe("passed");
    expect(await w.get(w.request("/assets/m-EEEEEEEE.ogg", { headers: { has: () => true } }))).toBe("passed");
    expect(await w.get({ ...w.request("/a"), url: "https://other.test/a" })).toBe("passed");
    expect(await w.get(w.request("/a", { method: "POST" }))).toBe("passed");
  });

  it("does not cache a failed response", async () => {
    const w = run();
    await w.get(w.request("/missing.js"));
    expect(w.stores.get("sd-v2")?.has("/missing.js") ?? false).toBe(false);
  });
});

describe("service worker navigations", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns the network page and leaves this release's cache untouched", async () => {
    const w = run({ stored: { "sd-v2": ["/", "/index.html"] } });
    const response = (await w.get(w.request("/", { mode: "navigate" }))) as { body: string };
    expect(response.body).toBe("net:/");
    expect(w.stores.get("sd-v2")?.get("/")).toBe("old");
    expect(w.stores.get("sd-v2")?.get("/index.html")).toBe("old");
  });

  it("offline serves the precached shell of its own release", async () => {
    const w = run({ online: false, stored: { "sd-v2": ["/"] } });
    expect(await w.get(w.request("/assets/index.html", { mode: "navigate" }))).toMatchObject({ body: "old" });
  });

  it("falls back to the shell after 3 seconds of a fetch that never settles", async () => {
    vi.useFakeTimers();
    const w = run({ hang: true, stored: { "sd-v2": ["/index.html"] } });
    const answer = w.get(w.request("/", { mode: "navigate" }));
    await vi.advanceTimersByTimeAsync(3000);
    expect(await answer).toMatchObject({ cached: true });
  });

  it("passes the API and the stage's settings through, never caching them", async () => {
    const w = run();
    expect(await w.get(w.request("/api/games"))).toBe("passed");
    expect(await w.get(w.request("/config.json"))).toBe("passed");
    expect(w.fetched).toEqual([]);
  });
});

describe("kill switch", () => {
  it("deletes every sd- cache, unregisters itself, and leaves other caches", async () => {
    const handlers = new Map<string, Handler>();
    const stores = new Map([
      ["sd-a", 1],
      ["sd-b", 2],
      ["other", 3]
    ]);
    let unregistered = false;
    let skipped = false;
    vm.runInNewContext(killSwitchSource(), {
      caches: {
        delete: (k: string) => Promise.resolve(stores.delete(k)),
        keys: () => Promise.resolve([...stores.keys()])
      },
      self: {
        addEventListener: (t: string, h: Handler) => {
          handlers.set(t, h);
        },
        registration: {
          unregister: () => {
            unregistered = true;
            return Promise.resolve(true);
          }
        },
        skipWaiting: () => {
          skipped = true;
        }
      }
    });
    handlers.get("install")?.({});
    let work: Promise<unknown> = Promise.resolve();
    handlers.get("activate")?.({
      waitUntil: (p: Promise<unknown>) => {
        work = p;
      }
    });
    await work;
    expect(skipped).toBe(true);
    expect(unregistered).toBe(true);
    expect([...stores.keys()]).toEqual(["other"]);
  });
});
