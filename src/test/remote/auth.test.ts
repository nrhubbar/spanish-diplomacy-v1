import { describe, expect, it } from "vitest";
import { createCognitoAuth, base64url, pkcePair, tokenClaims, type CognitoDeps } from "../../main/remote/cognito";
import { createDevAuth } from "../../main/remote/devAuth";
import { socketToken } from "../../main/remote/auth";
import { memoryStorage } from "./support";

const jwt = (claims: object): string =>
  `${base64url(new TextEncoder().encode("{}"))}.${base64url(new TextEncoder().encode(JSON.stringify(claims)))}.sig`;

function setup(
  options: {
    now?: { at: number };
    tokenReplies?: (form: URLSearchParams) => { body: unknown; status: number } | Error;
  } = {}
) {
  const now = options.now ?? { at: 1_800_000_000_000 };
  const storage = memoryStorage();
  const session = memoryStorage();
  const navigated: string[] = [];
  const forms: URLSearchParams[] = [];
  const reply =
    options.tokenReplies ??
    (() => ({
      body: { id_token: jwt({ email: "ana@example.com", exp: now.at / 1000 + 3600 }), refresh_token: "refresh-1" },
      status: 200
    }));
  const deps: CognitoDeps = {
    fetch: (_input: unknown, init?: RequestInit) => {
      const form = new URLSearchParams(typeof init?.body === "string" ? init.body : "");
      forms.push(form);
      const answer = reply(form);
      return answer instanceof Error
        ? Promise.reject(answer)
        : Promise.resolve(new Response(JSON.stringify(answer.body), { status: answer.status }));
    },
    navigate: (address) => {
      navigated.push(address);
    },
    now: () => now.at,
    random: globalThis.crypto,
    session,
    storage,
    subtle: globalThis.crypto.subtle
  };
  const auth = createCognitoAuth(
    { clientId: "client-1", domain: "login.example.com", redirectUri: "https://game.example.com/" },
    deps
  );
  return { auth, forms, navigated, now, session, storage };
}

async function signedIn(tune: Parameters<typeof setup>[0] = {}) {
  const s = setup(tune);
  await s.auth.signIn();
  const authorize = new URL(s.navigated[0] ?? "");
  const returned = `https://game.example.com/?code=abc&state=${authorize.searchParams.get("state") ?? ""}`;
  return { ...s, authorize, returned };
}

