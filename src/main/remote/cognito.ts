import { z } from "zod";
import { authState, type AuthPort } from "./auth";

/**
 * Cognito's Hosted UI, the authorization-code flow with PKCE, written on Web Crypto (no auth
 * library). The id token lives in memory; only the refresh token is kept in storage, so a reload
 * signs in again without the page. The API takes the id token (`Authorization: Bearer`).
 */

export interface CognitoConfig {
  readonly clientId: string;
  /** The Hosted UI's domain, like `login.example.com`. */
  readonly domain: string;
  /** Where the sign-in page sends the player back to: this app's address, without a query. */
  readonly redirectUri: string;
}

export interface CognitoDeps {
  readonly fetch: typeof fetch;
  readonly navigate: (address: string) => void;
  readonly now: () => number;
  readonly random: Pick<Crypto, "getRandomValues">;
  readonly session: Pick<Storage, "getItem" | "removeItem" | "setItem">;
  readonly storage: Pick<Storage, "getItem" | "removeItem" | "setItem">;
  readonly subtle: Pick<SubtleCrypto, "digest">;
}

const refreshKey = "cognito-refresh-token";
const pendingKey = "cognito-pkce";
/** A token this close to running out is renewed first. */
const marginMs = 60_000;

const tokens = z.object({ id_token: z.string().min(1), refresh_token: z.string().min(1).optional() });

