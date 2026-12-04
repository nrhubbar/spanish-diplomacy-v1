import { createHash } from "node:crypto";
import type { PlayerId } from "../../main/game/types";

/**
 * Push subscriptions, kept per player in the game table under their own partition so they never
 * touch a game's items: `PK = PUSH#<player>`, `SK = SUB#<hash of the endpoint>`. They carry the
 * table's `ttl` (180 days from the last time the browser registered), so a device that is never
 * seen again is forgotten. The table's indexes hold none of these (no index keys).
 */
export interface PushSubscription {
  readonly auth: string;
  readonly endpoint: string;
  readonly p256dh: string;
}

export type SubscribeResult = "added" | "refreshed" | "too-many";

export interface PushStore {
  /** Stores the subscription unless the player already holds `limit` others. The same endpoint again just refreshes it. */
  add(playerId: PlayerId, subscription: PushSubscription, now: number, limit: number): Promise<SubscribeResult>;
  list(playerId: PlayerId): Promise<readonly PushSubscription[]>;
  /** Forgets one subscription of this player; true if it existed. */
  remove(playerId: PlayerId, endpoint: string): Promise<boolean>;
}

/** Forgotten if the browser has not registered again in this long. */
export const subscriptionTtlSeconds = 180 * 24 * 60 * 60;
export const subscriptionLimit = 5;

export const hashOf = (endpoint: string): string => createHash("sha256").update(endpoint).digest("base64url");

export function createMemoryPushStore(): PushStore {
  const held = new Map<string, Map<string, PushSubscription>>();
  const of = (playerId: PlayerId): Map<string, PushSubscription> => {
    const existing = held.get(playerId);
    if (existing !== undefined) return existing;
    const fresh = new Map<string, PushSubscription>();
    held.set(playerId, fresh);
    return fresh;
  };
  return {
    add: (playerId, subscription, _now, limit) => {
      const mine = of(playerId);
      const key = hashOf(subscription.endpoint);
      const had = mine.has(key);
      if (!had && mine.size >= limit) return Promise.resolve("too-many");
      mine.set(key, subscription);
      return Promise.resolve(had ? "refreshed" : "added");
    },
    list: (playerId) => Promise.resolve([...of(playerId).values()]),
    remove: (playerId, endpoint) => Promise.resolve(of(playerId).delete(hashOf(endpoint)))
  };
}
