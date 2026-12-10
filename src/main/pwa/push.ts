import { GAME_HASH } from "./worker";

/**
 * Web push, the player's side. This file is loaded on demand (the button imports it when it first
 * shows), never in the first load.
 *
 * WHAT THE ONLINE SCREENS MUST CALL (the sender is the remote client's two calls, `PushSender`):
 * - `<PushButton sender={...} />` on an online game's screens: the only thing that ever asks.
 * - `refreshPush(host, sender)` once on app load, after sign-in, and again after each silent sign-in
 *   renewal: it re-sends this browser's current subscription (the server's 180-day expiry restarts,
 *   and a subscription the browser rotated is picked up). It never asks and does nothing unless
 *   this device is already subscribed.
 * - `disablePush(host, sender, { always: true })` on SIGN-OUT, before the token is dropped (the
 *   server call needs it). A subscription belongs to the browser, not the player: without this the
 *   next person to sign in here would get the previous player's turn notifications.
 * - `gameFromHash(location.hash)` on a cold start and `onOpenGame(open)` while running: a tapped
 *   notification opens the game it names.
 *
 * ASKING. `enablePush` is the only thing here that calls `Notification.requestPermission`, and it
 * runs only from a player's tap on the button an online game's screen shows. Nothing asks at load,
 * in a local game, or from `pushState` (which only reads).
 */

export type PushState =
  /** Granted and subscribed: this device is told when a turn opens. */
  | "subscribed"
  /** Allowed, not subscribed yet (or the subscription was lost). */
  | "granted"
  /** Not asked yet. */
  | "default"
  /** The player said no (the browser's settings change it, not us). */
  | "denied"
  /** iPhone and iPad take push only from the Home Screen app: install first. */
  | "install-first"
  /** No push here (no worker in this build, an old browser) or no key set for this deploy. */
  | "unsupported";

/** The parts of the browser the module touches, so tests pass fakes. */
export interface PushHost {
  readonly ios: boolean;
  readonly notification?: {
    readonly permission: "default" | "denied" | "granted";
    requestPermission: () => Promise<"default" | "denied" | "granted">;
  };
  readonly pushManager: boolean;
  readonly serviceWorker?: { getRegistration: () => Promise<PushRegistration | undefined> };
  readonly standalone: boolean;
}

export interface BrowserSubscription {
  readonly endpoint: string;
  /** The key the subscription was made with, when the browser says (Chrome and Firefox do). */
  readonly options?: { readonly applicationServerKey?: ArrayBuffer | null };
  toJSON: () => { readonly endpoint?: string; readonly keys?: Readonly<Record<string, string>> };
  unsubscribe: () => Promise<boolean>;
}

export interface PushRegistration {
  readonly pushManager: {
    getSubscription: () => Promise<BrowserSubscription | null>;
    subscribe: (options: { applicationServerKey: BufferSource; userVisibleOnly: true }) => Promise<BrowserSubscription>;
  };
}

/** The server calls, passed in by whoever owns the HTTP client (the remote client). Both reject on failure. */
export interface PushSender {
  create: (subscription: {
    readonly endpoint: string;
    readonly keys: { readonly auth: string; readonly p256dh: string };
  }) => Promise<void>;
  remove: (endpoint: string) => Promise<void>;
}

export type EnableResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: "denied" | "dismissed" | "failed" | "install-first" | "unsupported" };

/** The deploy's VAPID public key (base64url), or nothing when the build has none. */
export const vapidPublicKey = (): string => (import.meta.env["VITE_VAPID_PUBLIC_KEY"] as string | undefined) ?? "";

/** True unless the browser says the subscription was made with a different key than this deploy's. */
function madeWith(subscription: BrowserSubscription, publicKey: string): boolean {
  const held = subscription.options?.applicationServerKey;
  if (held === undefined || held === null) return true;
  const wanted = keyBytes(publicKey);
  const bytes = new Uint8Array(held);
  return bytes.length === wanted.length && bytes.every((byte, index) => byte === wanted[index]);
}

/** The real browser. */
export function browserPushHost(): PushHost {
  const nav = window.navigator as Navigator & { readonly standalone?: boolean };
  return {
    ios: /iPad|iPhone|iPod/u.test(nav.userAgent) || (nav.platform === "MacIntel" && nav.maxTouchPoints > 1),
    ...("Notification" in window ? { notification: window.Notification } : {}),
    pushManager: "PushManager" in window,
    ...("serviceWorker" in nav ? { serviceWorker: nav.serviceWorker } : {}),
    standalone:
      (typeof window.matchMedia === "function" && window.matchMedia("(display-mode: standalone)").matches) ||
      nav.standalone === true
  };
}

async function currentSubscription(
  host: PushHost
): Promise<{ readonly registration: PushRegistration | undefined; readonly subscription: BrowserSubscription | null }> {
  const registration = await host.serviceWorker?.getRegistration();
  return {
    registration,
    subscription: registration === undefined ? null : await registration.pushManager.getSubscription()
  };
}

/** Where this device stands. Reads only: never asks, never subscribes. */
export async function pushState(host: PushHost, publicKey: string = vapidPublicKey()): Promise<PushState> {
  if (host.ios && !host.standalone) return "install-first";
  if (host.notification === undefined || !host.pushManager || host.serviceWorker === undefined || publicKey === "")
    return "unsupported";
  if (host.notification.permission === "denied") return "denied";
  try {
    const { registration, subscription } = await currentSubscription(host);
    if (registration === undefined) return "unsupported";
    if (subscription !== null) return "subscribed";
  } catch {
    return "unsupported";
  }
  return host.notification.permission === "granted" ? "granted" : "default";
}

