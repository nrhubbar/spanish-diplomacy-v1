import type { ParsedRequest } from "../../main/game/api";
import { ok, refuse } from "../http/reply";
import type { Caller, Deps, Reply } from "../http/types";
import { allowedEndpoint } from "./endpoint";
import { subscriptionLimit } from "./store";
import { validKeys } from "./webpush";

/**
 * The two push actions. Identity is the token's (`caller.playerId`); the body names only the
 * device's own subscription.
 */

export async function createPushSubscription(
  deps: Deps,
  caller: Caller,
  { endpoint, keys }: ParsedRequest<"CreatePushSubscription">
): Promise<Reply> {
  if (deps.push === undefined) return refuse("unavailable");
  const url = allowedEndpoint(endpoint);
  if (url === undefined) return refuse("endpoint-not-allowed");
  if (!validKeys(keys)) return refuse("malformed");
  const subscription = { auth: keys.auth, endpoint: url.href, p256dh: keys.p256dh };
  const result = await deps.push.add(caller.playerId, subscription, deps.now(), subscriptionLimit);
  return result === "too-many" ? refuse("too-many-subscriptions") : ok({ ok: true });
}

export async function deletePushSubscription(
  deps: Deps,
  caller: Caller,
  { endpoint }: ParsedRequest<"DeletePushSubscription">
): Promise<Reply> {
  if (deps.push === undefined) return refuse("unavailable");
  // Forgetting what is not there is the same answer: the caller cannot probe for another's.
  await deps.push.remove(caller.playerId, allowedEndpoint(endpoint)?.href ?? endpoint);
  return ok({ ok: true });
}
