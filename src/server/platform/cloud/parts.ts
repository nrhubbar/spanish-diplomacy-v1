import type { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import type { Clock, GameStore, Log, LogLevel, Platform, SocketPoster, TokenVerifier } from "../../app/ports";
import { logRank } from "../../app/ports";
import { cognitoVerifier } from "./cognito";
import { lazyPort } from "./lazy";

/** The environment the stacks set. Read in this folder, nowhere else. */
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
 * A setting the Lambda cannot run without. Read when the platform is built, at cold start, so a
 * stack that forgot one fails its first call loudly instead of running half configured.
 */
export function required(env: CloudEnv, name: string): string {
  const value = optional(env, name);
  if (value === undefined) throw new Error(`The setting ${name} is missing.`);
  return value;
}

/** A setting that turns a feature on; absent or empty, the feature is off. */
export function optional(env: CloudEnv, name: string): string | undefined {
  const value = env[name]?.trim();
  return value === undefined || value === "" ? undefined : value;
}

const levels: readonly string[] = ["debug", "info", "warn", "error"] satisfies LogLevel[];

/** `LOG_LEVEL`: `debug`, `info`, `warn` or `error`; absent is `info`. Anything else is `info` too, and says so once (`basics`). */
export function logLevel(env: CloudEnv): { readonly level: LogLevel; readonly unknown?: string } {
  const value = optional(env, "LOG_LEVEL") ?? "info";
  return levels.includes(value) ? { level: value as LogLevel } : { level: "info", unknown: value };
}

/**
 * What every Lambda has: the stage (`STAGE`, "dev" or "prod", logged on every line), the clock and
 * the log, which writes the lines at `LOG_LEVEL` and above (errors to the error stream).
 */
export function basics(env: CloudEnv): { readonly clock: Clock; readonly log: Log; readonly stage: string } {
  const { level: least, unknown } = logLevel(env);
  const stage = required(env, "STAGE");
  const log: Log = (line, level = "info") => {
    if (logRank[level] < logRank[least]) return;
    (level === "error" ? console.error : console.log)(JSON.stringify(line));
  };
  if (unknown !== undefined)
    log({ action: "Settings", outcome: "bad-log-level", stage, value: unknown.slice(0, 20) }, "warn");
  return { clock: Date.now, log, stage };
}

export interface TableParts {
  readonly store: GameStore;
  /** The one DynamoDB client, so games and push subscriptions marshal alike. */
  readonly table: () => Promise<DynamoDBDocumentClient>;
  readonly tableName: string;
}

/** The game table (`TABLE_NAME`). Its client is built at first use (`lazyPort`), so a Lambda pays only for what it touches. */
export function tableParts(env: CloudEnv, given: Given, log: Log): TableParts {
  const tableName = required(env, "TABLE_NAME");
  let client: Promise<DynamoDBDocumentClient> | undefined;
  const table = (): Promise<DynamoDBDocumentClient> =>
    (client ??= (
      given.client === undefined
        ? import("./client").then((module) => module.documentClient())
        : Promise.resolve(given.client)
    ).catch((error: unknown) => {
      client = undefined; // A failed load is tried again at the next call.
      throw error;
    }));
  const store = lazyPort(async () =>
    (await import("./dynamoStore")).createDynamoStore({ client: await table(), log, tableName })
  );
  return { store, table, tableName };
}

/** Posts to socket connections: through the gateway a call came in on, else the stack's own (`SOCKET_ENDPOINT`, absent where there is no socket push). */
export function socketPoster(endpoint: string | undefined, given: Given): SocketPoster {
  return given.sockets ?? lazyPort(async () => (await import("./gateway")).gatewayPoster(endpoint));
}

/** The Cognito pool a socket token must come from: `USER_POOL_ID`, `CLIENT_ID` and `AWS_REGION` (set by Lambda). */
export function cognitoTokens(env: CloudEnv, given: Given, clock: Clock): TokenVerifier {
  return (
    given.tokens ??
    cognitoVerifier({
      clientId: required(env, "CLIENT_ID"),
      now: clock,
      region: required(env, "AWS_REGION"),
      userPoolId: required(env, "USER_POOL_ID")
    })
  );
}

/** For a Lambda that takes no socket tokens (the gateway's authorizer checks them): every token is refused. */
export const noTokens: TokenVerifier = { verify: () => Promise.resolve(undefined) };
