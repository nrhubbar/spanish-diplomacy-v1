// Dev gate: Google sign-in that ends in CloudFront signed cookies.
//
// CloudFront itself checks the cookies (a trusted key group on the site behaviour), so no code
// runs on site requests. This Lambda, reached through a Function URL behind /_auth/*, only does
// the sign-in: /_auth/signin (page), /_auth/login (to Google), /_auth/callback (Google back),
// /_auth/logout. A signed-in Google account whose verified email is on the allow-list gets the
// three CloudFront cookies; anyone else gets a refusal and no cookie.
import { createHash, createSign, randomBytes, timingSafeEqual } from "node:crypto";

const SESSION_SECONDS = 12 * 60 * 60;
const STATE_COOKIE = "sd_gate_state";
const GOOGLE_ISSUERS = ["https://accounts.google.com", "accounts.google.com"];

/** CloudFront's URL-safe base64: + becomes -, = becomes _, / becomes ~. */
export const cloudfrontBase64 = (buffer) =>
  buffer.toString("base64").replaceAll("+", "-").replaceAll("=", "_").replaceAll("/", "~");

export function signedCookies({ domain, keyPairId, privateKey, expires }) {
  const policy = JSON.stringify({
    Statement: [{ Resource: `https://${domain}/*`, Condition: { DateLessThan: { "AWS:EpochTime": expires } } }]
  });
  const signature = createSign("RSA-SHA1").update(policy).sign(privateKey);
  return {
    "CloudFront-Policy": cloudfrontBase64(Buffer.from(policy)),
    "CloudFront-Signature": cloudfrontBase64(signature),
    "CloudFront-Key-Pair-Id": keyPairId
  };
}

const setCookie = (name, value, { path = "/", maxAge }) =>
  `${name}=${value}; Path=${path}; Max-Age=${String(maxAge)}; Secure; HttpOnly; SameSite=Lax`;

const page = (statusCode, title, body, extra = {}) => ({
  statusCode,
  headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", ...extra.headers },
  cookies: extra.cookies,
  body:
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title>` +
    `<body style="font:16px system-ui;max-width:28em;margin:4em auto;padding:0 1em"><h1>${title}</h1>${body}</body>`
});

const redirect = (location, cookies) => ({
  statusCode: 302,
  headers: { location, "cache-control": "no-store" },
  cookies
});

function parseCookies(event) {
  const out = {};
  for (const cookie of event.cookies ?? []) {
    const at = cookie.indexOf("=");
    if (at > 0) out[cookie.slice(0, at).trim()] = cookie.slice(at + 1).trim();
  }
  return out;
}

const sameText = (a, b) => {
  const left = createHash("sha256").update(a).digest();
  const right = createHash("sha256").update(b).digest();
  return timingSafeEqual(left, right);
};

/** Reads the claims of an ID token received straight from Google's token endpoint over TLS (no signature check needed there). */
export function idTokenClaims(idToken) {
  const payload = String(idToken).split(".")[1];
  if (payload === undefined) throw new Error("malformed id_token");
  return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
}

/**
 * @param {{
 *   domain: string, clientId: string, allowedEmails: string[], keyPairId: string,
 *   getSecret: (name: string) => Promise<string>, secretNames: { googleClientSecret: string, cookiePrivateKey: string },
 *   fetchImpl?: typeof fetch, now?: () => number, randomState?: () => string
 * }} deps
 */
export function createHandler(deps) {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const now = deps.now ?? (() => Date.now());
  const randomState = deps.randomState ?? (() => randomBytes(16).toString("hex"));
  const redirectUri = `https://${deps.domain}/_auth/callback`;
  const allowed = new Set(deps.allowedEmails.map((e) => e.toLowerCase()));

  // 200 on purpose: CloudFront serves this page for its own 403 and rewrites the status itself.
  const signIn = () =>
    page(
      200,
      "Sign in",
      `<p>This is the private test copy of Spanish Diplomacy.</p><p><a href="/_auth/login">Sign in with Google</a></p>`
    );
  const refuse = () =>
    page(
      403,
      "Not on the list",
      `<p>That Google account is not allowed on the test site.</p><p><a href="/_auth/login">Try another account</a></p>`
    );

  async function login() {
    const state = randomState();
    const query = new URLSearchParams({
      client_id: deps.clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "openid email",
      state,
      prompt: "select_account"
    });
    return redirect(`https://accounts.google.com/o/oauth2/v2/auth?${query.toString()}`, [
      setCookie(STATE_COOKIE, state, { path: "/_auth", maxAge: 600 })
    ]);
  }

  async function callback(event) {
    const query = event.queryStringParameters ?? {};
    const stateCookie = parseCookies(event)[STATE_COOKIE];
    if (
      query["error"] !== undefined ||
      query["code"] === undefined ||
      query["state"] === undefined ||
      stateCookie === undefined ||
      !sameText(stateCookie, query["state"])
    )
      return signIn();

    const response = await fetchImpl("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: query["code"],
        client_id: deps.clientId,
        client_secret: await deps.getSecret(deps.secretNames.googleClientSecret),
        redirect_uri: redirectUri,
        grant_type: "authorization_code"
      }).toString()
    });
    if (!response.ok) return signIn();
    const claims = idTokenClaims((await response.json()).id_token);
    const email = typeof claims.email === "string" ? claims.email.toLowerCase() : "";
    if (
      claims.aud !== deps.clientId ||
      !GOOGLE_ISSUERS.includes(claims.iss) ||
      claims.email_verified !== true ||
      !allowed.has(email)
    )
      return refuse();

    const cookies = signedCookies({
      domain: deps.domain,
      keyPairId: deps.keyPairId,
      expires: Math.floor(now() / 1000) + SESSION_SECONDS,
      privateKey: await deps.getSecret(deps.secretNames.cookiePrivateKey)
    });
    return redirect("/", [
      ...Object.entries(cookies).map(([name, value]) => setCookie(name, value, { maxAge: SESSION_SECONDS })),
      setCookie(STATE_COOKIE, "", { path: "/_auth", maxAge: 0 })
    ]);
  }

  const logout = () =>
    redirect(
      "/_auth/signin",
      ["CloudFront-Policy", "CloudFront-Signature", "CloudFront-Key-Pair-Id"].map((name) =>
        setCookie(name, "", { maxAge: 0 })
      )
    );

  return async function handler(event) {
    try {
      switch (event.rawPath) {
        case "/_auth/login":
          return await login();
        case "/_auth/callback":
          return await callback(event);
        case "/_auth/logout":
          return logout();
        default:
          return signIn();
      }
    } catch (error) {
      console.error(
        JSON.stringify({ event: "gate-error", message: error instanceof Error ? error.message : "unknown" })
      );
      return page(500, "Something went wrong", `<p><a href="/_auth/signin">Back to sign in</a></p>`);
    }
  };
}
