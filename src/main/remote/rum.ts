/**
 * CloudWatch RUM, behind a thin wrapper: client errors, page performance and a short list of named
 * product events. Nothing here identifies a player: no user id, no email, and URLs and messages are
 * scrubbed of query strings (the socket token and OAuth codes travel in them).
 *
 * Not configured means nothing happens: no import of the library, no request. Configured means
 * `VITE_RUM_APP_ID`, `VITE_RUM_IDENTITY_POOL_ID` and `VITE_RUM_REGION` (the monitoring stack's
 * outputs). The library is a dynamic import, so it is never part of the first-load chunk.
 */

/** The product events the game may record. Anything else is dropped. */
export const rumEventNames = [
  "game-created",
  "game-joined",
  "turn-sent",
  "report-opened",
  "install-tapped",
  "tutorial-step"
] as const;
export type RumEventName = (typeof rumEventNames)[number];

/** The only keys an event may carry: coarse and anonymous. */
export const rumDataKeys = ["mode", "step", "count", "turn", "scenario", "faction", "players", "outcome"] as const;
export type RumDataKey = (typeof rumDataKeys)[number];
export type RumValue = string | number;
export type RumData = Partial<Record<RumDataKey, RumValue>>;

/** What the wrapper needs from the library; tests supply their own. */
export interface RumClient {
  recordError(error: unknown): void;
  recordEvent(type: string, data: object): void;
}

export interface RumConfig {
  readonly applicationId: string;
  readonly endpoint?: string;
  readonly identityPoolId: string;
  readonly region: string;
}

export interface RumDeps {
  /** Loads the library and builds a client; the default imports `aws-rum-web` lazily. */
  readonly load?: (config: RumConfig) => Promise<RumClient>;
}

/** Share of sessions recorded. The monitor's own sampling (set in the stack) applies as well. */
const sessionSampleRate = 0.5;
const enumValue = /^[a-z0-9][a-z0-9-]{0,23}$/u;
const queueLimit = 20;

type Queued = (client: RumClient) => void;
let client: RumClient | undefined;
let starting: Promise<boolean> | undefined;
let queue: Queued[] = [];
let removeListeners: (() => void) | undefined;

/** Reads the configuration from build-time variables; undefined (RUM off) unless all three are present. */
export function rumConfigFromEnv(env: Readonly<Record<string, string | undefined>>): RumConfig | undefined {
  const applicationId = env["VITE_RUM_APP_ID"]?.trim();
  const identityPoolId = env["VITE_RUM_IDENTITY_POOL_ID"]?.trim();
  const region = env["VITE_RUM_REGION"]?.trim();
  if (
    applicationId === undefined ||
    applicationId === "" ||
    identityPoolId === undefined ||
    identityPoolId === "" ||
    region === undefined ||
    region === ""
  )
    return undefined;
  const endpoint = env["VITE_RUM_ENDPOINT"]?.trim();
  return { applicationId, identityPoolId, region, ...(endpoint === undefined || endpoint === "" ? {} : { endpoint }) };
}

/** A URL as it may be recorded: without its query string or fragment. */
export function scrubUrl(url: string): string {
  return url.replace(/[?#].*$/su, "");
}

/** An error message as it may be recorded: no emails, tokens, ids or query strings, and short. */
export function scrubMessage(message: string): string {
  return message
    .replaceAll(/\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/gu, "[email]")
    .replaceAll(/\b[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/gu, "[token]")
    .replaceAll(/\b(?:[a-z][a-z0-9+.-]*:\/\/|\/)[^\s"'<>]*\?[^\s"'<>]*/giu, (match) => scrubUrl(match))
    .replaceAll(/(?:[?&]|\b)(?:token|code|access_token|id_token|refresh_token|state|key)=\S*/giu, "[removed]")
    .replaceAll(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/giu, "[id]")
    .replaceAll(/\b(?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{16,}\b/gu, "[id]")
    .slice(0, 200);
}

function allowed(name: string, data: Readonly<Record<string, unknown>>): data is RumData {
  if (!(rumEventNames as readonly string[]).includes(name)) return false;
  return Object.entries(data).every(
    ([key, value]) =>
      (rumDataKeys as readonly string[]).includes(key) &&
      (typeof value === "number" ? Number.isFinite(value) : typeof value === "string" && enumValue.test(value))
  );
}

/** Runs now when the client is ready, after loading when it is on its way, never otherwise. */
function dispatch(action: Queued): void {
  if (client !== undefined) action(client);
  else if (starting !== undefined && queue.length < queueLimit) queue.push(action);
}

/** Records a named product event. Unknown names, unknown keys and values that are not short enums or numbers drop the whole event. */
export function recordEvent(name: string, data: Readonly<Record<string, unknown>> = {}): void {
  if (!allowed(name, data)) return;
  const type = `sd_${name.replaceAll("-", "_")}`;
  dispatch((rum) => {
    rum.recordEvent(type, { ...data });
  });
}

/** Records an error with a scrubbed message and no stack (a stack carries URLs). */
export function recordError(error: unknown): void {
  const message = scrubMessage(
    error instanceof Error ? error.message : typeof error === "string" ? error : "an unknown error"
  );
  const name = error instanceof Error && /^[A-Za-z]{1,40}$/u.test(error.name) ? error.name : "Error";
  const safe = Object.assign(new Error(message), { name, stack: undefined });
  dispatch((rum) => {
    rum.recordError(safe);
  });
}

async function importClient(config: RumConfig): Promise<RumClient> {
  const { AwsRum } = await import("aws-rum-web");
  return new AwsRum(config.applicationId, "1.0.0", config.region, {
    allowCookies: false,
    // Our own listeners record errors, so that their messages can be scrubbed first.
    telemetries: ["performance"],
    enableXRay: false,
    identityPoolId: config.identityPoolId,
    recordResourceUrl: false,
    sessionSampleRate,
    ...(config.endpoint === undefined ? {} : { endpoint: config.endpoint })
  });
}

function listenForErrors(): () => void {
  if (typeof window === "undefined") return () => undefined;
  const onError = (event: ErrorEvent): void => {
    recordError(event.error ?? event.message);
  };
  const onRejection = (event: PromiseRejectionEvent): void => {
    recordError(event.reason);
  };
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  return () => {
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
  };
}

/** Starts RUM when configured. Resolves true once recording, false when off or when the library could not load. */
export function startRum(config: RumConfig | undefined, deps: RumDeps = {}): Promise<boolean> {
  if (config === undefined) return Promise.resolve(false);
  starting ??= (async () => {
    try {
      client = await (deps.load ?? importClient)(config);
    } catch {
      // RUM must never break the game: drop what waited and stay silent.
      queue = [];
      starting = undefined;
      return false;
    }
    removeListeners = listenForErrors();
    const waiting = queue;
    queue = [];
    for (const action of waiting) action(client);
    return true;
  })();
  return starting;
}

/** Starts RUM from the build's `VITE_RUM_*` variables (nothing happens when they are absent). */
export function startRumFromEnv(
  env: Readonly<Record<string, string | undefined>> = (
    import.meta as unknown as { readonly env?: Record<string, string | undefined> }
  ).env ?? {}
): Promise<boolean> {
  return startRum(rumConfigFromEnv(env));
}

/** Stops recording and forgets the client (tests; also a reset after sign-out if ever wanted). */
export function stopRum(): void {
  removeListeners?.();
  removeListeners = undefined;
  client = undefined;
  starting = undefined;
  queue = [];
}
