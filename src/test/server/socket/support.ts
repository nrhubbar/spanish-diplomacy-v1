import { generateKeyPairSync, createSign, type KeyObject } from "node:crypto";
import type { GameStore } from "../../../server/store/port";
import { createMemoryStore } from "../../../server/store/memory";
import type { PostResult, SocketDeps, SocketLog } from "../../../server/socket/types";
import type { Jwk, JwtConfig } from "../../../server/socket/jwt";

export const issuer = "https://cognito-idp.eu-west-1.amazonaws.com/pool-1";
export const clientId = "client-1";
export const clock = 1_800_000_000_000;

const pair = generateKeyPairSync("rsa", { modulusLength: 2048 });
const other = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwkOf = (key: KeyObject, kid: string): Jwk => ({
  ...(key.export({ format: "jwk" }) as { e: string; n: string }),
  kid,
  kty: "RSA"
});
export const publicKeys: readonly Jwk[] = [jwkOf(pair.publicKey, "kid-1")];

const b64 = (value: unknown): string =>
  Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");

export interface TokenOptions {
  readonly claims?: Record<string, unknown>;
  readonly header?: Record<string, unknown>;
  readonly signWith?: "other" | "real";
}

/** A signed RS256 token like Cognito's id token; any part can be overridden. */
export function makeToken(sub = "sub-ana", options: TokenOptions = {}): string {
  const head = b64({ alg: "RS256", kid: "kid-1", ...options.header });
  const body = b64({ aud: clientId, exp: clock / 1000 + 3600, iss: issuer, sub, token_use: "id", ...options.claims });
  const signer = createSign("RSA-SHA256");
  signer.update(`${head}.${body}`);
  return `${head}.${body}.${signer.sign((options.signWith === "other" ? other : pair).privateKey).toString("base64url")}`;
}

export const jwtConfig = (keys: JwtConfig["keys"] = () => Promise.resolve(publicKeys)): JwtConfig => ({
  clientId,
  issuer,
  keys,
  now: () => clock
});

export interface SocketHarness {
  readonly deps: SocketDeps;
  /** Sent frames, by connection. */
  readonly frames: Map<string, string[]>;
  /** Connections whose post answers "gone". */
  readonly gone: Set<string>;
  /** Connections whose post throws. */
  readonly failing: Set<string>;
  readonly logs: SocketLog[];
  readonly store: GameStore;
}

export function socketHarness(store: GameStore = createMemoryStore()): SocketHarness {
  const frames = new Map<string, string[]>();
  const gone = new Set<string>();
  const failing = new Set<string>();
  const logs: SocketLog[] = [];
  const deps: SocketDeps = {
    log: (line) => {
      logs.push(line);
    },
    now: () => clock,
    post: (connectionId, data): Promise<PostResult> => {
      if (failing.has(connectionId)) return Promise.reject(new Error("boom"));
      if (gone.has(connectionId)) return Promise.resolve("gone");
      frames.set(connectionId, [...(frames.get(connectionId) ?? []), data]);
      return Promise.resolve("ok");
    },
    stage: "test",
    store
  };
  return { deps, failing, frames, gone, logs, store };
}
