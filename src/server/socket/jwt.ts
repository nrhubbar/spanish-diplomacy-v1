import { createPublicKey, verify, type JsonWebKey } from "node:crypto";

/**
 * Verifies a Cognito token the way the API's JWT authorizer does, with node's own crypto: RS256
 * only, the signature against the pool's published key (found by `kid`), the issuer, the expiry,
 * and the app client (`aud` of an id token, `client_id` of an access token). A token that fails
 * any check is simply refused; nothing about why is returned or logged.
 */
export interface Jwk {
  readonly e: string;
  readonly kid: string;
  readonly kty: string;
  readonly n: string;
}

export interface JwtConfig {
  readonly clientId: string;
  readonly issuer: string;
  /** The pool's keys. `refresh` asks for a fresh copy (a key unknown to the cached set). */
  readonly keys: (refresh: boolean) => Promise<readonly Jwk[]>;
  /** Milliseconds since the epoch. */
  readonly now: () => number;
}

const maxTokenLength = 4096;
const base64url = /^[A-Za-z0-9_-]+$/u;
const decode = (part: string): unknown => JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
const record = (value: unknown): Readonly<Record<string, unknown>> | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;

/** The token's subject, or nothing for any token that is not valid. Never throws. */
export async function verifyToken(config: JwtConfig, token: string): Promise<string | undefined> {
  try {
    if (token.length > maxTokenLength) return undefined;
    const parts = token.split(".");
    const [head, body, signature] = parts;
    if (parts.length !== 3 || head === undefined || body === undefined || signature === undefined) return undefined;
    // Buffer decoding skips stray characters; a signature or part that is not strictly base64url is not a token.
    if (!parts.every((part) => base64url.test(part))) return undefined;
    const header = record(decode(head));
    const kid = header?.["kid"];
    if (header?.["alg"] !== "RS256" || typeof kid !== "string") return undefined;
    let key = (await config.keys(false)).find((candidate) => candidate.kid === kid);
    key ??= (await config.keys(true)).find((candidate) => candidate.kid === kid);
    if (key === undefined || key.kty !== "RSA") return undefined;
    const valid = verify(
      "RSA-SHA256",
      Buffer.from(`${head}.${body}`),
      createPublicKey({ format: "jwk", key: { e: key.e, kty: "RSA", n: key.n } satisfies JsonWebKey }),
      Buffer.from(signature, "base64url")
    );
    if (!valid) return undefined;
    const claims = record(decode(body));
    if (claims === undefined || claims["iss"] !== config.issuer) return undefined;
    const exp = claims["exp"];
    if (typeof exp !== "number" || exp * 1000 <= config.now()) return undefined;
    const nbf = claims["nbf"];
    if (nbf !== undefined && (typeof nbf !== "number" || nbf * 1000 > config.now())) return undefined;
    const use = claims["token_use"];
    if (
      !(use === "id" && claims["aud"] === config.clientId) &&
      !(use === "access" && claims["client_id"] === config.clientId)
    )
      return undefined;
    const sub = claims["sub"];
    return typeof sub === "string" && sub.length > 0 && sub.length <= 128 ? sub : undefined;
  } catch {
    return undefined;
  }
}