describe("Cognito's Hosted UI with PKCE", () => {
  it("sends the player to the Hosted UI with an S256 challenge of a random verifier", async () => {
    const { authorize, session } = await signedIn();
    expect(authorize.origin + authorize.pathname).toBe("https://login.example.com/oauth2/authorize");
    expect(Object.fromEntries(authorize.searchParams)).toMatchObject({
      client_id: "client-1",
      code_challenge_method: "S256",
      redirect_uri: "https://game.example.com/",
      response_type: "code",
      scope: "openid email"
    });
    const kept = JSON.parse(session.getItem("cognito-pkce") ?? "{}") as { verifier: string };
    const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(kept.verifier));
    expect(authorize.searchParams.get("code_challenge")).toBe(base64url(new Uint8Array(digest)));
    expect(kept.verifier).toMatch(/^[A-Za-z0-9_-]{43}$/u);
    const pair = await pkcePair(globalThis.crypto, globalThis.crypto.subtle);
    expect(pair.challenge).toMatch(/^[A-Za-z0-9_-]{43}$/u);
  });

  it("exchanges the code, keeps the id token in memory and only the refresh token in storage", async () => {
    const { auth, forms, returned, storage, session } = await signedIn();
    expect(await auth.complete(returned)).toBe(true);
    expect(Object.fromEntries(forms[0] ?? [])).toMatchObject({
      client_id: "client-1",
      code: "abc",
      grant_type: "authorization_code",
      redirect_uri: "https://game.example.com/"
    });
    expect(forms[0]?.get("code_verifier")).toMatch(/^[A-Za-z0-9_-]{43}$/u);
    expect(auth.state()).toEqual({ kind: "signed-in", name: "ana@example.com" });
    expect(storage.getItem("cognito-refresh-token")).toBe("refresh-1");
    expect(session.getItem("cognito-pkce")).toBeNull();
    expect(await auth.header()).toMatch(/^Bearer [^.]+\.[^.]+\.sig$/u);
    expect(socketToken((await auth.header()) ?? "")).toMatch(/^[^.]+\.[^.]+\.sig$/u);
  });

  it("refuses a return it did not start, with a wrong state, or without a code", async () => {
    const { auth, returned } = await signedIn();
    expect(await auth.complete("https://game.example.com/?code=abc&state=other")).toBe(false);
    expect(await auth.complete(returned)).toBe(false);
    expect(await auth.complete("https://game.example.com/")).toBe(false);
    expect(auth.state().kind).toBe("signed-out");
  });

  it("refuses when the token endpoint does", async () => {
    const refused = await signedIn({ tokenReplies: () => ({ body: { error: "invalid_grant" }, status: 400 }) });
    expect(await refused.auth.complete(refused.returned)).toBe(false);
    const down = await signedIn({ tokenReplies: () => new TypeError("offline") });
    expect(await down.auth.complete(down.returned)).toBe(false);
    const junk = await signedIn({ tokenReplies: () => ({ body: { id_token: "not-a-jwt" }, status: 200 }) });
    expect(await junk.auth.complete(junk.returned)).toBe(false);
    expect(junk.auth.state().kind).toBe("signed-out");
  });

  it("refreshes silently before the token runs out, and signs out when the refresh token is refused", async () => {
    let issued = 0;
    const flow = await signedIn({
      tokenReplies: (form) => {
        issued += 1;
        if (form.get("grant_type") === "refresh_token" && issued > 2)
          return { body: { error: "invalid_grant" }, status: 400 };
        return {
          body: {
            id_token: jwt({ exp: 1_800_000_000 + 3600 * issued }),
            ...(issued === 1 ? { refresh_token: "r1" } : {})
          },
          status: 200
        };
      }
    });
    await flow.auth.complete(flow.returned);
    const first = await flow.auth.header();
    flow.now.at += 30 * 60_000;
    expect(await flow.auth.header()).toBe(first);
    flow.now.at += 31 * 60_000;
    const [a, b] = await Promise.all([flow.auth.header(), flow.auth.header()]);
    expect(a).toBe(b);
    expect(a).not.toBe(first);
    expect(flow.forms.filter((form) => form.get("grant_type") === "refresh_token")).toHaveLength(1);
    expect(flow.forms.at(-1)?.get("refresh_token")).toBe("r1");
    flow.now.at += 3 * 3600_000;
    expect(await flow.auth.header()).toBeUndefined();
    expect(flow.auth.state().kind).toBe("signed-out");
    expect(flow.storage.getItem("cognito-refresh-token")).toBeNull();
  });

  it("keeps a working token when a refresh cannot reach the network, and gives none once it has expired", async () => {
    let offline = false;
    const flow = await signedIn({
      tokenReplies: () =>
        offline
          ? new TypeError("offline")
          : { body: { id_token: jwt({ exp: 1_800_000_000 + 3600 }), refresh_token: "r1" }, status: 200 }
    });
    await flow.auth.complete(flow.returned);
    offline = true;
    flow.now.at += 3550_000;
    expect(await flow.auth.header()).toMatch(/^Bearer /u);
    expect(flow.auth.state().kind).toBe("signed-in");
    flow.now.at += 100_000;
    expect(await flow.auth.header()).toBeUndefined();
    expect(flow.auth.state().kind).toBe("signed-in");
  });

  it("picks up an earlier session from the refresh token, and signs out", async () => {
    const flow = setup();
    expect(await flow.auth.header()).toBeUndefined();
    await flow.auth.restore();
    expect(flow.auth.state().kind).toBe("signed-out");
    flow.storage.setItem("cognito-refresh-token", "r0");
    await flow.auth.restore();
    expect(flow.auth.state().kind).toBe("signed-in");
    expect(flow.forms[0]?.get("grant_type")).toBe("refresh_token");
    const seen: string[] = [];
    flow.auth.subscribe((state) => {
      seen.push(state.kind);
    });
    flow.auth.signOut();
    expect(seen).toEqual(["signed-out"]);
    expect(flow.storage.getItem("cognito-refresh-token")).toBeNull();
    expect(flow.navigated.at(-1)).toContain("https://login.example.com/logout?");
    expect(await flow.auth.header()).toBeUndefined();
    flow.auth.expire();
  });

  it("reads claims without trusting them", () => {
    expect(tokenClaims(jwt({ exp: 5, "cognito:username": "u" }))).toEqual({ "cognito:username": "u", exp: 5 });
    expect(tokenClaims("a.b.c")).toBeUndefined();
    expect(tokenClaims("nothing")).toBeUndefined();
  });
});

