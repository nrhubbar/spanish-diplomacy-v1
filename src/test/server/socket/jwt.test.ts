import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../../../server/app";
import { authorizerAdapter } from "../../../server/platform/cloud";
import { cognitoKeys } from "../../../server/platform/cloud/cognito";
import { local } from "../../../server/platform/local";
import { verifyToken } from "../../../server/socket/jwt";
import { clientId, clock, issuer, jwtConfig, makeToken, publicKeys } from "./support";

describe("token verification", () => {
  it("accepts a valid id token and returns its subject", async () => {
    expect(await verifyToken(jwtConfig(), makeToken("sub-ana"))).toBe("sub-ana");
  });

  it("accepts an access token of the same app client", async () => {
    const token = makeToken("sub-ana", { claims: { aud: undefined, client_id: clientId, token_use: "access" } });
    expect(await verifyToken(jwtConfig(), token)).toBe("sub-ana");
  });

  it.each([
    ["a token signed by another key", makeToken("sub-ana", { signWith: "other" })],
    ["an expired token", makeToken("sub-ana", { claims: { exp: clock / 1000 - 1 } })],
    ["a token with no expiry", makeToken("sub-ana", { claims: { exp: undefined } })],
    ["a token not yet valid", makeToken("sub-ana", { claims: { nbf: clock / 1000 + 60 } })],
    ["a token with a malformed nbf", makeToken("sub-ana", { claims: { nbf: "soon" } })],
    [
      "another pool's token",
      makeToken("sub-ana", { claims: { iss: "https://cognito-idp.eu-west-1.amazonaws.com/other" } })
    ],
    ["another app client's token", makeToken("sub-ana", { claims: { aud: "client-2" } })],
    [
      "an access token of another client",
      makeToken("sub-ana", { claims: { aud: undefined, client_id: "client-2", token_use: "access" } })
    ],
    ["a refresh-like token use", makeToken("sub-ana", { claims: { token_use: "refresh" } })],
    ["no subject", makeToken("", { claims: { sub: undefined } })],
    ["an empty subject", makeToken("")],
    ["a very long subject", makeToken("x".repeat(129))],
    ["alg none", makeToken("sub-ana", { header: { alg: "none" } })],
    ["HS256", makeToken("sub-ana", { header: { alg: "HS256" } })],
    ["an unknown key id", makeToken("sub-ana", { header: { kid: "kid-9" } })],
    ["no key id", makeToken("sub-ana", { header: { kid: undefined } })],
    [
      "claims that are not an object",
      `${makeToken().split(".").slice(0, 1).join(".")}.${Buffer.from("[1]").toString("base64url")}.AAAA`
    ],
    ["two parts", "a.b"],
    ["four parts", "a.b.c.d"],
    ["garbage", "not a token at all"],
    ["an empty string", ""],
    ["an over-long token", "a".repeat(5000)]
  ])("refuses %s", async (_name, token) => {
    expect(await verifyToken(jwtConfig(), token)).toBeUndefined();
  });

  it("refuses a key that is not RSA, and survives a key source that fails", async () => {
    expect(
      await verifyToken(
        jwtConfig(() => Promise.resolve([{ ...publicKeys[0]!, kty: "EC" }])),
        makeToken()
      )
    ).toBeUndefined();
    expect(
      await verifyToken(
        jwtConfig(() => Promise.reject(new Error("offline"))),
        makeToken()
      )
    ).toBeUndefined();
  });

  it("asks for fresh keys once when the key id is new, then accepts", async () => {
    const keys = vi.fn((refresh: boolean) => Promise.resolve(refresh ? publicKeys : []));
    expect(await verifyToken(jwtConfig(keys), makeToken())).toBe("sub-ana");
    expect(keys.mock.calls.map(([refresh]) => refresh)).toEqual([false, true]);
  });
});

describe("forgeries", () => {
  const b64 = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString("base64url");
  const claims = { aud: clientId, exp: clock / 1000 + 3600, iss: issuer, sub: "sub-victim", token_use: "id" };

  it("refuses an HS256 token signed with the public key as the secret", async () => {
    const head = b64({ alg: "HS256", kid: "kid-1" });
    const body = b64(claims);
    const secret = JSON.stringify(publicKeys[0]);
    const signature = createHmac("sha256", secret).update(`${head}.${body}`).digest("base64url");
    expect(await verifyToken(jwtConfig(), `${head}.${body}.${signature}`)).toBeUndefined();
    // The same forgery claiming RS256 fails on the signature.
    const rs = b64({ alg: "RS256", kid: "kid-1" });
    const forged = createHmac("sha256", secret).update(`${rs}.${body}`).digest("base64url");
    expect(await verifyToken(jwtConfig(), `${rs}.${body}.${forged}`)).toBeUndefined();
  });

  it("refuses alg none with an empty signature, and with none at all", async () => {
    const head = b64({ alg: "none", kid: "kid-1" });
    const body = b64(claims);
    expect(await verifyToken(jwtConfig(), `${head}.${body}.`)).toBeUndefined();
    expect(await verifyToken(jwtConfig(), `${head}.${body}`)).toBeUndefined();
    const rs = b64({ alg: "RS256", kid: "kid-1" });
    expect(await verifyToken(jwtConfig(), `${rs}.${body}.`)).toBeUndefined();
  });

  it("refuses a real token whose payload was changed after signing", async () => {
    const [head, , signature] = makeToken("sub-ana").split(".");
    expect(
      await verifyToken(jwtConfig(), `${head}.${b64({ ...claims, sub: "sub-victim" })}.${signature}`)
    ).toBeUndefined();
  });

  it("decodes strictly: padding, stray characters and standard base64 are not a signature", async () => {
    const token = makeToken("sub-ana");
    expect(await verifyToken(jwtConfig(), token)).toBe("sub-ana");
    for (const tail of ["=", "!", "+", "/", " ", "\n"])
      expect(await verifyToken(jwtConfig(), `${token}${tail}`), JSON.stringify(tail)).toBeUndefined();
    const [head, body, signature] = token.split(".");
    expect(
      await verifyToken(jwtConfig(), `${head}.${body}.${signature!.slice(0, 10)}*${signature!.slice(10)}`)
    ).toBeUndefined();
  });
});

