import type { Platform } from "../../app/ports";
import { shippedScenarios } from "../../http/scenarios";
import { lazyPort } from "./lazy";
import { cloudParts, type CloudEnv, type Given } from "./parts";

export * from "./events";
export type { CloudEnv, Given } from "./parts";
export { cloudSocket } from "./socket";

/**
 * The platform on AWS: DynamoDB (games, connections, deadlines, push subscriptions), KMS
 * GenerateRandom, Secrets Manager (the web push key), the API Gateway Management API (socket
 * posts), `fetch` (push services) and Cognito's published keys (socket tokens). The settings every
 * Lambda shares are read in `parts.ts`; the rest here:
 *
 * - `VAPID_SECRET_ID`, `VAPID_SUBJECT`: the web push key's secret and sender address; without them (or without a table) there is no web push.
 */
export function cloud(env: CloudEnv = process.env, given: Given = {}): Platform {
  const parts = cloudParts(env, given);
  const secretId = env["VAPID_SECRET_ID"] ?? "";
  return {
    clock: parts.clock,
    entropy: given.entropy ?? lazyPort(async () => (await import("./kms")).kmsRandom()),
    log: parts.log,
    push: lazyPort(async () => (await import("./dynamoPushStore")).createDynamoPushStore({ client: await parts.table(), tableName: parts.tableName })),
    pushSender: given.pushSender ?? ((url, init) => fetch(url, { ...init, body: new Uint8Array(init.body) })),
    scenarios: shippedScenarios(),
    secrets: given.secrets ?? lazyPort(async () => (await import("./secrets")).secretsManager()),
    settings: {
      ...parts.settings,
      ...(secretId === "" || parts.tableName === "" ? {} : { webPush: { secretId, subject: env["VAPID_SUBJECT"] ?? "https://spanish-diplomacy.invalid" } })
    },
    sockets: parts.sockets,
    store: parts.store,
    tokens: parts.tokens
  };
}