describe("the dev sign-in", () => {
  it("sends Authorization: Dev <name>, remembers the name, and signs out", async () => {
    const storage = memoryStorage();
    const auth = createDevAuth(storage);
    expect(await auth.header()).toBeUndefined();
    await auth.signIn("Ana B!");
    expect(await auth.header()).toBe("Dev AnaB");
    expect(socketToken("Dev AnaB")).toBe("AnaB");
    const again = createDevAuth(storage);
    await again.restore();
    expect(again.state()).toEqual({ kind: "signed-in", name: "AnaB" });
    expect(await again.complete("https://x/?code=1")).toBe(false);
    await again.signIn("!!!");
    expect(again.state()).toEqual({ kind: "signed-in", name: "player" });
    await again.signIn();
    again.signOut();
    expect(await again.header()).toBeUndefined();
    const fresh = createDevAuth(storage);
    await fresh.restore();
    expect(fresh.state().kind).toBe("signed-out");
    await fresh.signIn("x");
    fresh.expire();
    expect(fresh.state().kind).toBe("signed-out");
  });
});

describe("sign-in details", () => {
  it("revokes the refresh token at sign-out, best effort, and a late refresh does not sign the player back in", async () => {
    const flow = await signedIn({
      tokenReplies: () => ({ body: { id_token: jwt({ exp: 1_800_000_000 + 7200 }), refresh_token: "r1" }, status: 200 })
    });
    await flow.auth.complete(flow.returned);
    // A refresh is on its way when the player signs out.
    flow.now.at += 2 * 3600_000;
    const pending = flow.auth.header();
    flow.auth.signOut();
    expect(await pending).toBeUndefined();
    expect(flow.auth.state().kind).toBe("signed-out");
    expect(flow.storage.getItem("cognito-refresh-token")).toBeNull();
    const revoked = flow.forms.find((form) => form.get("token") === "r1" && form.get("grant_type") === null);
    expect(revoked?.get("client_id")).toBe("client-1");
  });

  it("ignores a sign-in answer that comes after a sign-out, and survives a revoke that cannot be sent", async () => {
    let offline = false;
    const flow = await signedIn({
      tokenReplies: () =>
        offline
          ? new TypeError("offline")
          : { body: { id_token: jwt({ exp: 1_800_000_000 + 7200 }), refresh_token: "r1" }, status: 200 }
    });
    await flow.auth.complete(flow.returned);
    offline = true;
    expect(() => {
      flow.auth.signOut();
    }).not.toThrow();
    await Promise.resolve();
    expect(flow.auth.state().kind).toBe("signed-out");
  });

  it("renews on demand, even though the token looks fresh", async () => {
    const flow = await signedIn();
    await flow.auth.complete(flow.returned);
    const before = flow.forms.length;
    expect(await flow.auth.renew?.()).toBe(true);
    expect(flow.forms.length).toBe(before + 1);
    expect(flow.forms.at(-1)?.get("grant_type")).toBe("refresh_token");
  });

  it("reads a name with accents", () => {
    const claims = Buffer.from(JSON.stringify({ email: "María-José@example.com", exp: 5 }), "utf8").toString(
      "base64url"
    );
    expect(tokenClaims(`x.${claims}.y`)?.email).toBe("María-José@example.com");
  });
});
