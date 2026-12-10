import type { Scenario } from "../../main/engine/types";
import type { PushStore } from "../notify/store";
import type { PushFetch } from "../notify/send";
import type { Entropy } from "../entropy/fetch";
import type { GameStore } from "../store/port";
import type { PostResult } from "../socket/types";

/**
 * Every downstream dependency of the server, as a small interface with no cloud type in it. A
 * platform (`platform/cloud`, `platform/local`) supplies one of each; `createApp` builds the
 * application over them. To add one: see `src/server/README.md`.
 */
export type { Entropy, GameStore, PostResult, PushStore };

/** Milliseconds since the epoch. */
export type Clock = () => number;

/** One JSON-able line, written as one line to the platform's log. Never a token, an email, entropy, orders or chat text. */
export type Log = (line: object, level?: "error" | "info") => void;

/** Reads a secret's text (the web push signing key). */
export interface Secrets {
  readonly read: (secretId: string) => Promise<string>;
}

/**
 * Sends one text frame to one socket connection. `via` names the socket gateway a call came in on,
 * when the platform needs to know (the cloud socket Lambda reads it from its event); otherwise the
 * platform's own. Resolves "gone" for a connection that is closed; any other failure rejects.
 */
export interface SocketPoster {
  readonly post: (connectionId: string, data: string, via?: string) => Promise<PostResult>;
}

/** The HTTP call to a browser push service (`fetch`, or a recorder). */
export type PushSender = PushFetch;

/** A shipped scenario with its data version, or nothing for an id we do not have. */
export type Scenarios = (id: string) => { readonly scenario: Scenario; readonly version: string } | undefined;

/** Checks a socket token and names its owner, or answers nothing for a token that is not valid. Never throws. */
export interface TokenVerifier {
  readonly verify: (token: string) => Promise<string | undefined>;
}

/** What differs between deployments besides the ports. */
export interface Settings {
  readonly stage: string;
  /** Tell a game's watchers over the socket after a change. Off where there is no socket. */
  readonly socketPush: boolean;
  /** Web push to players' devices. Absent, no push is sent (a deploy without the key still plays). */
  readonly webPush?: {
    /** All of an invocation's notifications share this long, after the last turn, before they are cut off. Default 3000. */
    readonly budgetMs?: number;
    /** Names the signing key to the secrets port. */
    readonly secretId: string;
    /** The VAPID `sub` claim: a mailto: or https: address the push service can reach the sender at. */
    readonly subject: string;
  };
}

/** What the socket Lambda needs and no more: no scenarios, no engine, no entropy, no tokens. `Platform` is one. */
export type SocketPlatform = Pick<Platform, "clock" | "log" | "sockets" | "store"> & {
  readonly settings: Pick<Settings, "stage">;
};

/** What the socket's authorizer needs: the token verifier, the clock and the log. `Platform` is one. */
export type AuthorizerPlatform = Pick<Platform, "clock" | "log" | "tokens"> & {
  readonly settings: Pick<Settings, "stage">;
};

export interface Platform {
  readonly clock: Clock;
  readonly entropy: Entropy;
  readonly log: Log;
  readonly push: PushStore;
  readonly pushSender: PushSender;
  readonly scenarios: Scenarios;
  readonly secrets: Secrets;
  readonly settings: Settings;
  readonly sockets: SocketPoster;
  readonly store: GameStore;
  readonly tokens: TokenVerifier;
}
