import type { GameId, PlayerId } from "../../main/game/types";
import type { GameStore } from "../store/port";
import { allowedEndpoint } from "./endpoint";
import type { PushStore, PushSubscription } from "./store";
import { encryptPayload, vapidAuthorization, type VapidKeys } from "./webpush";

/** What the push service answers; nothing else of the response is read. */
export interface PushResponse {
  /** Never read: cancelled so the connection is freed at once. */
  readonly body?: { readonly cancel: () => Promise<void> | void } | null;
  readonly status: number;
}
export type PushFetch = (
  url: string,
  init: {
    readonly body: Buffer;
    readonly headers: Readonly<Record<string, string>>;
    readonly method: "POST";
    readonly redirect: "manual";
    readonly signal: AbortSignal;
  }
) => Promise<PushResponse>;

export interface NotifyDeps {
  readonly fetch: PushFetch;
  /** Counts only. Never an endpoint, a key or a player. */
  readonly log: (line: Readonly<Record<string, unknown>>) => void;
  readonly now: () => number;
  readonly push: PushStore;
  readonly stage: string;
  readonly store: GameStore;
  /** The VAPID `sub` claim: a mailto: or https: address the push service can reach the sender at. */
  readonly subject: string;
  /** Loaded lazily (Secrets Manager at the first need), and kept by the caller. */
  readonly vapid: () => Promise<VapidKeys>;
  /** Stops every send of this game early (the invocation's shared budget ran out). */
  readonly signal?: AbortSignal;
  /** Most sends in flight at once. Default 5. */
  readonly concurrency?: number;
  /** One push service call may take this long. Default 1000. */
  readonly sendTimeoutMs?: number;
  /** The whole fan-out may hold up the turn this long. Default 1500. */
  readonly totalTimeoutMs?: number;
}

/** `turn`: a new turn has opened and awaits orders. `final`: the last turn resolved and the game is over. */
export type NotificationKind = "final" | "turn";
export interface NotificationPayload {
  readonly gameId: string;
  readonly kind: NotificationKind;
  readonly turnNumber: number;
}

export interface NotifySummary {
  readonly failed: number;
  readonly removed: number;
  readonly sent: number;
}

/** The three things the payload may say. Wording belongs to the service worker. */
export function payloadFor(
  gameId: GameId,
  turn: { readonly ended: boolean; readonly nextTurn: number; readonly resolvedTurn: number }
): NotificationPayload {
  return turn.ended
    ? { gameId, kind: "final", turnNumber: turn.resolvedTurn }
    : { gameId, kind: "turn", turnNumber: turn.nextTurn };
}

async function sendOne(
  deps: NotifyDeps,
  keys: VapidKeys,
  subscription: PushSubscription,
  body: Uint8Array,
  signal: AbortSignal
): Promise<"failed" | "gone" | "sent"> {
  // The list is checked again at the moment of the call, so an old row cannot widen it.
  const url = allowedEndpoint(subscription.endpoint);
  if (url === undefined) return "gone";
  const encrypted = encryptPayload(body, subscription);
  const response = await deps.fetch(url.href, {
    body: encrypted,
    headers: {
      Authorization: vapidAuthorization(url, keys, deps.subject, deps.now()),
      "Content-Encoding": "aes128gcm",
      "Content-Length": String(encrypted.length),
      "Content-Type": "application/octet-stream",
      TTL: "86400",
      Urgency: "normal"
    },
    method: "POST",
    redirect: "manual",
    signal
  });
  // Only the status matters: the body is let go unread. One that cannot be cancelled has nothing to free, and is not a failure.
  try {
    await response.body?.cancel();
  } catch {
    // As above.
  }
  // 403 is a push service refusing this subscription's key: as dead as gone.
  if (response.status === 404 || response.status === 410 || response.status === 403) return "gone";
  return response.status >= 200 && response.status < 300 ? "sent" : "failed";
}

/**
 * Tells every human of a game that a turn resolved: one notification each device, saying only the
 * game, the turn and which of two kinds it is. Never throws and never waits longer than
 * `totalTimeoutMs`: a push service that stalls costs its own call (aborted at `sendTimeoutMs`),
 * not the turn. A subscription the push service calls gone (404 or 410) is deleted.
 */
export async function sendTurnNotifications(
  deps: NotifyDeps,
  turn: { readonly ended: boolean; readonly gameId: GameId; readonly nextTurn: number; readonly resolvedTurn: number }
): Promise<NotifySummary> {
  const everything = new AbortController();
  const total = deps.totalTimeoutMs ?? 1500;
  let timer: NodeJS.Timeout | undefined;
  const counts = { failed: 0, removed: 0, sent: 0 };
  // What kinds of thing went wrong, by error class only: never a message, an endpoint or a key.
  const errors: Record<string, number> = {};
  const noted = (error: unknown): void => {
    const name = (error instanceof Error ? error.name : "NotAnError").slice(0, 40);
    errors[name] = (errors[name] ?? 0) + 1;
  };
  const stop = deps.signal === undefined ? everything.signal : AbortSignal.any([deps.signal, everything.signal]);
  const run = async (): Promise<void> => {
    const stored = await deps.store.loadGame(turn.gameId, { now: deps.now(), turns: "none" });
    if (stored === undefined) return;
    const players = [
      ...new Set(Object.values(stored.record.seats).flatMap((seat) => (seat.kind === "human" ? [seat.playerId] : [])))
    ] as PlayerId[];
    const jobs = (
      await Promise.all(
        players.map(async (playerId) =>
          (await deps.push.list(playerId)).map((subscription) => ({ playerId, subscription }))
        )
      )
    ).flat();
    if (jobs.length === 0) return;
    const keys = await deps.vapid();
    const body = Buffer.from(JSON.stringify(payloadFor(turn.gameId, turn)));
    const limit = Math.max(1, deps.concurrency ?? 5);
    let next = 0;
    const worker = async (): Promise<void> => {
      for (let index = next++; index < jobs.length && !stop.aborted; index = next++) {
        const job = jobs[index];
        if (job === undefined) continue;
        const own = AbortSignal.any([stop, AbortSignal.timeout(deps.sendTimeoutMs ?? 1000)]);
        try {
          const result = await sendOne(deps, keys, job.subscription, body, own);
          if (result === "gone") {
            counts.removed += 1;
            await deps.push.remove(job.playerId, job.subscription.endpoint);
          } else counts[result] += 1;
        } catch (error) {
          counts.failed += 1;
          noted(error);
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(limit, jobs.length) }, worker));
  };
  const expiry = new Promise<"late">((resolve) => {
    timer = setTimeout(() => {
      resolve("late");
    }, total);
  });
  try {
    const outcome = await Promise.race([run().then(() => "done" as const), expiry]);
    if (outcome === "late") everything.abort();
  } catch (error) {
    counts.failed += 1;
    noted(error);
  } finally {
    clearTimeout(timer);
  }
  const summary: NotifySummary = { ...counts };
  deps.log({
    action: "notify",
    ...summary,
    ...(Object.keys(errors).length === 0 ? {} : { errors }),
    gameId: turn.gameId,
    stage: deps.stage,
    turn: turn.resolvedTurn
  });
  return summary;
}
