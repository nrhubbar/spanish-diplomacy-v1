import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import type { Platform } from "../../app/ports";
import { cognitoVerifier } from "./cognito";
import { lazyPort } from "./lazy";

/** The environment the stacks set. Read in this folder's `parts.ts` and `index.ts`, nowhere else. */
export type CloudEnv = Readonly<Record<string, string | undefined>>;

/** Single parts a test may swap; nothing else about the platform changes. */
export interface Given {
  readonly client?: DynamoDBDocumentClient;
  readonly entropy?: Platform["entropy"];
  readonly pushSender?: Platform["pushSender"];
  readonly secrets?: Platform["secrets"];
  readonly sockets?: Platform["sockets"];
  readonly tokens?: Platform["tokens"];
}

/**
 * What every Lambda that holds the table or the socket needs: the clock, the log, the table, the
 * socket's poster and the token verifier. Small on purpose (no scenarios, no engine), so the
 * authorizer and socket Lambdas can be built from it alone (`cloudSocket`).
 *
 * - `TABLE_NAME`: the game table. `STAGE`: "dev" or "prod" (logged on every line).
 * - `SOCKET_ENDPOINT`: the socket stage to post to; without it there is no socket push.
 * - `USER_POOL_ID`, `CLIENT_ID` (and `AWS_REGION`, set by Lambda): the Cognito pool a socket token must come from.
 *
 * Each AWS adapter is built at its first use (`lazyPort`), so a Lambda pays only for what it touches.
 */
export function cloudParts(env: CloudEnv, given: Given) {
  const tableName = env["TABLE_NAME"] ?? "";
  const clock = Date.now;
  // One DynamoDB client for the games and the push subscriptions, so both marshal alike.
  let client: Promise<DynamoDBDocumentClient> | undefined;
  const table = (): Promise<DynamoDBDocumentClient> => (client ??= (given.client === undefined ? import("./client").then((module) => module.documentClient()) : Promise.resolve(given.client)).catch((error: unknown) => {
    client = undefined; // A failed load is tried again at the next call.
    throw error;
  }));
  const socketEndpoint = env["SOCKET_ENDPOINT"] ?? "";
  return {
    clock,
    log: ((line, level) => { (level === "error" ? console.error : console.log)(JSON.stringify(line)); }) satisfies Platform["log"],
    settings: { socketPush: socketEndpoint !== "", stage: env["STAGE"] ?? "unknown" },
    sockets: given.sockets ?? lazyPort(async () => (await import("./gateway")).gatewayPoster(socketEndpoint)),
    store: lazyPort(async () => (await import("./dynamoStore")).createDynamoStore({ client: await table(), tableName })),
    table,
    tableName,
    tokens: given.tokens ?? cognitoVerifier({ clientId: env["CLIENT_ID"] ?? "", now: clock, region: env["AWS_REGION"] ?? "", userPoolId: env["USER_POOL_ID"] ?? "" })
  };
}
