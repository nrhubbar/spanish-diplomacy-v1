import type { z } from "zod";
import type { ChatRefusal, DiplomacyRefusal, Refusal } from "../engine/types";
import type { ApiRequest } from "../game/api";
import type { OnlineRefusal } from "../game/client";
import type { AuthPort } from "./auth";
import { knownCode, refusalSchema, replies, type Action, type WireSaved } from "./wire";

/**
 * `POST <apiUrl>/<Action>` with JSON and the player's token. A reply is parsed with Zod before
 * anything uses it. `busy` (503) and a failed network call are tried again with growing, jittered
 * waits, a few times only: every action here is safe to repeat (a save carries its revision and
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

export interface Transport {
  /** `keepalive`: one try that outlives the page (for a save as the page closes). */
  readonly call: <Name extends Action>(
    action: Name,
    body: ApiRequest<Name>,
    options?: { readonly keepalive?: true }
  ) => Promise<Outcome<z.infer<(typeof replies)[Name]>>>;
}

/** An action that makes something new: a lost reply may hide a game already made, so a network error is not retried. */
const notRepeatedOnNetworkError: ReadonlySet<Action> = new Set(["CreateGame"]);

export const defaultRetry = { attempts: 4, baseMs: 400, maxMs: 5000 } as const;

export function createTransport({
  apiUrl,
  auth,
  fetch: send,
  random = Math.random,
  retry = defaultRetry,
  sleep = (ms) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    })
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
    let reply: Response;
    let json: unknown;
    try {
      reply = await send(`${root}/${action}`, {
        body: JSON.stringify(body),
        headers: { authorization: header, "content-type": "application/json" },
        method: "POST",
        ...(keepalive ? { keepalive: true } : {})
      });
      json = await reply.json().catch(() => undefined);
    } catch {
      return { ...fail("network"), retry: true };
    }
    // The gateway's authorizer answers a forged, expired or missing token with 401 and no code of ours.
    // One forced refresh first: the token may only have run out a moment ago.
    if (reply.status === 401) {
      if (!renewed.done && auth.renew !== undefined) {
        renewed.done = true;
        if (await auth.renew().catch(() => false)) return once(action, body, keepalive, renewed);
      }
      auth.expire();
      return fail("signed-out");
    }
    if (reply.ok) {
      const parsed = replies[action].safeParse(json);
      return parsed.success ? { ok: true, value: parsed.data } : fail("bad-response");
    }
    const refused = refusalSchema.safeParse(json);
    if (!refused.success)
      return reply.status === 503 || reply.status === 429
        ? { ...fail("busy"), retry: true }
        : fail(reply.status === 403 ? "not-your-seat" : "bad-response");
    const { code, refusal, retryable, saved } = refused.data;
    // The engine's own reason an order was turned down travels with `bad-orders`.
    // A treaty command's refusals (the engine's `bad-treaty`, and the two it also names on their own) come as the local host gives them.
    const treaty = code === "bad-treaty" || code === "draft-changed" || code === "party-committed";
    const known = code === "bad-orders" || code === "bad-chat" || treaty ? "malformed" : knownCode(code);
    const extra = {
      ...(code === "bad-chat" && refusal !== undefined ? { badChat: refusal as ChatRefusal } : {}),
      ...(code === "bad-orders" && refusal !== undefined ? { badOrders: refusal as Refusal } : {}),
      ...(treaty ? { badTreaty: (refusal ?? { code }) as DiplomacyRefusal } : {}),
      ...(saved === undefined ? {} : { saved: saved as WireSaved })
    };
    return { ...fail(known, extra), ...(known === "busy" || retryable === true ? { retry: true as const } : {}) };
  }

  return {
    call: async <Name extends Action>(
      action: Name,
      body: ApiRequest<Name>,
      options: { readonly keepalive?: true } = {}
    ): Promise<Outcome<z.infer<(typeof replies)[Name]>>> => {
      const renewed = { done: false };
      for (let attempt = 1; ; attempt += 1) {
        const { retry: again, ...outcome } = await once(action, body, options.keepalive === true, renewed);
        const last =
          again !== true ||
          options.keepalive === true ||
          attempt >= retry.attempts ||
          (!outcome.ok && outcome.refusal.code === "network" && notRepeatedOnNetworkError.has(action));
        if (last)
          return (attempt > 1 && !outcome.ok ? { ...outcome, retried: true } : outcome) as Outcome<
            z.infer<(typeof replies)[Name]>
          >;
        await sleep(Math.min(retry.maxMs, retry.baseMs * 2 ** (attempt - 1)) * (0.5 + random() / 2));
      }
    }
  };
}
