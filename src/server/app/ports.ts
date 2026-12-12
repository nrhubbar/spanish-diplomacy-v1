import type { Scenario } from "../../main/engine/types";
import type { PushStore } from "../notify/store";
import type { PushFetch } from "../notify/send";
import type { Entropy } from "../entropy/fetch";
import type { GameStore, Job } from "../store/port";
import type { PostResult } from "../socket/types";

/**
 * Every downstream dependency of the server, as a small interface with no cloud type in it. A
 * platform (`platform/cloud`, `platform/local`) supplies one of each; `createApp` builds the
 * application over them. To add one: see `src/server/README.md`.
 */
export type { Entropy, GameStore, Job, PostResult, PushStore };

/** Milliseconds since the epoch. */
export type Clock = () => number;

/** How much a line matters. A platform writes the lines at or above its `LOG_LEVEL` (default `info`). */
export type LogLevel = "debug" | "error" | "info" | "warn";

/** One JSON-able line, written as one line to the platform's log. Never a token, an email, entropy, orders or chat text. Level `info` when absent. */
export type Log = (line: object, level?: LogLevel) => void;

/** The order of the levels: a line is written when its rank is at least the platform's. */
export const logRank: Readonly<Record<LogLevel, number>> = { debug: 0, error: 3, info: 1, warn: 2 };

/** The worker's two halves for one job: do it (idempotent), or, after every retry failed, give up on it (`error` says why). */
export interface JobWork {
  readonly fail: (job: Job, error: string) => Promise<unknown>;
  readonly run: (job: Job) => Promise<unknown>;
}

/**
 * What happens once a job's item is written to the store. The APIs only write the store; the
 * work runs elsewhere. Cloud: nothing here (the table's stream, an EventBridge Pipe and a Step
 * Functions state machine invoke the worker Lambda). Local: the same worker, in this process, after
 * the request has answered. Never throws and never waits for the work.
 */
export interface Jobs {
  readonly started: (job: Job, work: JobWork) => void;
}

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
  readonly jobs: Jobs;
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
