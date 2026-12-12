import { callApi, type ApiDocument, type ApiInput, type ApiName, type ApiOutput } from "../../api/call";
import type { ChatRefusal, DiplomacyRefusal, Refusal } from "../engine/types";
import type { OnlineRefusal } from "../game/client";
import type { AuthPort } from "./auth";
import { isSaved, knownCode, type WireSaved } from "./wire";

/**
 * `POST <apiUrl>/<Action>` with JSON and the player's token. The request is written and the reply
 * read by the API's generated client (`src/api/call.ts`, from the Smithy model in `model/`) before
 * anything uses it. `busy` (503) and a failed network call (or one that takes longer than
 * `timeoutMs`) are tried again with growing, jittered waits, a few times only: every action here is safe to repeat (a save carries its revision and
 * turn, a seat taken twice is the same seat).
 */

export interface TransportOptions {
  readonly apiUrl: string;
  readonly auth: AuthPort;
  readonly fetch: typeof fetch;
  /** 0..1, for the jitter. */
  readonly random?: () => number;
  readonly retry?: { readonly attempts: number; readonly baseMs: number; readonly maxMs: number };
  readonly sleep?: (ms: number) => Promise<void>;
  /** How long one try may take before it is given up as a network failure (and tried again like one). Default 15 s. */
  readonly timeoutMs?: number;
  /** The signal that ends a try after `ms`. Default `timeoutSignal` (below); tests pass their own. */
  readonly timeoutSignal?: (ms: number) => AbortSignal;
}

export type Outcome<T> =
  | { readonly ok: true; readonly value: T }
  /** `saved` is the server's own copy of the seat's orders, sent with `stale-revision`. */
  | {
      readonly ok: false;
      readonly refusal: OnlineRefusal;
      readonly badOrders?: Refusal;
      /** The engine's reason a talk command was turned down. */ readonly badChat?: ChatRefusal;
      /** The engine's reason a treaty command was turned down, as the local host gives it. */ readonly badTreaty?: DiplomacyRefusal;
      readonly saved?: WireSaved;
      /** Not the first try: an earlier one may have been done by the server. */ readonly retried?: true;
    };

/** The actions this client calls: every one but the push subscriptions, which the browser's push code sends. */
export type Action = Exclude<ApiName, "CreatePushSubscription" | "DeletePushSubscription">;

/** A member as the client may give it: read-only lists, and the engine's own shapes where the model has a document. */
type Given<Value> = [ApiDocument] extends [Value]
  ? unknown
  : [ApiDocument[]] extends [Exclude<Value, undefined>]
    ? readonly unknown[] | Extract<Value, undefined>
    : Exclude<Value, undefined> extends readonly (infer Item)[]
      ? readonly Item[] | Extract<Value, undefined>
      : Value;

/** What the client sends for an action: the model's input. */
export type ApiRequest<Name extends ApiName> = { readonly [Key in keyof ApiInput<Name>]: Given<ApiInput<Name>[Key]> };

/** What a good reply holds, as the model has it. */
export type ApiReply<Name extends ApiName> = ApiOutput<Name>;

export interface Transport {
  /** `keepalive`: one try that outlives the page (for a save as the page closes). */
  readonly call: <Name extends Action>(
    action: Name,
    body: ApiRequest<Name>,
    options?: { readonly keepalive?: true }
  ) => Promise<Outcome<ApiReply<Name>>>;
}

/** An action that makes something new: a lost reply may hide a game already made, so a network error is not retried. */
const notRepeatedOnNetworkError: ReadonlySet<Action> = new Set(["CreateGame"]);

export const defaultRetry = { attempts: 4, baseMs: 400, maxMs: 5000 } as const;
export const defaultTimeoutMs = 15_000;

/**
 * A signal that aborts after `ms`: `AbortSignal.timeout` where the browser has it, else (Safari
 * before 16) an AbortController and a timer.
 */
export function timeoutSignal(
  ms: number,
  signals: { readonly timeout?: (ms: number) => AbortSignal } = AbortSignal
): AbortSignal {
  if (typeof signals.timeout === "function") return signals.timeout(ms);
  const controller = new AbortController();
  setTimeout(() => {
    controller.abort(new DOMException("The call took too long.", "TimeoutError"));
  }, ms);
  return controller.signal;
}

