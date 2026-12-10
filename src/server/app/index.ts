import type { GameId } from "../../main/game/types";
import { fetchEntropy } from "../entropy/fetch";
import type { Deps } from "../http/types";
import { notifyGameChanged } from "../socket/notify";
import type { GameChange } from "../socket/types";
import { composeAfterCommit } from "../turn/compose";
import type { CommittedTurn, ResolveResult, TurnDeps } from "../turn";
import { createHttp, maxBodyBytes, type HttpCall, type HttpReply } from "./http";
import type { Platform } from "./ports";
import { pushNotifier } from "./push";
import { purgeExpired, type ExpiredGame } from "./purge";
import { createAuthorizer, createSocketApp, socketDepsOf, type Authorizer, type SocketApp } from "./socket";
import { createSweep, settledResolve, type TurnEvent, type TurnSummary } from "./turn";

export type { HttpCall, HttpReply } from "./http";
export type { Platform } from "./ports";
export type { ExpiredGame } from "./purge";
export type { TurnEvent, TurnSummary } from "./turn";
export { maxBodyBytes };

/**
 * The server, transport-neutral: every rule and policy lives here or below. A transport (a Lambda
 * entry, the local server) translates its event into one of these calls and the reply back, and
 * adds nothing.
 */
export interface App {
  /** One of the game's public actions. */
  readonly http: (call: HttpCall) => Promise<HttpReply>;
  /** Removes what expired games left behind. Resolves with the ids of the games that failed (retry those). */
  readonly purge: (games: readonly ExpiredGame[]) => Promise<{ readonly failed: readonly string[] }>;
  /**
   * Resolves the game's turn if every seat has ended it, then waits (within a budget) for the
   * notifications that started. Safe to call any number of times.
   */
  readonly resolve: (gameId: GameId) => Promise<ResolveResult>;
  /** The socket: its connections and messages, and the check of a connect's token. */
  readonly socket: Authorizer & SocketApp;
  /** The clock's wake-up: resolves the named game if it is ready, then every game whose deadline has passed. Throws if any game fails. */
  readonly sweep: (event?: TurnEvent) => Promise<TurnSummary>;
}

/** Builds every `deps` object once, over the platform's ports. */
export function createApp(platform: Platform): App {
  const { clock, log, settings, store } = platform;
  const { stage } = settings;
  const socketDeps = socketDepsOf(platform);
  const changed = settings.socketPush
    ? async (change: GameChange): Promise<void> => {
        await notifyGameChanged(socketDeps, change);
      }
    : undefined;
  const notifier = pushNotifier({
    clock,
    log,
    push: platform.push,
    secrets: platform.secrets,
    sender: platform.pushSender,
    settings,
    store
  });
  // After a commit, tell the game's watchers (no state: they fetch it) and the players' devices. Each runs on its own: one failing never stops the other.
  const afterCommit = composeAfterCommit([
    changed === undefined
      ? undefined
      : async (turn: CommittedTurn) => {
          await changed({
            gameId: turn.gameId,
            kind: "turn-resolved",
            turnNumber: turn.nextTurn,
            version: turn.version
          });
          // Pacts and the ledger after a resolution go to everyone watching: only what a spectator could read changed.
          if (turn.standing)
            await changed({ gameId: turn.gameId, kind: "trust", turnNumber: turn.nextTurn, version: turn.version });
        },
    notifier?.afterCommit
  ]);
  const turnDeps: TurnDeps = {
    ...(afterCommit === undefined ? {} : { afterCommit }),
    ...(notifier === undefined ? {} : { settle: notifier.settle }),
    entropy: () => fetchEntropy(platform.entropy),
    log,
    now: clock,
    scenarios: platform.scenarios,
    stage,
    store
  };
  const resolve = settledResolve(turnDeps);
  const deps: Deps = {
    ...(changed === undefined ? {} : { changed }),
    entropy: () => platform.entropy.generate(64),
    log,
    now: clock,
    push: platform.push,
    resolve,
    scenarios: platform.scenarios,
    stage,
    store
  };
  const sweep = createSweep(turnDeps);
  return {
    http: createHttp(deps),
    purge: (games) => purgeExpired(store, games, log),
    resolve,
    socket: { ...createAuthorizer(platform), ...createSocketApp(platform) },
    sweep: (event = {}) => sweep(event)
  };
}
