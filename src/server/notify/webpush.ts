import {
  createCipheriv,
  createECDH,
  createPrivateKey,
  createSign,
  hkdfSync,
  randomBytes,
  type ECDH
} from "node:crypto";

/**
 * Web Push with Node's `crypto` alone: the message encryption of RFC 8291 (aes128gcm, RFC 8188)
 * and the sender identification of RFC 8292 (VAPID, an ES256 token). Chosen over the `web-push`
 * package because it is about 100 lines we can test against the RFC's own vector, takes the
 * HTTP client as a parameter (so a test or a timeout owns the call), adds nothing to the
 * Lambda's bundle and leaves no dependency to audit. Nothing here logs or returns a key.
 */

const b64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString("base64url");
export const fromB64 = (text: string): Buffer => Buffer.from(text, "base64url");

/** A browser's subscription keys, base64url as `PushSubscription.toJSON()` gives them. */
export interface SubscriptionKeys {
  readonly auth: string;
  readonly p256dh: string;
}

export interface EncryptOptions {
  /** Tests pin these; production draws fresh ones for every message. */
  readonly ephemeral?: ECDH;
  readonly salt?: Uint8Array;
}

/** The keys' shape: a 16-byte secret and an uncompressed P-256 point that really is on the curve. */
export function validKeys(keys: SubscriptionKeys): boolean {
  const auth = fromB64(keys.auth);
  const point = fromB64(keys.p256dh);
  if (auth.length !== 16 || point.length !== 65 || point[0] !== 4) return false;
  try {
    const probe = createECDH("prime256v1");
    probe.generateKeys();
    probe.computeSecret(point);
    return true;
  } catch {
    return false;
  }
}

/** The body of a push message: the RFC 8291 aes128gcm record for `plaintext` (one record). */
export function encryptPayload(plaintext: Uint8Array, keys: SubscriptionKeys, options: EncryptOptions = {}): Buffer {
  const receiver = fromB64(keys.p256dh);
  const auth = fromB64(keys.auth);
  const sender = options.ephemeral ?? createECDH("prime256v1");
  if (options.ephemeral === undefined) sender.generateKeys();
  const senderPublic = sender.getPublicKey();
  // The one random value made here: the message's public encryption salt (RFC 8188), not game entropy; a test passes its own.
  // eslint-disable-next-line no-restricted-syntax
  const salt = Buffer.from(options.salt ?? randomBytes(16));
  const shared = sender.computeSecret(receiver);
  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\0"), receiver, senderPublic]);
  const ikm = Buffer.from(hkdfSync("sha256", shared, auth, keyInfo, 32));
  const cek = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  // 0x02 closes the last (here the only) record.
  const sealed = Buffer.concat([
    cipher.update(Buffer.concat([Buffer.from(plaintext), Buffer.from([2])])),
    cipher.final(),
    cipher.getAuthTag()
  ]);
  const recordSize = Buffer.alloc(4);
  recordSize.writeUInt32BE(4096);
  return Buffer.concat([salt, recordSize, Buffer.from([senderPublic.length]), senderPublic, sealed]);
}

/** A VAPID key pair: the private scalar `d` (32 bytes) and the public point derived from it. */
export interface VapidKeys {
  readonly privateKey: string;
  readonly publicKey: string;
}

/** The public key (uncompressed point, base64url) for a private scalar. */
export function publicKeyOf(privateKey: string): string {
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(fromB64(privateKey));
  return b64(ecdh.getPublicKey());
}

export function vapidKeys(privateKey: string): VapidKeys {
  return { privateKey, publicKey: publicKeyOf(privateKey) };
}

/** The `Authorization` header value for one push service: `vapid t=<token>, k=<public key>`. */
export function vapidAuthorization(endpoint: URL, keys: VapidKeys, subject: string, nowMs: number): string {
  const point = fromB64(keys.publicKey);
  const key = createPrivateKey({
    format: "jwk",
    key: { crv: "P-256", d: keys.privateKey, kty: "EC", x: b64(point.subarray(1, 33)), y: b64(point.subarray(33, 65)) }
  });
  const part = (value: unknown): string => b64(Buffer.from(JSON.stringify(value)));
  // The token may live at most 24 hours; 12 is the usual choice.
  const unsigned = `${part({ alg: "ES256", typ: "JWT" })}.${part({ aud: endpoint.origin, exp: Math.floor(nowMs / 1000) + 12 * 3600, sub: subject })}`;
  const signature = createSign("SHA256").update(unsigned).sign({ dsaEncoding: "ieee-p1363", key });
  return `vapid t=${unsigned}.${b64(signature)}, k=${keys.publicKey}`;
}
