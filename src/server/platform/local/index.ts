import { generateKeyPairSync, randomBytes } from "node:crypto";
import type {
  Clock,
  Entropy,
  GameStore,
  Jobs,
  Log,
  LogLevel,
  Platform,
  PushSender,
  PushStore,
  Secrets
} from "../../app/ports";
import { logRank } from "../../app/ports";
import { shippedScenarios } from "../../turn/scenarios";
import { createMemoryPushStore } from "../../notify/store";
import { createMemoryStore } from "../../store/memory";
import { createSocketHub, type SocketHub } from "./hub";
import { localJobs, type LocalJobs } from "./jobs";
import { seededEntropy, seedPattern } from "./seed";
import { devTokens } from "./tokens";

export { createSocketHub, devTokens, localJobs, seedPattern, type LocalJobs, type SocketHub };

/** A push the server would have sent: where, and with what headers and (encrypted) body. */
export interface RecordedPush {
  readonly body: Uint8Array;
  readonly headers: Readonly<Record<string, string>>;
  readonly url: string;
}

export interface LocalOptions {
  /** The time. Default `Date.now`; a test or a demo passes its own to move time by hand. */
  readonly clock?: Clock;
  /** Reads `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT`, if set. Default `process.env`. */
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly entropy?: Entropy;
  /**
   * Runs the jobs the APIs ask for. Default: the worker in this process, after the request
   * (`localJobs`); a test may pass its own, to run them at once or hold them.
   */
  readonly jobs?: Jobs;
  /** One line per call. Default: JSON on the console, at `LOG_LEVEL` (default `info`) and above. */
  readonly log?: Log;
  /** Push subscriptions. Default in memory. */
  readonly push?: PushStore;
  /** Default: records each push in `sent` and answers 201. Pass `fetchPushSender` to call the real push services. */
  readonly pushSender?: PushSender;
  readonly secrets?: Secrets;
  readonly stage?: string;
  /** The games. Default in memory; `scripts/dev-server.ts` passes a DynamoDB Local store for `DEV_STORE=dynamo`. */
  readonly store?: GameStore;
}

export interface LocalPlatform extends Platform {
  /** The in-process socket: the local server registers each WebSocket here. */
  readonly hub: SocketHub;
  /** Resolves once the default job runner has nothing running (at once with a runner passed in). */
  readonly idle: () => Promise<void>;
  /** TEST ONLY: runs `work` so that the game it creates gets dice repeatable from `seed` (`platform/local/seed`). */
  readonly seeded: <T>(seed: string, work: () => T) => T;
  /** Every push the default sender was asked to make, in order. */
  readonly sent: readonly RecordedPush[];
}

/** The real thing: `fetch`, for a developer who wants pushes to reach a phone. */
export const fetchPushSender: PushSender = (url, init) => fetch(url, { ...init, body: new Uint8Array(init.body) });

const randomEntropy: Entropy = { generate: (bytes) => Promise.resolve(Uint8Array.from(randomBytes(bytes))) };

/** The web push key: the environment's, or one made for this run (pushes signed with it reach no real device). */
function vapidSecret(env: Readonly<Record<string, string | undefined>>): Secrets {
  const given = env["VAPID_PRIVATE_KEY"];
  let made: string | undefined;
  return {
    read: () => {
      made ??=
        given !== undefined && given !== ""
          ? given
          : (generateKeyPairSync("ec", { namedCurve: "prime256v1" }).privateKey.export({ format: "jwk" }).d ?? "");
      return Promise.resolve(made);
    }
  };
}

/** A `LOG_LEVEL` setting: `debug`, `info`, `warn` or `error`; anything else is `info`. */
export function levelOf(value: string | undefined): LogLevel {
  return value === "debug" || value === "warn" || value === "error" ? value : "info";
}

/**
 * The platform on this machine: games and push subscriptions in memory, Node's random bytes, a
 * generated web push key, an in-process socket, a push sender that records, and the `Dev <name>`
 * sign-in. Nothing here needs a network or an account, and nothing here is reachable from a Lambda.
 */
export function local(options: LocalOptions = {}): LocalPlatform {
  const env = options.env ?? process.env;
  const sent: RecordedPush[] = [];
  const hub = createSocketHub();
  const least = levelOf(env["LOG_LEVEL"]);
  const log: Log =
    options.log ??
    ((line, level = "info") => {
      if (logRank[level] < logRank[least]) return;
      (level === "error" ? console.error : console.log)(JSON.stringify(line));
    });
  const entropy = seededEntropy(options.entropy ?? randomEntropy);
  const runner: LocalJobs | undefined = options.jobs === undefined ? localJobs(log) : undefined;
  return {
    clock: options.clock ?? Date.now,
    entropy,
    hub,
    idle: () => runner?.idle() ?? Promise.resolve(),
    jobs: options.jobs ?? (runner as LocalJobs),
    log,
    push: options.push ?? createMemoryPushStore(),
    pushSender:
      options.pushSender ??
      ((url, init) => {
        sent.push({ body: init.body, headers: init.headers, url });
        return Promise.resolve({ status: 201 });
      }),
    scenarios: shippedScenarios(),
    secrets: options.secrets ?? vapidSecret(env),
    seeded: entropy.run,
    sent,
    settings: {
      socketPush: true,
      stage: options.stage ?? "dev-local",
      webPush: { secretId: "local", subject: env["VAPID_SUBJECT"] ?? "https://spanish-diplomacy.invalid" }
    },
    sockets: hub,
    store: options.store ?? createMemoryStore(),
    tokens: devTokens
  };
}
