import type { TokenVerifier } from "../../app/ports";

/** A name a developer signs in with: letters, digits, `_`, `.`, `-`. */
const name = /^(?:Dev )?([A-Za-z0-9][A-Za-z0-9_.-]{0,63})$/u;

/**
 * DEV-SIGN-IN. The local server's fake sign-in: the token `Dev <name>` (or the bare `<name>`, which
 * is what the browser puts in the socket's query string) names the player `dev-<name>`. It lives
 * only here, so nothing the cloud runs can reach it (a test checks the Lambda bundles).
 */
export const devTokens: TokenVerifier = {
  verify: (token) => {
    // Three dot-separated parts is a real (cloud) token, not a name: never taken as one.
    const match = /^[^.]+\.[^.]+\.[^.]+$/u.test(token) ? null : name.exec(token);
    return Promise.resolve(match === null ? undefined : `dev-${match[1] ?? ""}`);
  }
};
