import type { App, WorkerEvent, WorkerResult } from "../../app";
import type { Authorizer, SocketApp } from "../../app/socket";
import { purgedGameOf, type StreamRecordLike } from "../../store/table";

/**
 * AWS events in, the application's neutral calls out, and the answers back. This is all a Lambda
 * entry does (`src/server/lambda/*.ts`): no rule, limit, retry or dependency lives here.
 */

/** API Gateway HTTP API (payload version 2). The gateway's JWT authorizer has already checked the token; who it names is read from the claims and from nowhere else. */
export interface HttpEvent {
  readonly body?: string | null;
  /** API Gateway lowercases the names. */
  readonly headers?: Readonly<Record<string, string | undefined>>;
  readonly isBase64Encoded?: boolean;
  readonly rawPath?: string;
  readonly requestContext?: {
    readonly authorizer?: { readonly jwt?: { readonly claims?: Readonly<Record<string, unknown>> } };
    readonly http?: { readonly method?: string };
  };
}

export interface HttpResult {
  readonly body: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly statusCode: number;
}

const headers = { "cache-control": "no-store", "content-type": "application/json" } as const;

/** The part of Lambda's context object the log line reads. */
export interface LambdaContext {
  readonly awsRequestId?: string;
}

/** One route per action, `POST /<Action>`. CORS is set on the API (infra), for the site's origin only. */
export const httpAdapter = (app: App) => {
  // The first request of this execution environment is its cold start.
  let served = false;
  return async (event: HttpEvent, context?: LambdaContext): Promise<HttpResult> => {
    // The local server's test seam for seeded dice never works here: a caller who sends it is told so, and nothing runs.
    if (event.headers?.["x-dev-seed"] !== undefined)
      return { body: JSON.stringify({ code: "malformed" }), headers, statusCode: 400 };
    const sub = event.requestContext?.authorizer?.jwt?.claims?.["sub"];
    const text = event.body ?? "";
    const cold = !served;
    served = true;
    const reply = await app.http({
      action: (event.rawPath ?? "").replace(/^\//u, ""),
      body: event.isBase64Encoded === true ? Buffer.from(text, "base64").toString("utf8") : text,
      cold,
      method: event.requestContext?.http?.method ?? "",
      requestId: context?.awsRequestId,
      sub: typeof sub === "string" ? sub : undefined
    });
    return { body: JSON.stringify(reply.body), headers, statusCode: reply.status };
  };
};

/** The one-minute EventBridge rule, or a direct invoke naming a game: `{ "gameId": "..." }`. */
export const turnAdapter =
  (app: App) =>
  (event: { readonly gameId?: string; readonly source?: string }): ReturnType<App["sweep"]> =>
    app.sweep(event);

/**
 * The worker Lambda, invoked by the job state machine with `{ kind, gameId, turnNumber? }` read
 * from a JOB item (`setup`, `resolve`), or by its Catch with `{ kind: "fail", gameId, turnNumber?,
 * error }`. A thrown error fails the task, and the state machine retries it.
 */
export const workerAdapter =
  (app: App) =>
  (event: WorkerEvent): Promise<WorkerResult> =>
    app.work(event);

/** API Gateway WebSocket API: one Lambda serves `$connect`, `$disconnect` and `$default`. */
export interface SocketEvent {
  readonly body?: string | null;
  readonly requestContext?: {
    readonly authorizer?: { readonly principalId?: unknown };
    readonly connectionId?: string;
    readonly domainName?: string;
    readonly routeKey?: string;
    readonly stage?: string;
  };
}

export interface SocketResult {
  readonly statusCode: number;
}

export const socketAdapter =
  (socket: SocketApp) =>
  async (event: SocketEvent): Promise<SocketResult> => {
    const context = event.requestContext;
    const connectionId = context?.connectionId;
    if (connectionId === undefined || connectionId === "") return { statusCode: 400 };
    switch (context?.routeKey) {
      case "$connect":
        socket.connect();
        return { statusCode: 200 };
      case "$disconnect":
        await socket.disconnect(connectionId);
        return { statusCode: 200 };
      default: {
        const sub = context?.authorizer?.principalId;
        // The endpoint is this very API and stage, read from the event (the Lambda cannot name its own API in its environment without a cycle).
        const answer = await socket.message({
          connectionId,
          data: event.body ?? undefined,
          sub: typeof sub === "string" ? sub : undefined,
          via: `https://${context?.domainName ?? ""}/${context?.stage ?? ""}`
        });
        return { statusCode: answer === "ok" ? 200 : 403 };
      }
    }
  };

/**
 * The Lambda authorizer of `$connect`. Browsers cannot set headers on a WebSocket, so the token
 * travels in the query string: `wss://.../<stage>?token=<Cognito id token>`. The token is never
 * logged, and no access log is enabled for the stage, so the URL is kept nowhere. Tokens last an
 * hour and a socket may outlive that; the token is checked only at connect.
 */
export interface AuthorizerEvent {
  readonly methodArn?: string;
  readonly queryStringParameters?: Readonly<Record<string, string | undefined>> | null;
}

export interface AuthorizerResult {
  readonly policyDocument: {
    readonly Statement: readonly { readonly Action: string; readonly Effect: "Allow"; readonly Resource: string }[];
    readonly Version: "2012-10-17";
  };
  readonly principalId: string;
}

/** The Allow policy naming the player, or throws "Unauthorized" (API Gateway answers 401 and the connection is never made). */
export const authorizerAdapter =
  (socket: Authorizer) =>
  async (event: AuthorizerEvent): Promise<AuthorizerResult> => {
    const sub = await socket.authorize(event.queryStringParameters?.["token"]);
    if (sub === undefined || event.methodArn === undefined) throw new Error("Unauthorized");
    return {
      policyDocument: {
        Statement: [{ Action: "execute-api:Invoke", Effect: "Allow", Resource: event.methodArn }],
        Version: "2012-10-17"
      },
      principalId: sub
    };
  };

/** DynamoDB Streams, filtered (by the stack) to the deletions the table makes when a game's 90 days are up. */
export interface StreamEvent {
  readonly Records: readonly (StreamRecordLike & {
    readonly dynamodb?: StreamRecordLike["dynamodb"] & { readonly SequenceNumber?: string };
  })[];
}

export const purgeAdapter =
  (app: App) =>
  async (
    event: StreamEvent
  ): Promise<{ readonly batchItemFailures: readonly { readonly itemIdentifier: string }[] }> => {
    const games = event.Records.flatMap((record) => {
      const game = purgedGameOf(record);
      return game === undefined ? [] : [{ ...game, id: record.dynamodb?.SequenceNumber ?? "" }];
    });
    return { batchItemFailures: (await app.purge(games)).failed.map((itemIdentifier) => ({ itemIdentifier })) };
  };
