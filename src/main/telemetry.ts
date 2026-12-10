/**
 * Named product events (game created, joined, turn sent, report opened, install tapped) for
 * CloudWatch RUM. RUM and its wrapper load on demand, and only in a build that has RUM set up, so
 * a build without it, and the first load, carry none of it. `rum.ts` drops any name or key not on its allow-list.
 */
export function record(name: string, data: Readonly<Record<string, string | number>> = {}): void {
  if (((import.meta.env as Record<string, string | undefined>)["VITE_RUM_APP_ID"] ?? "") === "") return;
  void import("./remote/rum")
    .then(({ recordEvent }) => {
      recordEvent(name, data);
    })
    .catch(() => undefined);
}
