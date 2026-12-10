import { generateKeyPairSync, randomBytes } from "node:crypto";
import type { Clock, Entropy, GameStore, Log, Platform, PushSender, PushStore, Secrets } from "../../app/ports";
import { shippedScenarios } from "../../turn/scenarios";
import { createMemoryPushStore } from "../../notify/store";
import { createMemoryStore } from "../../store/memory";
import { createSocketHub, type SocketHub } from "./hub";
import { devTokens } from "./tokens";

export { createSocketHub, devTokens, type SocketHub };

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
  /** One line per call. Default: JSON on the console. */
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

/**
 * The platform on this machine: games and push subscriptions in memory, Node's random bytes, a
 * generated web push key, an in-process socket, a push sender that records, and the `Dev <name>`
 * sign-in. Nothing here needs a network or an account, and nothing here is reachable from a Lambda.
 */
export function local(options: LocalOptions = {}): LocalPlatform {
  const env = options.env ?? process.env;
  const sent: RecordedPush[] = [];
  const hub = createSocketHub();
  return {
    clock: options.clock ?? Date.now,
    entropy: options.entropy ?? randomEntropy,
    hub,
    log:
      options.log ??
      ((line, level) => {
        (level === "error" ? console.error : console.log)(JSON.stringify(line));
      }),
    push: options.push ?? createMemoryPushStore(),
    pushSender:
      options.pushSender ??
      ((url, init) => {
        sent.push({ body: init.body, headers: init.headers, url });
        return Promise.resolve({ status: 201 });
      }),
    scenarios: shippedScenarios(),
    secrets: options.secrets ?? vapidSecret(env),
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
