import type { Clock, TokenVerifier } from "../../app/ports";
import { verifyToken, type Jwk, type JwtConfig } from "../../socket/jwt";

/**
 * The pool's keys, fetched once and kept. A refresh (an unknown key id) is allowed at most once a
 * minute, and so is a retry after a failed fetch: an outage costs one fetch a minute, not one per connect.
 */
export function cognitoKeys(
  issuer: string,
  now: Clock,
  fetchJson: (url: string) => Promise<unknown>
): JwtConfig["keys"] {
  let cached: readonly Jwk[] | undefined;
  let fetchedAt: number | undefined;
  let pending: Promise<void> | undefined;
  return async (refresh) => {
    const due = fetchedAt === undefined || (now() - fetchedAt > 60_000 && (cached === undefined || refresh));
    if (due && pending === undefined) {
      fetchedAt = now();
      pending = fetchJson(`${issuer}/.well-known/jwks.json`)
        .then(
          (body) => {
            cached = (body as { keys?: readonly Jwk[] }).keys ?? [];
          },
          () => undefined // Keep what we had (nothing, on a first failure): the token is refused, and the next try waits a minute.
        )
        .finally(() => {
          pending = undefined;
        });
    }
    // Callers that arrive while a fetch is under way wait for that one.
    await pending;
    return cached ?? [];
  };
}

export interface CognitoOptions {
  readonly clientId: string;
  readonly fetchJson?: (url: string) => Promise<unknown>;
  readonly now: Clock;
  readonly region: string;
  readonly userPoolId: string;
}

/** The token verifier of the cloud: a Cognito id or access token of this pool and app client. Returns the token's subject. */
export function cognitoVerifier(options: CognitoOptions): TokenVerifier {
  const issuer = `https://cognito-idp.${options.region}.amazonaws.com/${options.userPoolId}`;
  const fetchJson =
    options.fetchJson ??
    (async (url: string) => (await fetch(url, { signal: AbortSignal.timeout(3000) })).json() as Promise<unknown>);
  const config: JwtConfig = {
    clientId: options.clientId,
    issuer,
    keys: cognitoKeys(issuer, options.now, fetchJson),
    now: options.now
  };
  return { verify: (token) => verifyToken(config, token) };
}
