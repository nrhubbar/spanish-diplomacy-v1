import { createECDH, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { allowedEndpoint } from "../../../server/notify/endpoint";
import {
  encryptPayload,
  fromB64,
  publicKeyOf,
  validKeys,
  vapidAuthorization,
  vapidKeys
} from "../../../server/notify/webpush";
import { decrypt, fakeBrowser, verifyVapid } from "./support";

describe("message encryption (RFC 8291)", () => {
  it("reproduces the RFC's own example byte for byte", () => {
    const sender = createECDH("prime256v1");
    sender.setPrivateKey(fromB64("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"));
    const body = encryptPayload(
      Buffer.from("When I grow up, I want to be a watermelon"),
      {
        auth: "BTBZMqHH6r4Tts7J_aSIgg",
        p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4"
      },
      { ephemeral: sender, salt: fromB64("DGv6ra1nlYgDCS1FRnbzlw") }
    );
    expect(body.toString("base64url")).toBe(
      "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN"
    );
  });

  it("decrypts with the subscription's keys, and with nobody else's", () => {
    const browser = fakeBrowser();
    const body = encryptPayload(Buffer.from('{"a":1}'), browser.keys);
    expect(decrypt(browser, body)).toBe('{"a":1}');
    expect(() => decrypt(fakeBrowser(), body)).toThrow();
    expect(encryptPayload(Buffer.from("x"), browser.keys).equals(body)).toBe(false);
  });

  it("checks keys: sizes, the point, the curve", () => {
    const good = fakeBrowser().keys;
    expect(validKeys(good)).toBe(true);
    expect(validKeys({ ...good, auth: randomBytes(8).toString("base64url") })).toBe(false);
    expect(validKeys({ ...good, p256dh: randomBytes(65).toString("base64url") })).toBe(false);
    expect(
      validKeys({ ...good, p256dh: Buffer.concat([Buffer.from([4]), randomBytes(64)]).toString("base64url") })
    ).toBe(false);
    expect(validKeys({ ...good, p256dh: "AAAA" })).toBe(false);
  });
});

describe("VAPID (RFC 8292)", () => {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  const keys = vapidKeys(ecdh.getPrivateKey().toString("base64url"));

  it("derives the public key and signs a token that verifies, for the push service's origin", () => {
    expect(keys.publicKey).toBe(ecdh.getPublicKey().toString("base64url"));
    expect(publicKeyOf(keys.privateKey)).toBe(keys.publicKey);
    const header = vapidAuthorization(
      new URL("https://fcm.googleapis.com/fcm/send/xyz?q=1"),
      keys,
      "mailto:ops@example.com",
      1_800_000_000_000
    );
    const claims = verifyVapid(header, keys.publicKey);
    expect(claims).toEqual({
      aud: "https://fcm.googleapis.com",
      exp: 1_800_000_000 + 43_200,
      sub: "mailto:ops@example.com"
    });
  });

  it("is refused by another key", () => {
    const other = createECDH("prime256v1");
    other.generateKeys();
    const header = vapidAuthorization(new URL("https://fcm.googleapis.com/x"), keys, "mailto:a@b.c", 0);
    expect(() => verifyVapid(header, other.getPublicKey().toString("base64url"))).toThrow();
    expect(() => verifyVapid("Bearer x", keys.publicKey)).toThrow("not a vapid");
  });
});

describe("the push service allow-list", () => {
  it.each([
    "https://fcm.googleapis.com/fcm/send/abc",
    "https://updates.push.services.mozilla.com/wpush/v2/abc",
    "https://db5p.notify.windows.com/?token=abc",
    "https://web.push.apple.com/abc",
    "https://FCM.googleapis.com/fcm/send/abc"
  ])("allows %s", (endpoint) => {
    expect(allowedEndpoint(endpoint)).toBeInstanceOf(URL);
  });

  it.each([
    "http://fcm.googleapis.com/x",
    "https://evil.example/x",
    "https://fcm.googleapis.com.evil.example/x",
    "https://evilfcm.googleapis.com/x",
    "https://notify.windows.com/x",
    "https://x.notify.windows.com.evil.example/x",
    "https://127.0.0.1/x",
    "https://169.254.169.254/latest",
    "https://fcm.googleapis.com:8443/x",
    "https://user:pw@fcm.googleapis.com/x",
    "https://fcm.googleapis.com/x#frag",
    "ftp://fcm.googleapis.com/x",
    "not a url",
    `https://fcm.googleapis.com/${"a".repeat(1000)}`
  ])("refuses %s", (endpoint) => {
    expect(allowedEndpoint(endpoint)).toBeUndefined();
  });
});