/** base64url to the bytes `subscribe` wants. */
export function keyBytes(text: string): Uint8Array<ArrayBuffer> {
  const padded = text
    .replaceAll("-", "+")
    .replaceAll("_", "/")
    .padEnd(Math.ceil(text.length / 4) * 4, "=");
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
}

/**
 * Turns notifications on. CALL ONLY FROM A TAP: it asks the browser for permission if the player has
 * not answered yet, subscribes with the deploy's VAPID key, then tells the server through `sender`.
 * If the server refuses, the browser subscription is dropped again so the two never disagree.
 */
export async function enablePush(
  host: PushHost,
  sender: PushSender,
  publicKey: string = vapidPublicKey()
): Promise<EnableResult> {
  const state = await pushState(host, publicKey);
  if (state === "install-first" || state === "unsupported" || state === "denied") return { ok: false, reason: state };
  try {
    if (state === "default" && host.notification !== undefined) {
      const answer = await host.notification.requestPermission();
      if (answer !== "granted") return { ok: false, reason: answer === "denied" ? "denied" : "dismissed" };
    }
    const { registration, subscription: existing } = await currentSubscription(host);
    if (registration === undefined) return { ok: false, reason: "unsupported" };
    // A subscription made with another key (the deploy's key changed) can never be sent to: make a new one.
    const reusable = existing !== null && madeWith(existing, publicKey);
    if (existing !== null && !reusable) await existing.unsubscribe();
    const subscription = reusable
      ? existing
      : await registration.pushManager.subscribe({ applicationServerKey: keyBytes(publicKey), userVisibleOnly: true });
    const json = subscription.toJSON();
    const auth = json.keys?.["auth"];
    const p256dh = json.keys?.["p256dh"];
    if (json.endpoint === undefined || auth === undefined || p256dh === undefined) {
      await subscription.unsubscribe();
      return { ok: false, reason: "failed" };
    }
    try {
      await sender.create({ endpoint: json.endpoint, keys: { auth, p256dh } });
    } catch {
      if (!reusable) await subscription.unsubscribe();
      return { ok: false, reason: "failed" };
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

/**
 * Turns notifications off for this device: the server forgets it, then the browser does. If the
 * server call fails the device stays subscribed (so the button can be tried again) unless
 * `always` is set, which sign-out uses: the browser's subscription is dropped regardless, and the
 * server's row goes the next time the push service calls it gone.
 */
export async function disablePush(
  host: PushHost,
  sender: PushSender,
  options: { readonly always?: boolean } = {}
): Promise<boolean> {
  try {
    const { subscription } = await currentSubscription(host);
    if (subscription === null) return true;
    let told = true;
    try {
      await sender.remove(subscription.endpoint);
    } catch (error) {
      if (options.always !== true) throw error;
      told = false;
    }
    await subscription.unsubscribe();
    return told;
  } catch {
    return false;
  }
}

/**
 * On app load, when signed in: tells the server about this browser's current subscription again,
 * if the player already has notifications on. Never asks. Returns whether it did.
 */
export async function refreshPush(
  host: PushHost,
  sender: PushSender,
  publicKey: string = vapidPublicKey()
): Promise<boolean> {
  if ((await pushState(host, publicKey)) !== "subscribed") return false;
  try {
    const { registration, subscription } = await currentSubscription(host);
    if (registration === undefined || subscription === null) return false;
    // Permission is already granted, so a new subscription for a changed key needs no prompt.
    const current = madeWith(subscription, publicKey)
      ? subscription
      : await (async () => {
          await subscription.unsubscribe();
          return registration.pushManager.subscribe({
            applicationServerKey: keyBytes(publicKey),
            userVisibleOnly: true
          });
        })();
    const json = current.toJSON();
    const auth = json.keys?.["auth"];
    const p256dh = json.keys?.["p256dh"];
    if (json.endpoint === undefined || auth === undefined || p256dh === undefined) return false;
    await sender.create({ endpoint: json.endpoint, keys: { auth, p256dh } });
    return true;
  } catch {
    return false;
  }
}

/** The game a tapped notification names, from the page's hash (`#game=<id>`), or nothing. */
export function gameFromHash(hash: string): string | undefined {
  if (!hash.startsWith(GAME_HASH)) return undefined;
  const id = hash.slice(GAME_HASH.length);
  return /^[A-Za-z0-9_-]{1,120}$/u.test(id) ? id : undefined;
}

/**
 * Calls `open` with the game id when the worker focuses this page for a tapped notification.
 * Returns the stop function. (A cold start reads `gameFromHash(location.hash)` instead.)
 */
export function onOpenGame(
  open: (gameId: string) => void,
  target: Pick<ServiceWorkerContainer, "addEventListener" | "removeEventListener"> = navigator.serviceWorker
): () => void {
  const listener = (event: MessageEvent): void => {
    const data = event.data as { readonly gameId?: unknown; readonly type?: unknown } | null;
    if (data?.type === "open-game" && typeof data.gameId === "string" && /^[A-Za-z0-9_-]{1,120}$/u.test(data.gameId))
      open(data.gameId);
  };
  target.addEventListener("message", listener);
  return () => {
    target.removeEventListener("message", listener);
  };
}
