import { installState, isIos, type InstallFacts, type InstallState } from "./installState";

/** The event Chromium fires when the app can be installed; not in the DOM typings. */
interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface Platform {
  readonly addEventListener: (type: string, listener: (event: Event) => void) => void;
  readonly ios: boolean;
  readonly standalone: boolean;
}

let deferred: InstallPromptEvent | null = null;
let justInstalled = false;
let facts: InstallFacts = { ios: false, justInstalled: false, promptCaptured: false, standalone: false };
const listeners = new Set<() => void>();

function publish(): void {
  facts = { ...facts, justInstalled, promptCaptured: deferred !== null };
  for (const listener of listeners) listener();
}

/** Listens for the browser's install events and reads the platform. Call once, as early as possible. */
export function watchInstall(platform: Platform): void {
  facts = { ...facts, ios: platform.ios, standalone: platform.standalone };
  platform.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferred = event as InstallPromptEvent;
    publish();
  });
  platform.addEventListener("appinstalled", () => {
    deferred = null;
    justInstalled = true;
    publish();
  });
  publish();
}

/** The real platform: the window, `navigator` and the standalone display mode. */
export function browserPlatform(): Platform {
  const nav = window.navigator as Navigator & { readonly standalone?: boolean };
  return {
    addEventListener: (type, listener) => {
      window.addEventListener(type, listener);
    },
    ios: isIos(nav.userAgent, nav.platform, nav.maxTouchPoints),
    standalone:
      ("matchMedia" in window && window.matchMedia("(display-mode: standalone)").matches) || nav.standalone === true
  };
}

export function subscribeInstall(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function currentInstallState(): InstallState {
  return installState(facts);
}

/** Shows the browser's own prompt. Returns whether the player accepted. */
export async function promptInstall(): Promise<boolean> {
  const event = deferred;
  if (event === null) return false;
  deferred = null;
  publish();
  await event.prompt();
  return (await event.userChoice).outcome === "accepted";
}

/** For tests: forget everything. */
export function resetInstallStore(): void {
  deferred = null;
  justInstalled = false;
  facts = { ios: false, justInstalled: false, promptCaptured: false, standalone: false };
  listeners.clear();
}
