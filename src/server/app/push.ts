import type { CommittedTurn } from "../turn/resolve";
import { sendTurnNotifications, type NotifyDeps } from "../notify/send";
import { vapidKeys, type VapidKeys } from "../notify/webpush";
import type { Clock, GameStore, Log, PushSender, PushStore, Secrets, Settings } from "./ports";

/** The VAPID keys from the private key in the secret (base64url, 32 bytes), read once and kept. A failed read is tried again next time. */
export function vapidFromSecret(secretId: string, secrets: Secrets): () => Promise<VapidKeys> {
  let loaded: Promise<VapidKeys> | undefined;
  return () => {
    loaded ??= secrets.read(secretId).then((text) => vapidKeys(text.trim()));
    loaded.catch(() => {
      loaded = undefined;
    });
    return loaded;
  };
}

export interface PushEnvironment {
  readonly clock: Clock;
  readonly log: Log;
  readonly push: PushStore;
  readonly sender: PushSender;
  readonly secrets: Secrets;
  readonly settings: Settings;
  readonly store: GameStore;
}

export interface PushNotifier {
  /** Starts this turn's notifications and returns at once: a turn never waits for a push service. */
  readonly afterCommit: (turn: CommittedTurn) => Promise<void>;
  /**
   * Waits for everything started so far, for at most the shared budget, then cuts off what is left.
   * A Lambda calls it once before it returns (the process is frozen after), so a sweep of fifty
   * games adds the budget once, not fifty times.
   */
  readonly settle: () => Promise<void>;
}

/** Push for the turn and game applications, or nothing when the settings name no key. Nothing it does throws. */
export function pushNotifier(env: PushEnvironment): PushNotifier | undefined {
  const { webPush } = env.settings;
  if (webPush === undefined) return undefined;
  const base = {
    fetch: env.sender,
    log: env.log,
    now: env.clock,
    push: env.push,
    stage: env.settings.stage,
    store: env.store,
    subject: webPush.subject,
    vapid: vapidFromSecret(webPush.secretId, env.secrets)
  } satisfies Omit<NotifyDeps, "signal">;
  let cutoff = new AbortController();
  const pending = new Set<Promise<unknown>>();
  return {
    afterCommit: (turn) => {
      const started = sendTurnNotifications({ ...base, signal: cutoff.signal }, turn).catch(() => undefined);
      pending.add(started);
      void started.finally(() => pending.delete(started));
      return Promise.resolve();
    },
    settle: async () => {
      let timer: NodeJS.Timeout | undefined;
      const late = new Promise<void>((resolve) => {
        timer = setTimeout(resolve, webPush.budgetMs ?? 3000);
      });
      await Promise.race([Promise.allSettled([...pending]), late]);
      clearTimeout(timer);
      cutoff.abort();
      cutoff = new AbortController();
      pending.clear();
    }
  };
}
