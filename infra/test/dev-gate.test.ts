import assert from "node:assert/strict";
import { createVerify, generateKeyPairSync } from "node:crypto";
import { test } from "node:test";
import { createHandler, idTokenClaims, type GateDeps, type GateEvent } from "../lambda/dev-gate/index.mjs";

const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const privatePem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const clientId = "client.apps.googleusercontent.com";
const secrets: Record<string, string> = { gsecret: "shh", pkey: privatePem };

const idToken = (claims: Record<string, unknown>): string =>
  `h.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.s`;
const good = { aud: clientId, iss: "https://accounts.google.com", email: "Friend@Example.com", email_verified: true };

function gate(claims: Record<string, unknown> = good, tokenOk = true) {
  const calls: { url: string; body: string }[] = [];
  const deps: GateDeps = {
    domain: "dev.example.com",
    clientId,
    allowedEmails: ["friend@example.com"],
    keyPairId: "KID",
    secretNames: { googleClientSecret: "gsecret", cookiePrivateKey: "pkey" },
    getSecret: (name) => Promise.resolve(secrets[name] ?? ""),
    now: () => 1_000_000_000_000,
    randomState: () => "STATE",
    fetchImpl: ((url: string, init: { body: string }) => {
      calls.push({ url, body: init.body });
      return Promise.resolve({ ok: tokenOk, json: () => Promise.resolve({ id_token: idToken(claims) }) });
    }) as unknown as typeof fetch
  };
  return { handler: createHandler(deps), calls };
}
const callback = (state = "STATE", cookieState = "STATE"): GateEvent => ({
  rawPath: "/_auth/callback",
  queryStringParameters: { code: "C", state },
  cookies: [`sd_gate_state=${cookieState}`]
});

test("login sends the browser to Google with a state cookie", async () => {
  const r = await gate().handler({ rawPath: "/_auth/login" });
  assert.equal(r.statusCode, 302);
  const location = new URL(r.headers["location"]!);
  assert.equal(location.host, "accounts.google.com");
  assert.equal(location.searchParams.get("redirect_uri"), "https://dev.example.com/_auth/callback");
  assert.equal(location.searchParams.get("state"), "STATE");
  assert.match(r.cookies![0]!, /^sd_gate_state=STATE; .*Secure; HttpOnly/);
});

test("an allow-listed verified email gets three cookies that CloudFront could verify", async () => {
  const { handler, calls } = gate();
  const r = await handler(callback());
  assert.equal(r.statusCode, 302);
  assert.equal(r.headers["location"], "/");
  assert.ok(calls[0]!.body.includes("client_secret=shh"));
  const cookie = (name: string): string =>
    r
      .cookies!.find((c) => c.startsWith(`${name}=`))!
      .split(";")[0]!
      .slice(name.length + 1);
  assert.equal(cookie("CloudFront-Key-Pair-Id"), "KID");
  const fromCf = (s: string): Buffer =>
    Buffer.from(s.replaceAll("-", "+").replaceAll("_", "=").replaceAll("~", "/"), "base64");
  const policy = fromCf(cookie("CloudFront-Policy"));
  assert.ok(
    createVerify("RSA-SHA1")
      .update(policy)
      .verify(publicKey, fromCf(cookie("CloudFront-Signature")))
  );
  const statement = (
    JSON.parse(policy.toString()) as {
      Statement: { Resource: string; Condition: { DateLessThan: Record<string, number> } }[];
    }
  ).Statement[0]!;
  assert.equal(statement.Resource, "https://dev.example.com/*");
  assert.equal(statement.Condition.DateLessThan["AWS:EpochTime"], 1_000_000_000 + 12 * 3600);
});

test("cookies are host-only: no Domain attribute, Secure and HttpOnly", async () => {
  const r = await gate().handler(callback());
  assert.ok(r.cookies!.length >= 4);
  for (const c of r.cookies!) {
    assert.doesNotMatch(c, /Domain=/i);
    assert.match(c, /; Secure; HttpOnly; SameSite=Lax$/);
  }
});

test("refusals set no cookies", async () => {
  const refusals = [
    await gate({ ...good, email: "stranger@example.com" }).handler(callback()),
    await gate({ ...good, email_verified: false }).handler(callback()),
    await gate({ ...good, aud: "other" }).handler(callback()),
    await gate({ ...good, iss: "https://evil.example" }).handler(callback()),
    await gate({ ...good, email: undefined }).handler(callback())
  ];
  for (const r of refusals) {
    assert.equal(r.statusCode, 403);
    assert.equal(r.cookies, undefined);
  }
});

test("a callback with a wrong or missing state, no code, or a failed exchange is sent back to sign in", async () => {
  const bad: GateEvent[] = [
    callback("OTHER", "STATE"),
    { rawPath: "/_auth/callback", queryStringParameters: { code: "C", state: "STATE" } },
    {
      rawPath: "/_auth/callback",
      queryStringParameters: { error: "access_denied", state: "STATE" },
      cookies: ["sd_gate_state=STATE"]
    },
    { rawPath: "/_auth/callback" }
  ];
  for (const event of bad) assert.equal((await gate().handler(event)).statusCode, 200); // the sign-in page; CloudFront rewrites its own 403
  assert.match((await gate(good, false).handler(callback())).body ?? "", /Sign in with Google/);
});

test("signin page, logout and failures", async () => {
  const { handler } = gate();
  assert.equal((await handler({ rawPath: "/_auth/signin" })).statusCode, 200);
  const out = await handler({ rawPath: "/_auth/logout" });
  assert.equal(out.cookies!.length, 3);
  assert.ok(out.cookies!.every((c) => c.includes("Max-Age=0")));
  const broken = createHandler({
    ...({} as GateDeps),
    domain: "d",
    allowedEmails: [],
    fetchImpl: (() => {
      throw new Error("boom");
    }) as unknown as typeof fetch,
    getSecret: () => Promise.resolve(""),
    secretNames: { googleClientSecret: "", cookiePrivateKey: "" },
    clientId,
    keyPairId: "k"
  });
  assert.equal((await broken(callback())).statusCode, 500);
  assert.throws(() => idTokenClaims("nodots"));
});
