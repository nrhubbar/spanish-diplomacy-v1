import { z } from "zod";
import { refuse } from "../http/actions";
import type { Caller, Deps, Reply } from "../http/types";
import { allowedEndpoint, maxEndpointLength } from "./endpoint";
import { subscriptionLimit } from "./store";
import { validKeys } from "./webpush";

/**
 * The two push actions. Identity is the token's (`caller.playerId`); the body names only the
 * device's own subscription, and unknown keys are dropped.
 */
const key = z.string().min(1).max(200).regex(/^[A-Za-z0-9_-]+$/u);
export const pushSchemas = {
  CreatePushSubscription: z.object({ endpoint: z.string().min(1).max(maxEndpointLength), keys: z.object({ auth: key, p256dh: key }) }),
  DeletePushSubscription: z.object({ endpoint: z.string().min(1).max(maxEndpointLength) })
} as const;

const ok = (body: unknown): Reply => ({ body, status: 200 });
const malformed = (): Reply => refuse("malformed");

export async function createPushSubscription(deps: Deps, caller: Caller, input: unknown): Promise<Reply> {
  const body = pushSchemas.CreatePushSubscription.safeParse(input ?? {});
  if (!body.success) return malformed();
  const { endpoint, keys } = body.data;
  if (deps.push === undefined) return refuse("unavailable");
  const url = allowedEndpoint(endpoint);
  if (url === undefined) return refuse("endpoint-not-allowed");
  if (!validKeys(keys)) return malformed();
  const result = await deps.push.add(caller.playerId, { auth: keys.auth, endpoint: url.href, p256dh: keys.p256dh }, deps.now(), subscriptionLimit);
  return result === "too-many" ? refuse("too-many-subscriptions") : ok({ ok: true });
}

export async function deletePushSubscription(deps: Deps, caller: Caller, input: unknown): Promise<Reply> {
  const body = pushSchemas.DeletePushSubscription.safeParse(input ?? {});
  if (!body.success) return malformed();
  if (deps.push === undefined) return refuse("unavailable");
  // Forgetting what is not there is the same answer: the caller cannot probe for another's.
  await deps.push.remove(caller.playerId, allowedEndpoint(body.data.endpoint)?.href ?? body.data.endpoint);
  return ok({ ok: true });
}
