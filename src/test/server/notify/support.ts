import { expect } from "vitest";
import { createDecipheriv, createECDH, createPublicKey, createVerify, hkdfSync, randomBytes } from "node:crypto";
import type { PushFetch } from "../../../server/notify/send";

/** A browser's side of a subscription: keys it keeps, and the public parts it hands over. */
export function fakeBrowser(host = "fcm.googleapis.com", id = "abc") {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  const auth = randomBytes(16);
  return {
    auth,
    ecdh,
    endpoint: `https://${host}/push/${id}`,
    keys: { auth: auth.toString("base64url"), p256dh: ecdh.getPublicKey().toString("base64url") }
  };
}
export type Browser = ReturnType<typeof fakeBrowser>;

/** Decrypts an aes128gcm body the way a browser does (RFC 8291), written apart from the sender's code. */
export function decrypt(browser: Pick<Browser, "auth" | "ecdh">, body: Buffer): string {
  const salt = body.subarray(0, 16);
  const idLength = body[20] ?? 0;
  const senderPublic = body.subarray(21, 21 + idLength);
  const sealed = body.subarray(21 + idLength);
  const shared = browser.ecdh.computeSecret(senderPublic);
  const info = Buffer.concat([Buffer.from("WebPush: info\0"), browser.ecdh.getPublicKey(), senderPublic]);
  const ikm = Buffer.from(hkdfSync("sha256", shared, browser.auth, info, 32));
  const key = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const decipher = createDecipheriv("aes-128-gcm", key, nonce);
  decipher.setAuthTag(sealed.subarray(sealed.length - 16));
  const padded = Buffer.concat([decipher.update(sealed.subarray(0, sealed.length - 16)), decipher.final()]);
  if (padded[padded.length - 1] !== 2) throw new Error("bad padding delimiter");
  return padded.subarray(0, padded.length - 1).toString("utf8");
}

/** Checks a `vapid t=..., k=...` header against the public key; returns the claims. */
export function verifyVapid(header: string, publicKey: string): Record<string, unknown> {
  const match = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/u.exec(header);
  if (match === null) throw new Error("not a vapid header");
  const [, head, claims, signature, k] = match;
  if (k !== publicKey) throw new Error("wrong k");
  const point = Buffer.from(publicKey, "base64url");
  const key = createPublicKey({
    format: "jwk",
    key: {
      crv: "P-256",
      kty: "EC",
      x: point.subarray(1, 33).toString("base64url"),
      y: point.subarray(33).toString("base64url")
    }
  });
  const ok = createVerify("SHA256")
    .update(`${head}.${claims}`)
    .verify({ dsaEncoding: "ieee-p1363", key }, Buffer.from(signature ?? "", "base64url"));
  if (!ok) throw new Error("bad signature");
  expect(JSON.parse(Buffer.from(head ?? "", "base64url").toString())).toEqual({ alg: "ES256", typ: "JWT" });
  return JSON.parse(Buffer.from(claims ?? "", "base64url").toString()) as Record<string, unknown>;
}

export interface Pushed {
  readonly body: Buffer;
  readonly headers: Readonly<Record<string, string>>;
  readonly url: string;
}

/** A push service in a function: records every call and answers with `answer(url)`. */
export function fakeService(answer: (url: string, signal: AbortSignal) => Promise<number> | number = () => 201): {
  readonly calls: Pushed[];
  readonly fetch: PushFetch;
  inFlight: number;
  peak: number;
} {
  const state = { calls: [] as Pushed[], inFlight: 0, peak: 0 };
  const fetch: PushFetch = async (url, init) => {
    state.calls.push({ body: init.body, headers: init.headers, url });
    state.inFlight += 1;
    state.peak = Math.max(state.peak, state.inFlight);
    try {
      return { status: await answer(url, init.signal) };
    } finally {
      state.inFlight -= 1;
    }
  };
  return {
    calls: state.calls,
    fetch,
    get inFlight() {
      return state.inFlight;
    },
    get peak() {
      return state.peak;
    }
  };
}
