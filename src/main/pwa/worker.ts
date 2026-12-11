/**
 * The service worker, as the text the build writes to `/sw.js`. It is plain JavaScript in a
 * template so a unit test can run it against fake `caches` and `self` objects, and so the build
 * stamps its version and file lists into it.
 *
 * - Install: the shell (the page, its entry script and styles, the manifest, the icons) is
 *   precached, and must all arrive. The rest of the build (lazy chunks, the map, scenario data)
 *   is fetched best-effort behind it, so a local game starts with no connection after one visit.
 * - Updates wait: no `skipWaiting`. A new worker installs in the background and takes over when
 *   the app is next opened (every window closed), never in the middle of a turn.
 * - Fetch: the HTML document is network-first with a 3 s timeout (the deploy's dye test and every
 *   new release need the live page). It is never cached: the fallback is this release's precached shell; hashed files are cache-first;
 *   other same-origin files go stale-while-revalidate. Range requests (music), other origins
 *   and the same-origin /api/ are left to the browser.
 *
 * KILL SWITCH. If a bad worker ships, build with PWA_KILL=1 (`PWA_KILL=1 npm run build`, or set it
 * in the deploy) and publish: the build plugin then writes the no-op worker from
 * `killSwitchSource()` as /sw.js. Browsers fetch /sw.js on every launch, install it at once, and
 * it deletes every `sd-*` cache and unregisters itself, leaving a plain website. Remove the flag
 * to bring the offline worker back. See also src/main/pwa/README.md.
 */
export interface WorkerBuild {
  /** Names the cache: the commit when CI sets one, else a hash of the build's files. */
  readonly version: string;
  /** Files that must be cached for the worker to install. */
  readonly shell: readonly string[];
  /** Files fetched best-effort after the shell. */
  readonly warm: readonly string[];
}

export const CACHE_PREFIX = "sd-";

/**
 * What a push notification says. The server sends only `{gameId, turnNumber, kind}`; the worker
 * words it from these strings, so no game state, faction or order ever rides in a push. `{n}` is
 * the turn number.
 */
export const PUSH_TEXT = {
  fallback: { body: "Something new is waiting in your game.", title: "Spirit of Hegemony" },
  final: { body: "The last report is in.", title: "The game is over" },
  turn: { body: "Your report is in. Your move.", title: "Turn {n} is ready" }
} as const;

/** The page the worker opens for a tapped notification; the app reads the game from it. */
export const GAME_HASH = "#game=";

export function workerSource(build: WorkerBuild): string {
  return `"use strict";
const CACHE = ${JSON.stringify(CACHE_PREFIX + build.version)};
const PREFIX = ${JSON.stringify(CACHE_PREFIX)};
const SHELL = ${JSON.stringify(build.shell)};
const WARM = ${JSON.stringify(build.warm)};
// Vary: Origin on a response (from the host) would make a script request miss what addAll stored.
const MATCH = { ignoreVary: true };
const HASHED = /-[A-Za-z0-9_-]{8}\\.[a-z0-9]+$/;

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL);
    await Promise.all(WARM.map((url) => cache.add(url).catch(() => undefined)));
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(PREFIX) && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

// Push. The payload is {gameId, turnNumber, kind} and nothing else is trusted or shown: anything
// that does not look like that gets the plain fallback line (a push must always show something).
const PUSH_TEXT = ${JSON.stringify(PUSH_TEXT)};
const GAME_HASH = ${JSON.stringify(GAME_HASH)};
const GAME_ID = /^[A-Za-z0-9_-]{1,120}$/;

function pushNote(data) {
  const ok = data && typeof data === "object" && typeof data.gameId === "string" && GAME_ID.test(data.gameId)
    && Number.isSafeInteger(data.turnNumber) && data.turnNumber >= 0 && data.turnNumber <= 1000000
    && Object.hasOwn(PUSH_TEXT, data.kind) && data.kind !== "fallback";
  if (!ok) return { options: { body: PUSH_TEXT.fallback.body }, title: PUSH_TEXT.fallback.title };
  const text = PUSH_TEXT[data.kind];
  // One notification per game: a newer turn replaces an unread older one.
  return { options: { badge: "/icons/icon-192.png", body: text.body, data: { gameId: data.gameId }, icon: "/icons/icon-192.png", tag: "game-" + data.gameId }, title: text.title.replace("{n}", String(data.turnNumber)) };
}

self.addEventListener("push", (event) => {
  let data = null;
  try { data = event.data ? event.data.json() : null; } catch { data = null; }
  const note = pushNote(data);
  event.waitUntil(self.registration.showNotification(note.title, note.options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const gameId = event.notification.data && event.notification.data.gameId;
  const hash = typeof gameId === "string" && GAME_ID.test(gameId) ? GAME_HASH + gameId : "";
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ includeUncontrolled: true, type: "window" });
    const open = windows.find((client) => new URL(client.url).origin === self.location.origin);
    if (open) {
      await open.focus();
      if (hash) open.postMessage({ gameId, type: "open-game" });
      return;
    }
    await self.clients.openWindow("/" + hash);
  })());
});

// The browser rotated or dropped this device's subscription. The worker has no sign-in, so it
// cannot tell the server (the app's refreshPush does that on its next load); what it can do is
// subscribe again with the same key, so the app finds a live subscription to send.
self.addEventListener("pushsubscriptionchange", (event) => {
  const old = event.oldSubscription;
  const key = old && old.options && old.options.applicationServerKey;
  if (!key) return;
  event.waitUntil(self.registration.pushManager.subscribe({ applicationServerKey: key, userVisibleOnly: true }).catch(() => undefined));
});

// A page launches within this long even on a weak signal: after it, the precached shell is served.
const NAVIGATION_TIMEOUT_MS = 3000;

// The HTML is network-first so a release (and the dye test) sees the live page. The response is
// NEVER written to the cache: this cache belongs to one release, and its lazy chunks match only
// that release's page. The offline fallback is this worker's own precached shell.
async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  const shell = async () => (await cache.match("/", MATCH)) || (await cache.match("/index.html", MATCH));
  let timer;
  try {
    const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("slow")), NAVIGATION_TIMEOUT_MS); });
    return await Promise.race([fetch(request), timeout]);
  } catch (error) {
    const kept = await shell();
    if (kept) return kept;
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const kept = await cache.match(request, MATCH);
  if (kept) return kept;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE);
  const kept = await cache.match(request, MATCH);
  const fresh = fetch(request).then(async (response) => {
    if (response.ok) await cache.put(request, response.clone());
    return response;
  });
  if (kept) {
    fresh.catch(() => undefined);
    return kept;
  }
  return fresh;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || request.headers.has("range")) return;
  const url = new URL(request.url);
  // The online game's API and the stage's settings (/config.json) are never intercepted or cached: pass them straight to the network.
  if (url.origin !== self.location.origin || url.pathname === "/sw.js" || url.pathname === "/config.json" || url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate" || request.destination === "document") {
    event.respondWith(networkFirst(request));
  } else if (HASHED.test(url.pathname)) {
    event.respondWith(cacheFirst(request));
  } else {
    event.respondWith(staleWhileRevalidate(request));
  }
});
`;
}

/** The kill switch's worker: takes over at once, deletes every sd-* cache, unregisters itself. */
export function killSwitchSource(): string {
  return `"use strict";
self.addEventListener("install", () => { self.skipWaiting(); });
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(${JSON.stringify(CACHE_PREFIX)})) await caches.delete(key);
    }
    await self.registration.unregister();
  })());
});
`;
}
