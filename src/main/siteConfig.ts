/**
 * The site's online settings. A build may carry them (`VITE_*` at build time: the local server, the
 * e2e build); a deployed site gets them from `/config.json`, which CloudFront answers with the stage's
 * own addresses (infra/lib/static-site-stack.ts), so one build serves every stage. The file only fills
 * what the build left empty, and only these keys.
 */
export type SiteEnv = Readonly<Record<string, string | undefined>>;

const servedKeys = [
  "VITE_API_URL",
  "VITE_AUTH_CLIENT_ID",
  "VITE_AUTH_DOMAIN",
  "VITE_SOCKET_URL",
  "VITE_RUM_APP_ID",
  "VITE_RUM_IDENTITY_POOL_ID",
  "VITE_RUM_REGION"
] as const;

const buildEnv = (): SiteEnv => (import.meta as unknown as { readonly env?: SiteEnv }).env ?? {};

let current: SiteEnv | undefined;

/** The settings in force: the build's, with the served file's laid over the empty ones once it has loaded. */
export const siteEnv = (): SiteEnv => current ?? buildEnv();

/** One setting, trimmed; empty when it is not set. */
export const siteValue = (key: string): string => (siteEnv()[key] ?? "").trim();

/** The build's values, with each empty allowed key filled from the served file (anything else in it is ignored). */
export function overlaySiteConfig(build: SiteEnv, served: unknown): SiteEnv {
  if (typeof served !== "object" || served === null) return build;
  const filled: Record<string, string> = {};
  for (const key of servedKeys) {
    const value = (served as Record<string, unknown>)[key];
    if (typeof value === "string" && value.trim() !== "" && (build[key] ?? "").trim() === "")
      filled[key] = value.trim();
  }
  return { ...build, ...filled };
}

/** Reads `/config.json` once, before the first screen. Missing, offline or not JSON: the build's own values stand. */
export async function loadSiteConfig(
  fetchConfig: (url: string) => Promise<Response> = (url) => fetch(url, { cache: "no-cache" }),
  url = `${buildEnv()["BASE_URL"] ?? "/"}config.json`
): Promise<void> {
  try {
    const response = await fetchConfig(url);
    if (!response.ok || !(response.headers.get("content-type") ?? "").includes("json")) return;
    current = overlaySiteConfig(buildEnv(), await response.json());
  } catch {
    // No file (a local build), offline, or a gate page: online play is simply not offered.
  }
}

/** Tests: forget what was loaded. */
export function resetSiteConfig(): void {
  current = undefined;
}
