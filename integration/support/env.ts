/**
 * Which API the suite plays against, decided from the environment alone (no I/O), so the vitest
 * config, the global setup and the tests all agree. See integration/README.md.
 *
 *   INTEGRATION_TARGET   local (default) | dev
 *   INTEGRATION_STORE    local only: memory (default) | dynamo (DynamoDB Local; needs Java)
 *   INTEGRATION_API_URL, INTEGRATION_SOCKET_URL   dev only
 *   dev players, either ready-made Cognito id tokens ...
 *     INTEGRATION_TOKEN_1, INTEGRATION_TOKEN_2, INTEGRATION_TOKEN_3
 *   ... or credentials the suite signs in with (Cognito USER_PASSWORD_AUTH, no AWS credentials):
 *     INTEGRATION_COGNITO_CLIENT_ID, INTEGRATION_COGNITO_REGION (default us-east-1),
 *     INTEGRATION_USER_1_EMAIL / INTEGRATION_USER_1_PASSWORD, and 2, 3
 *   INTEGRATION_SLOW=1   dev only: also run the deadline suite on the real 10-minute timer (about 25 minutes)
 */

export type Env = Readonly<Record<string, string | undefined>>;

/** What a run can and cannot do; suites skip themselves on what is missing. */
export interface Capabilities {
  /** The server's clock can be sped up, so a 10-minute timer expires in seconds (the deadlines and idle-stop suites). */
  readonly fastClock: boolean;
  /** Most distinct signed-in people a suite may use at once. */
  readonly maxActors: number;
  /** Only call the API this many ms apart (the deployed API throttles at 10 calls a second). */
  readonly minGapMs: number;
  /** Run the deadline suite on the real timer (hours of wall clock on a real stage: opt-in). */
  readonly realTimers: boolean;
  /** `CreateGame` takes `x-dev-seed` (the local servers): a game's dice repeat. A deployed stage refuses the header, so the driver leaves it off. */
  readonly seeds: boolean;
  /** A WebSocket endpoint exists. */
  readonly socket: boolean;
}

export type Credentials = { readonly email: string; readonly password: string } | { readonly idToken: string };

export type Target =
  | { readonly kind: "skip"; readonly reason: string }
  | { readonly kind: "local"; readonly store: "dynamo" | "memory" }
  | {
      readonly kind: "dev";
      readonly apiUrl: string;
      readonly cognito?: { readonly clientId: string; readonly region: string };
      readonly people: readonly Credentials[];
      readonly realTimers: boolean;
      readonly socketUrl?: string;
    };

export function resolveTarget(env: Env): Target {
  const kind = env["INTEGRATION_TARGET"] ?? "local";
  if (kind === "local") {
    const store = env["INTEGRATION_STORE"] ?? "memory";
    if (store !== "memory" && store !== "dynamo")
      throw new Error(`INTEGRATION_STORE must be "memory" or "dynamo", not "${store}".`);
    return { kind: "local", store };
  }
  if (kind !== "dev") throw new Error(`INTEGRATION_TARGET must be "local" or "dev", not "${kind}".`);
  const apiUrl = (env["INTEGRATION_API_URL"] ?? "").replace(/\/+$/u, "");
  if (apiUrl === "")
    return {
      kind: "skip",
      reason: "INTEGRATION_API_URL is not set (the dev stage is not deployed, or its url was not given)"
    };
  const clientId = env["INTEGRATION_COGNITO_CLIENT_ID"] ?? "";
  const people: Credentials[] = [];
  for (const n of [1, 2, 3]) {
    const idToken = env[`INTEGRATION_TOKEN_${String(n)}`] ?? "";
    const email = env[`INTEGRATION_USER_${String(n)}_EMAIL`] ?? "";
    const password = env[`INTEGRATION_USER_${String(n)}_PASSWORD`] ?? "";
    if (idToken !== "") people.push({ idToken });
    else if (email !== "" && password !== "" && clientId !== "") people.push({ email, password });
  }
  if (people.length < 2)
    return {
      kind: "skip",
      reason:
        "fewer than two dev test users are configured (INTEGRATION_TOKEN_1..3, or INTEGRATION_COGNITO_CLIENT_ID with INTEGRATION_USER_n_EMAIL and _PASSWORD): the user pool is Google-only until the test-user follow-up in integration/README.md is approved"
    };
  const socketUrl = env["INTEGRATION_SOCKET_URL"] ?? "";
  return {
    apiUrl,
    kind: "dev",
    people,
    realTimers: env["INTEGRATION_SLOW"] === "1",
    ...(clientId === "" ? {} : { cognito: { clientId, region: env["INTEGRATION_COGNITO_REGION"] ?? "us-east-1" } }),
    ...(socketUrl === "" ? {} : { socketUrl })
  };
}
