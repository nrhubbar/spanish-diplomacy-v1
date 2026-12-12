import type { GameId } from "../../main/game/types";
import type { Log } from "../app/ports";
import type { GameChange } from "../socket/types";
import type { Job } from "../store/port";
import type { TurnDeps } from "../turn";

/**
 * The worker: the work the APIs only ask for. The state machine (cloud) or the local job runner
 * hands it one event; it does the work, deletes the job's item, and tells the game's watchers.
 */

/**
 * One call of the worker Lambda, as the state machine sends it: `setup` and `resolve` from a job
 * item, `fail` from its Catch after every retry (`error` is what the last try said).
 */
export interface WorkerEvent {
  readonly error?: string;
  readonly gameId: string;
  readonly kind: "fail" | "resolve" | "setup";
  readonly turnNumber?: number;
}

export interface WorkerResult {
  readonly gameId: string;
  readonly kind: WorkerEvent["kind"];
  /** What came of it: `ready` (set up), a resolve outcome, `stuck` (given up on), or why there was nothing to do. */
  readonly outcome: string;
  readonly turnNumber?: number;
}

export interface WorkerDeps {
  /** Tells the platform a job's item was written again (the local runner runs it; on AWS the stream does). */
  readonly again?: (job: Job) => void;
  /** Tells the game's watchers it changed (the socket). Absent where there is none. A failure is logged, never thrown. */
  readonly changed?: (change: GameChange) => Promise<void>;
  readonly log: Log;
  /** The turn service's own deps: the store, the clock, entropy, the scenarios and what follows a commit. */
  readonly turn: TurnDeps;
}

/** A thrown error that a retry may cure (the store stayed busy): the state machine tries again. */
export class WorkerBusy extends Error {
  constructor(gameId: GameId, what: string) {
    super(`The store stayed busy ${what} for ${gameId}.`);
    this.name = "WorkerBusy";
  }
}
