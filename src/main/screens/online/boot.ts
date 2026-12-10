import { OnlineProvider } from "./OnlineProvider";

/**
 * What online play and monitoring need at start, in one lazy module so the first chunk carries one
 * import for them: the provider of the online state, the early load of the online client (a return
 * from Google's page, `?code=`, or a shared link, `?join=`: the code leaves the address early), and
 * monitoring, which starts after the first paint and after that address is clean.
 */
export { OnlineProvider };

const hasValue = (key: string): boolean => ((import.meta.env as Record<string, string | undefined>)[key] ?? "") !== "";

export function startOnlineBoot(search: string): void {
  const early = /[?&](code|join)=/u.test(search);
  const ready = early
    ? import("../../remote").then(({ loadRemote }) => loadRemote()).catch(() => undefined)
    : Promise.resolve(undefined);
  if (!hasValue("VITE_RUM_APP_ID")) return;
  void ready
    .then(
      () =>
        new Promise<void>((resolve) => {
          window.setTimeout(resolve, 0);
        })
    )
    .then(() => import("../../remote/rum"))
    .then(({ startRumFromEnv }) => startRumFromEnv())
    .catch(() => undefined);
}