export function base64url(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

/** The PKCE pair: a random verifier and its SHA-256 challenge. */
export async function pkcePair(
  random: CognitoDeps["random"],
  subtle: CognitoDeps["subtle"]
): Promise<{ readonly challenge: string; readonly verifier: string }> {
  const verifier = base64url(random.getRandomValues(new Uint8Array(32)));
  const digest = await subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return { challenge: base64url(new Uint8Array(digest)), verifier };
}

const safeJson = (text: string): unknown => {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
};
const claims = z.object({ email: z.string().optional(), exp: z.number(), "cognito:username": z.string().optional() });
/** What an id token says about itself. Not a check: the API's authorizer is the judge. */
export function tokenClaims(token: string): z.infer<typeof claims> | undefined {
  try {
    const part = token.split(".")[1] ?? "";
    const bytes = Uint8Array.from(atob(part.replaceAll("-", "+").replaceAll("_", "/")), (letter) =>
      letter.charCodeAt(0)
    );
    const parsed = claims.safeParse(JSON.parse(new TextDecoder().decode(bytes)));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

export function createCognitoAuth(config: CognitoConfig, deps: CognitoDeps): AuthPort {
  const cell = authState();
  const base = `https://${config.domain}`;
  let idToken: string | undefined;
  let expiresAt = 0;
  let refreshing: Promise<boolean> | undefined;
  /** Rises at each sign-out and sign-in: an answer that was asked for under an earlier one is dropped. */
  let epoch = 0;

  const signedOut = (): void => {
    epoch += 1;
    idToken = undefined;
    deps.storage.removeItem(refreshKey);
    cell.set({ kind: "signed-out" });
  };
  const take = (reply: z.infer<typeof tokens>): void => {
    const info = tokenClaims(reply.id_token);
    if (info === undefined) {
      signedOut();
      return;
    }
    idToken = reply.id_token;
    expiresAt = info.exp * 1000;
    if (reply.refresh_token !== undefined) deps.storage.setItem(refreshKey, reply.refresh_token);
    const name = info.email ?? info["cognito:username"];
    cell.set({ kind: "signed-in", ...(name === undefined ? {} : { name }) });
  };
  const form = async (fields: Record<string, string>): Promise<{ readonly status: number; readonly body: unknown }> => {
    const reply = await deps.fetch(`${base}/oauth2/token`, {
      body: new URLSearchParams(fields).toString(),
      headers: { "content-type": "application/x-www-form-urlencoded" },
      method: "POST"
    });
    return { body: (await reply.json().catch(() => undefined)) as unknown, status: reply.status };
  };

  /** True when a fresh token is held afterwards. A refused refresh token signs out; a network failure leaves things as they are. */
  const renew = async (): Promise<boolean> => {
    const refreshToken = deps.storage.getItem(refreshKey);
    if (refreshToken === null) return false;
    const asked = epoch;
    try {
      const { body, status } = await form({
        client_id: config.clientId,
        grant_type: "refresh_token",
        refresh_token: refreshToken
      });
      // Signed out while this was on its way: a late answer must not sign the player back in.
      if (asked !== epoch) return false;
      const parsed = tokens.safeParse(body);
      if (status === 200 && parsed.success) {
        take(parsed.data);
        return idToken !== undefined;
      }
      // Cognito answers 400 `invalid_grant` for a revoked or expired refresh token.
      if (status >= 400 && status < 500) signedOut();
      return false;
    } catch {
      return false;
    }
  };
  /** Concurrent callers share one refresh. */
  const refresh = (): Promise<boolean> => {
    refreshing ??= renew().finally(() => {
      refreshing = undefined;
    });
    return refreshing;
  };

  return {
    complete: async (address) => {
      const url = new URL(address);
      const code = url.searchParams.get("code");
      const returned = url.searchParams.get("state");
      const pending = deps.session.getItem(pendingKey);
      if (code === null || returned === null || pending === null) return false;
      deps.session.removeItem(pendingKey);
      const asked = epoch;
      const kept = z.object({ state: z.string(), verifier: z.string() }).safeParse(safeJson(pending));
      if (!kept.success || kept.data.state !== returned) return false;
      try {
        const { body, status } = await form({
          client_id: config.clientId,
          code,
          code_verifier: kept.data.verifier,
          grant_type: "authorization_code",
          redirect_uri: config.redirectUri
        });
        const parsed = tokens.safeParse(body);
        if (asked !== epoch || status !== 200 || !parsed.success) return false;
        take(parsed.data);
        return idToken !== undefined;
      } catch {
        return false;
      }
    },
    expire: signedOut,
    header: async () => {
      if (idToken !== undefined && expiresAt - deps.now() > marginMs) return `Bearer ${idToken}`;
      if (idToken === undefined && deps.storage.getItem(refreshKey) === null) return undefined;
      await refresh();
      // The old token is still good for the margin's last minute; a failed refresh must not sign out a working player.
      return idToken !== undefined && expiresAt > deps.now() ? `Bearer ${idToken}` : undefined;
    },
    renew: () => {
      // The token the server turned down is no good: drop it so the refresh is not skipped.
      expiresAt = 0;
      return refresh();
    },
    restore: async () => {
      await refresh();
    },
    signIn: async () => {
      const { challenge, verifier } = await pkcePair(deps.random, deps.subtle);
      const state = base64url(deps.random.getRandomValues(new Uint8Array(16)));
      deps.session.setItem(pendingKey, JSON.stringify({ state, verifier }));
      const query = new URLSearchParams({
        client_id: config.clientId,
        code_challenge: challenge,
        code_challenge_method: "S256",
        redirect_uri: config.redirectUri,
        response_type: "code",
        scope: "openid email",
        state
      });
      deps.navigate(`${base}/oauth2/authorize?${query.toString()}`);
    },
    signOut: () => {
      const refreshToken = deps.storage.getItem(refreshKey);
      signedOut();
      // Best effort: the refresh token stops working at Cognito too.
      if (refreshToken !== null)
        void deps
          .fetch(`${base}/oauth2/revoke`, {
            body: new URLSearchParams({ client_id: config.clientId, token: refreshToken }).toString(),
            headers: { "content-type": "application/x-www-form-urlencoded" },
            method: "POST"
          })
          .catch(() => undefined);
      deps.navigate(
        `${base}/logout?${new URLSearchParams({ client_id: config.clientId, logout_uri: config.redirectUri }).toString()}`
      );
    },
    state: cell.get,
    subscribe: cell.subscribe
  };
}
