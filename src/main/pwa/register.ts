import { WORKER_PATH } from "./manifest";

/** The part of `navigator` the registration uses. */
export interface WorkerHost {
  readonly serviceWorker?: {
    register: (url: string, options: { scope: string; updateViaCache: "none" }) => Promise<unknown>;
  };
}

/**
 * Registers the offline worker. A production page only: the dev server and the e2e build serve
 * modules a worker would hold stale, so `enabled` is false there. A failure leaves the game
 * working online as before.
 */
export async function registerWorker(host: WorkerHost, enabled: boolean): Promise<boolean> {
  if (!enabled || host.serviceWorker === undefined) return false;
  try {
    await host.serviceWorker.register(WORKER_PATH, { scope: "/", updateViaCache: "none" });
    return true;
  } catch {
    return false;
  }
}
