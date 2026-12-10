import type { PlayerId } from "../../main/game/types";
import { handleDisconnect, handleMessage, logConnect } from "../socket/handlers";
import type { SocketDeps, SocketLog } from "../socket/types";
import type { AuthorizerPlatform, SocketPlatform } from "./ports";

/**
 * The push-only socket, transport-neutral. `authorize` checks the token of a connect (the cloud
 * gateway calls it before it lets the connection in; the local server does the same). After it,
 * the transport knows who the connection is and passes it on every message: messages never carry
 * identity.
 */
export interface Authorizer {
  /** The player a token names, or nothing (and the connect must be refused). Logs one line, never the token. */
  readonly authorize: (token: string | undefined) => Promise<string | undefined>;
}

export interface SocketApp {
  /** A connection was let in. */
  readonly connect: () => void;
  readonly disconnect: (connectionId: string) => Promise<void>;
  /**
   * A message of a connection. `sub` is the identity the transport recorded at connect; `via`
   * names the gateway for replies, when the platform needs it. "no-identity" means the transport
   * has no subject for the connection (it should refuse).
   */
  readonly message: (call: {
    readonly connectionId: string;
    readonly data: string | undefined;
    readonly sub: string | undefined;
    readonly via?: string;
  }) => Promise<"no-identity" | "ok">;
}

/** The socket's own dependencies, from a platform. */
export function socketDepsOf(platform: SocketPlatform, via?: string): SocketDeps {
  return {
    log: platform.log,
    now: platform.clock,
    post: (connectionId, data) => platform.sockets.post(connectionId, data, via),
    stage: platform.settings.stage,
    store: platform.store
  };
}

export function createAuthorizer({ clock, log, settings, tokens }: AuthorizerPlatform): Authorizer {
  return {
    authorize: async (token) => {
      const started = clock();
      const sub = typeof token === "string" && token !== "" ? await tokens.verify(token) : undefined;
      const line: SocketLog = {
        action: "Authorize",
        durationMs: Math.max(0, clock() - started),
        outcome: sub === undefined ? "unauthorized" : "ok",
        stage: settings.stage,
        time: new Date(started).toISOString()
      };
      log(line);
      return sub;
    }
  };
}

export function createSocketApp(platform: SocketPlatform): SocketApp {
  const deps = socketDepsOf(platform);
  return {
    connect: () => {
      logConnect(deps, "Connect", "ok");
    },
    disconnect: (connectionId) => handleDisconnect(deps, connectionId),
    message: async ({ connectionId, data, sub, via }) => {
      const bound = socketDepsOf(platform, via);
      if (typeof sub !== "string" || sub === "") {
        logConnect(bound, "Message", "no-identity");
        return "no-identity";
      }
      await handleMessage(bound, { connectionId, playerId: sub as PlayerId }, data);
      return "ok";
    }
  };
}