describe("the key cache", () => {
  it("fetches once, and refreshes at most once a minute", async () => {
    let now = 1000;
    const fetchJson = vi.fn(() => Promise.resolve({ keys: publicKeys }));
    const keys = cognitoKeys(issuer, () => now, fetchJson);
    await keys(false);
    await keys(false);
    await keys(true);
    expect(fetchJson).toHaveBeenCalledTimes(1);
    now += 61_000;
    await keys(true);
    expect(fetchJson).toHaveBeenCalledTimes(2);
    expect(fetchJson).toHaveBeenCalledWith(`${issuer}/.well-known/jwks.json`);
    expect(
      await cognitoKeys(
        issuer,
        () => 0,
        () => Promise.resolve({})
      )(false)
    ).toEqual([]);
  });

  it("after a failed fetch, refuses quietly and tries again no sooner than a minute later", async () => {
    let now = 1000;
    const fetchJson = vi.fn((): Promise<unknown> => Promise.reject(new Error("offline")));
    const keys = cognitoKeys(issuer, () => now, fetchJson);
    for (let i = 0; i < 5; i += 1) expect(await keys(i % 2 === 0)).toEqual([]);
    expect(fetchJson).toHaveBeenCalledTimes(1);
    now += 61_000;
    fetchJson.mockResolvedValueOnce({ keys: publicKeys });
    expect(await keys(false)).toEqual(publicKeys);
    expect(fetchJson).toHaveBeenCalledTimes(2);
    // An outage after keys were cached keeps them.
    now += 61_000;
    fetchJson.mockRejectedValueOnce(new Error("offline"));
    expect(await keys(true)).toEqual(publicKeys);
    expect(await keys(true)).toEqual(publicKeys);
    expect(fetchJson).toHaveBeenCalledTimes(3);
  });

  it("shares one fetch between connects that arrive together", async () => {
    let release: (value: unknown) => void = () => undefined;
    const fetchJson = vi.fn(
      () =>
        new Promise<unknown>((resolve) => {
          release = resolve;
        })
    );
    const keys = cognitoKeys(issuer, () => 1, fetchJson);
    const calls = [keys(false), keys(false), keys(false)];
    release({ keys: publicKeys });
    expect(await Promise.all(calls)).toEqual([publicKeys, publicKeys, publicKeys]);
    expect(fetchJson).toHaveBeenCalledTimes(1);
  });
});

describe("the $connect authorizer", () => {
  const arn = "arn:aws:execute-api:eu-west-1:1:api/stage/$connect";
  const make = () => {
    const logs: unknown[] = [];
    const app = createApp({
      ...local({
        clock: () => clock,
        log: (line) => {
          logs.push(line);
        },
        stage: "test"
      }),
      tokens: { verify: (token) => verifyToken(jwtConfig(), token) }
    });
    return { authorize: authorizerAdapter(app.socket), logs };
  };

  it("lets a valid token in, naming the player, and logs no token or identity", async () => {
    const { authorize, logs } = make();
    const token = makeToken("sub-secret-ana");
    const result = await authorize({ methodArn: arn, queryStringParameters: { token } });
    expect(result.principalId).toBe("sub-secret-ana");
    expect(result.policyDocument.Statement).toEqual([{ Action: "execute-api:Invoke", Effect: "Allow", Resource: arn }]);
    expect(JSON.stringify(logs)).not.toContain(token);
    expect(JSON.stringify(logs)).not.toContain("sub-secret-ana");
    expect(logs).toHaveLength(1);
  });

  it.each([
    ["no token", { methodArn: arn, queryStringParameters: null }],
    ["an empty token", { methodArn: arn, queryStringParameters: { token: "" } }],
    ["a bad token", { methodArn: arn, queryStringParameters: { token: "abc.def.ghi" } }],
    [
      "a token for another client",
      { methodArn: arn, queryStringParameters: { token: makeToken("s", { claims: { aud: "x" } }) } }
    ],
    ["no method arn", { queryStringParameters: { token: makeToken() } }]
  ])("is unauthorized with %s", async (_name, event) => {
    const { authorize, logs } = make();
    await expect(authorize(event)).rejects.toThrow("Unauthorized");
    expect(logs).toMatchObject([{ action: "Authorize" }]);
    expect(JSON.stringify(logs)).not.toContain("abc.def");
  });
});