export function createTransport({
  apiUrl,
  auth,
  fetch: send,
  random = Math.random,
  retry = defaultRetry,
  sleep = (ms) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    }),
  timeoutMs = defaultTimeoutMs,
  timeoutSignal: signalAfter = (ms) => timeoutSignal(ms)
}: TransportOptions): Transport {
  const root = apiUrl.replace(/\/+$/u, "");
  const fail = (
    code: OnlineRefusal["code"],
    extra: { badChat?: ChatRefusal; badOrders?: Refusal; badTreaty?: DiplomacyRefusal; saved?: WireSaved } = {}
  ): Outcome<never> => ({ ok: false, refusal: { code }, ...extra });

  /** One try. `retry: true` means busy or unreachable. */
  async function once(
    action: Action,
    body: object,
    keepalive: boolean,
    renewed: { done: boolean }
  ): Promise<Outcome<unknown> & { readonly retry?: true }> {
    const header = await auth.header().catch(() => undefined);
    if (header === undefined) {
      // No token held: signed out, unless the refresh could not reach the network.
      return auth.state().kind === "signed-out" ? fail("signed-out") : { ...fail("network"), retry: true };
    }
    let answer: Awaited<ReturnType<typeof callApi>>;
    try {
      answer = await callApi(action, body as ApiInput<typeof action>, async (path, text) => {
        const reply = await send(`${root}${path}`, {
          body: text,
          headers: { authorization: header, "content-type": "application/json" },
          method: "POST",
          // A call that hangs (a phone's dropped line) gives up and is treated as a network failure, so later calls are not held behind it.
          signal: signalAfter(timeoutMs),
          ...(keepalive ? { keepalive: true } : {})
        });
        return { status: reply.status, text: await reply.text().catch(() => "") };
      });
    } catch {
      return { ...fail("network"), retry: true };
    }
    // The gateway's authorizer answers a forged, expired or missing token with 401 and no code of ours.
    // One forced refresh first: the token may only have run out a moment ago.
    if (answer.kind !== "ok" && answer.status === 401) {
      if (!renewed.done && auth.renew !== undefined) {
        renewed.done = true;
        if (await auth.renew().catch(() => false)) return once(action, body, keepalive, renewed);
      }
      auth.expire();
      return fail("signed-out");
    }
    if (answer.kind === "ok") return { ok: true, value: answer.value };
    if (answer.kind === "unreadable") return fail("bad-response");
    const { code, refusal, retryable, saved } = answer.fields;
    if (typeof code !== "string")
      return answer.status === 503 || answer.status === 429
        ? { ...fail("busy"), retry: true }
        : fail(answer.status === 403 ? "not-your-seat" : "bad-response");
    // The engine's own reason an order was turned down travels with `bad-orders`.
    // A treaty command's refusals (the engine's `bad-treaty`, and the two it also names on their own) come as the local host gives them.
    const treaty = code === "bad-treaty" || code === "draft-changed" || code === "party-committed";
    const known = code === "bad-orders" || code === "bad-chat" || treaty ? "malformed" : knownCode(code);
    const extra = {
      ...(code === "bad-chat" && refusal !== undefined ? { badChat: refusal as ChatRefusal } : {}),
      ...(code === "bad-orders" && refusal !== undefined ? { badOrders: refusal as Refusal } : {}),
      ...(treaty ? { badTreaty: (refusal ?? { code }) as DiplomacyRefusal } : {}),
      ...(isSaved(saved) ? { saved } : {})
    };
    return { ...fail(known, extra), ...(known === "busy" || retryable === true ? { retry: true as const } : {}) };
  }

  return {
    call: async <Name extends Action>(
      action: Name,
      body: ApiRequest<Name>,
      options: { readonly keepalive?: true } = {}
    ): Promise<Outcome<ApiReply<Name>>> => {
      const renewed = { done: false };
      for (let attempt = 1; ; attempt += 1) {
        const { retry: again, ...outcome } = await once(action, body, options.keepalive === true, renewed);
        const last =
          again !== true ||
          options.keepalive === true ||
          attempt >= retry.attempts ||
          (!outcome.ok && outcome.refusal.code === "network" && notRepeatedOnNetworkError.has(action));
        if (last)
          return (attempt > 1 && !outcome.ok ? { ...outcome, retried: true } : outcome) as Outcome<ApiReply<Name>>;
        await sleep(Math.min(retry.maxMs, retry.baseMs * 2 ** (attempt - 1)) * (0.5 + random() / 2));
      }
    }
  };
}
