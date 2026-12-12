import type { PlayerId } from "../../main/game/types";
import { handle, isAction, statusOfCode } from "../http/handlers";
import type { RefusalCode } from "../http/reply";
import type { Deps } from "../http/types";

/**
 * The game's public actions, transport-neutral. A transport (API Gateway, the local server) has
 * already verified who is calling and gives only that: the verified subject, never a body field.
 * It says which action by name. Routing, the method, the body limit and the one log line of a
 * refused call are decided here.
 */
export interface HttpCall {
  /** The action's name (`CreateGame`). Anything else is "unknown-action". */
  readonly action: string;
  /** The request body as text (decoded by the transport). Empty is `{}`. */
  readonly body: string;
  /** The HTTP method: only POST plays. */
  readonly method: string;
  /** The verified subject of the caller's token, or nothing. */
  readonly sub: string | undefined;
  /** The host's id for the request (Lambda's `awsRequestId`), for the log line. */
  readonly requestId?: string | undefined;
  /** The first request this process serves (a Lambda cold start), for the log line. */
  readonly cold?: boolean;
}

export interface HttpReply {
  readonly body: unknown;
  readonly status: number;
}

/** Far above any real call (600 orders is about 200 KB). */
export const maxBodyBytes = 512 * 1024;

/** The verified subject, or nothing for one that cannot be a player id. */
const subject = (sub: string | undefined): PlayerId | undefined =>
  typeof sub === "string" && sub.length > 0 && sub.length <= 128 ? (sub as PlayerId) : undefined;

export function createHttp(deps: Deps): (call: HttpCall) => Promise<HttpReply> {
  return async (call) => {
    // A call refused before any action runs still logs its one line.
    // `unauthorized` (401) is the gateway's own refusal, before any action: not one of the model's codes.
    const refusal = (code: RefusalCode | "unauthorized", status: number): HttpReply => {
      deps.log({
        action: "none",
        durationMs: 0,
        outcome: code,
        stage: deps.stage,
        time: new Date(deps.now()).toISOString()
      });
      return { body: { code }, status };
    };
    const playerId = subject(call.sub);
    if (playerId === undefined) return refusal("unauthorized", 401);
    if (call.method !== "POST") return refusal("unknown-action", 405);
    if (!isAction(call.action)) return refusal("unknown-action", statusOfCode("unknown-action"));
    if (call.body.length > maxBodyBytes) return refusal("malformed", 413);
    let parsed: unknown;
    try {
      parsed = call.body === "" ? {} : JSON.parse(call.body);
    } catch {
      return refusal("malformed", statusOfCode("malformed"));
    }
    const context = {
      ...(call.requestId === undefined ? {} : { requestId: call.requestId }),
      ...(call.cold === true ? { cold: true } : {})
    };
    const reply = await handle(call.action, deps, { playerId }, parsed, context);
    return { body: reply.body, status: reply.status };
  };
}
