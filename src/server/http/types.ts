import { operationGroups } from "../../api/operations";
import type { Scenarios } from "../app/ports";
import type { PlayerId } from "../../main/game/types";
import type { PushStore } from "../notify/store";
import type { GameStore, Job } from "../store/port";
import type { GameChange } from "../socket/types";

/** What a handler needs, passed in so tests (and `npm run dev:server`) can fake all of it. */
export interface Deps {
  /**
   * Tells the game's watchers (the socket) that it changed, after a mutating action saved. Absent
   * where there is no socket. A rejection is swallowed by the caller: a push never fails an action.
   */
  readonly changed?: (change: GameChange) => Promise<void>;
  /** 64 fresh random bytes per call (KMS GenerateRandom in a Lambda). Never returned in any response. */
  readonly entropy: () => Promise<Uint8Array>;
  /**
   * Called after a save that wrote a job's item (a new game's setup, a turn every seat has ended):
   * tells the platform, which runs the worker (local) or leaves it to the table's stream (cloud).
   * The action never does the work itself. Absent: nothing is told (the stream alone runs jobs).
   * A rejection goes to the action's log line, never to the player: the job's item is stored.
   */
  readonly startJob?: (job: Job) => Promise<void>;
  /** One JSON-able line per action. The adapter writes it to the log as one line. */
  readonly log: (line: ActionLog) => void;
  readonly now: () => number;
  /** Push subscriptions (the notify card). Absent, the two push actions answer "unavailable". */
  readonly push?: PushStore;
  /** A shipped scenario with its data version, or nothing for an id we do not have. */
  readonly scenarios: Scenarios;
  readonly stage: string;
  readonly store: GameStore;
}

/** Who is calling: from the verified token's claims, never from a request body. */
export interface Caller {
  readonly playerId: PlayerId;
}

/** The one line an action logs. No token, no email, no chat text, no player id. */
export interface ActionLog {
  readonly action: string;
  readonly durationMs: number;
  /** When something threw: the error's name and message only (`describeError`). */
  readonly error?: string;
  readonly faction?: string;
  readonly gameId?: string;
  /** `ok`, or the refusal code. */
  readonly outcome: string;
  /** A talk refusal's reason: the engine's code. Never what was said. */
  readonly reason?: string;
  /** The platform's id for the request (Lambda's request id), when the host gave one. */
  readonly requestId?: string;
  /** The first request this process served (a Lambda cold start), when the host says so. */
  readonly cold?: true;
  /** Saves tried again after a lost race. */
  readonly retries?: number;
  readonly stage: string;
  /** Where the time went, in milliseconds (scenario load, store). */
  readonly steps?: Readonly<Record<string, number>>;
  readonly time: string;
  readonly turn?: number;
}

export interface Reply {
  readonly body: unknown;
  /** Set when the answer hides an error from the player: goes to the action's log line, never to the response. */
  readonly error?: string;
  /** More for the action's log line, never the response: saves tried again after a lost race, and where the time went. */
  readonly detail?: { readonly retries?: number; readonly steps?: Readonly<Record<string, number>> };
  readonly status: number;
}

/** Every action, from the API's model (`model/`, through `npm run api:gen`): the stack makes one route of each. */
export const actionNames = Object.keys(operationGroups) as readonly (keyof typeof operationGroups)[];
export type ActionName = keyof typeof operationGroups;

/**
 * What each action is about, so a subset is read from here rather than listed again: `game` (the
 * games, seats and turns), `treaty` (drafts and agreements), `talk` (chat), `advice` (a computer's
 * opinion of a draft) and `push` (a device's subscription, not about any game) and `profile` (the caller's own display
 * name). Treaty, talk and advice are the chatty routes the gateway throttles on their own. Each operation's group is
 * its one `@tags` entry in the model.
 */
export type ActionGroup = (typeof operationGroups)[ActionName];

export const actionGroups: Readonly<Record<ActionName, ActionGroup>> = operationGroups;

/** The actions of the groups named, in the order of `actionNames`. */
export const actionsIn = (...groups: readonly ActionGroup[]): readonly ActionName[] =>
  actionNames.filter((name) => groups.includes(actionGroups[name]));
