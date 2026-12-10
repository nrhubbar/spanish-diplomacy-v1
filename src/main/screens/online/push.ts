import type { PushSender } from "../../pwa/push";
import type { Remote } from "../../remote";
import { forgetLastGame } from "./joinLink";

/**
 * The two push calls, from the build's own address and the player's token with a plain `fetch`: the
 * remote client has no method for CreatePushSubscription and DeletePushSubscription. They could
 * move into it later. Both reject on anything but a 200, as `PushSender` asks.
 */
export function pushSender(
  remote: Pick<Remote, "auth" | "config">,
  send: typeof fetch = (input, init) => fetch(input, init)
): PushSender {
  const root = remote.config.apiUrl.replace(/\/+$/u, "");
  const call = async (action: string, body: object): Promise<void> => {
    const header = await remote.auth.header();
    if (header === undefined) throw new Error("signed out");
    const reply = await send(`${root}/${action}`, {
      body: JSON.stringify(body),
      headers: { authorization: header, "content-type": "application/json" },
      method: "POST"
    });
    if (reply.status !== 200) throw new Error(`push call refused (${String(reply.status)})`);
  };
  return {
    create: (subscription) => call("CreatePushSubscription", subscription),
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
