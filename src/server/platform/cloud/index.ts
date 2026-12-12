import type { Platform, Settings } from "../../app/ports";
import { shippedScenarios } from "../../turn/scenarios";
import { lazyPort } from "./lazy";
import { basics, noTokens, optional, required, socketPoster, tableParts, type CloudEnv, type Given } from "./parts";

export * from "./events";
export type { CloudEnv, Given } from "./parts";
export { cloudAuthorizer, cloudSocket } from "./socket";

/**
 * The platform of the game Lambdas (HTTP, turn, purge) on AWS: DynamoDB (games, connections,
 * deadlines, push subscriptions), KMS GenerateRandom, Secrets Manager (the web push key), the API
 * Gateway Management API (socket posts) and `fetch` (push services). Settings, read here at cold start:
 *
 * - `STAGE`, `TABLE_NAME`: required. `LOG_LEVEL`: `debug`, `info` (the default) or `error`.
 * - `SOCKET_ENDPOINT`: the socket stage to post to; absent, no socket push.
 * - `VAPID_SECRET_ID` with `VAPID_SUBJECT`: the web push key's secret and sender address; absent, no web push.
 *
 * These Lambdas take no socket tokens: the socket's authorizer has its own platform (`cloudAuthorizer`).
 */
export function cloud(env: CloudEnv = process.env, given: Given = {}): Platform {
  const { clock, log, stage } = basics(env);
  const { store, table, tableName } = tableParts(env, given, log);
  const socketEndpoint = optional(env, "SOCKET_ENDPOINT");
  const webPush = webPushOf(env);
  return {
    clock,
    entropy: given.entropy ?? lazyPort(async () => (await import("./kms")).kmsRandom()),
    jobs: streamJobs,
    log,
    push: lazyPort(async () =>
      (await import("./dynamoPushStore")).createDynamoPushStore({ client: await table(), tableName })
    ),
    pushSender: given.pushSender ?? ((url, init) => fetch(url, { ...init, body: new Uint8Array(init.body) })),
    scenarios: shippedScenarios(),
    secrets: given.secrets ?? lazyPort(async () => (await import("./secrets")).secretsManager()),
    settings: { socketPush: socketEndpoint !== undefined, stage, ...(webPush === undefined ? {} : { webPush }) },
    sockets: socketPoster(socketEndpoint, given),
    store,
    tokens: given.tokens ?? noTokens
  };
}

/** Jobs on AWS: their items are the request; the table's stream, a pipe and a state machine run the worker Lambda. Nothing to do here. */
export const streamJobs: Platform["jobs"] = { started: () => undefined };

/** Web push needs the key's secret and the sender's address together. */
function webPushOf(env: CloudEnv): Settings["webPush"] {
  const secretId = optional(env, "VAPID_SECRET_ID");
  return secretId === undefined ? undefined : { secretId, subject: required(env, "VAPID_SUBJECT") };
}
