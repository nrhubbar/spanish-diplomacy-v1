import type { ApiInput } from "../../../api/call";
import type { PushSender } from "../../pwa/push";
import type { Remote } from "../../remote";
import { forgetLastGame } from "./joinLink";

/**
 * The two push calls, from the build's own address and the player's token, written and read by the
 * API's generated client (loaded on first use): the remote client has no method for
 * CreatePushSubscription and DeletePushSubscription. Both reject on anything but a success, as `PushSender` asks.
 */
export function pushSender(
  remote: Pick<Remote, "auth" | "config">,
  send: typeof fetch = (input, init) => fetch(input, init)
): PushSender {
  const root = remote.config.apiUrl.replace(/\/+$/u, "");
  const call = async <Action extends "CreatePushSubscription" | "DeletePushSubscription">(
    action: Action,
    body: ApiInput<Action>
  ): Promise<void> => {
    const header = await remote.auth.header();
    if (header === undefined) throw new Error("signed out");
    const { callApi } = await import("../../../api/call");
    const answer = await callApi(action, body, async (path, text) => {
      const reply = await send(`${root}${path}`, {
        body: text,
        headers: { authorization: header, "content-type": "application/json" },
        method: "POST"
      });
      return { status: reply.status, text: await reply.text().catch(() => "") };
    });
    if (answer.kind !== "ok") throw new Error(`push call refused (${String(answer.status)})`);
  };
  return {
    create: (subscription) =>
      call("CreatePushSubscription", { endpoint: subscription.endpoint, keys: { ...subscription.keys } }),
    remove: (endpoint) => call("DeletePushSubscription", { endpoint })
  };
}

/** Signs out: this browser's push subscription goes first, while the token can still ask the server to drop it. */
export async function signOutOf(remote: Remote): Promise<void> {
  try {
    const push = await import("../../pwa/push");
    await push.disablePush(push.browserPushHost(), pushSender(remote), { always: true });
  } catch {
    // Signing out never waits on, or fails for, a notification.
  }
  forgetLastGame();
  remote.auth.signOut();
}

/** Once after sign-in: this browser's subscription is sent again (it does nothing unless the device is already subscribed). */
export async function refreshPushFor(remote: Remote): Promise<void> {
  try {
    const push = await import("../../pwa/push");
    await push.refreshPush(push.browserPushHost(), pushSender(remote));
  } catch {
    // Quiet: the next sign-in tries again.
  }
}
