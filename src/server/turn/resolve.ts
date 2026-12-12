import { clockDeadline, playersOf, runningClocks, turnDeadline } from "../../main/game/clock";
import { expireTurn, recordProblem, resolveReady } from "../../main/game/service";
import type { GameId, GameRecord, ResolveEntropy } from "../../main/game/types";
import { diplomacyView } from "../../main/engine/diplomacy/view";
import type { Scenario } from "../../main/engine/types";
import type { Scenarios } from "../app/ports";
import { describeError } from "../http/error";
import { StoreError, type DeadlineChange, type GameStore, type SaveResult, type StoredGame } from "../store/port";

export type ResolveReason = "all-sent" | "deadline";

/** What one call came to. Only "resolved" means this call committed a turn. */
export type ResolveOutcome =
  /** This call committed at least one turn. */
  | "resolved"
  /** Someone else did (a lost race, a duplicate, a retry): nothing was done. */
  | "already-resolved"
  /** Not everyone has sent, or the deadline is not here. */
  | "not-ready"
  | "stopped"
  | "ended"
  | "turn-limit"
  | "unknown-game"
  /** The next turn does not fit the store: the game was stopped with `stopReason: "too-large"` and left the sweep. */
  | "too-large"
  /** The game cannot be played by this code (versions) or the service refused. */
  | "refused"
  /** The store stayed busy through every retry: nothing committed, try again. */
  | "contention";

export interface ResolveResult {
  readonly gameId: GameId;
  readonly outcome: ResolveOutcome;
  /** Turns this call committed (more than one only for a game of computers). */
  readonly resolved: number;
}

/** Handed to `afterCommit` once per committed turn. Holds nothing secret: no entropy, no orders. */
export interface CommittedTurn {
  readonly ended: boolean;
  /** The public trust ledger, wars or public pacts changed with this turn (worked out from what a spectator reads, so a secret treaty never sets it). */
  readonly standing?: boolean;
  readonly gameId: GameId;
  /** The turn that now awaits planning, or the last one when the game has ended. */
  readonly nextTurn: number;
  readonly reason: ResolveReason;
  readonly resolvedTurn: number;
  /** The game's version after the save. */
  readonly version: number;
}

export interface LogLine {
  readonly action: "ResolveTurn";
  readonly battles?: number;
  readonly durationMs: number;
  readonly gameId: string;
  readonly orders?: number;
  /** When something went wrong that an operator should read: the error's name and message only. */
  readonly error?: string;
  /** `stuck`: the job state machine gave up on this turn after every retry (worker/fail.ts). */
  readonly outcome: ResolveOutcome | "after-commit-failed" | "stuck";
  readonly reason: ResolveReason;
  readonly refusals?: number;
  readonly stage: string;
  /** Where a committed turn's time went, in milliseconds: reading the game, resolving it (and planning the next), saving it. */
  readonly steps?: { readonly load: number; readonly resolve: number; readonly store: number };
  readonly time: string;
  readonly turn?: number;
}

export interface TurnDeps {
  /** Runs only after a successful save. A failure is logged and never undoes or repeats the turn. */
  readonly afterCommit?: (turn: CommittedTurn) => Promise<void> | void;
  /**
   * Waits, within a shared budget, for work `afterCommit` only started (push notifications). The
   * Lambda that owns these deps calls it once before it returns; `resolveTurn` never does.
   */
  readonly settle?: () => Promise<void>;
  /**
   * The debug-level line: after a committed turn, what each computer faction planned for the next
   * one, as counts by order kind (never the orders). Absent, nothing is said.
   */
  readonly debug?: (line: object) => void;
  /** Fetches 2 x 32 bytes, once per resolution, before the synchronous service runs. */
  readonly entropy: (gameId: GameId, turn: number) => Promise<ResolveEntropy>;
  readonly log: (line: LogLine) => void;
  /**
   * Turns a game of computers may resolve in one invocation before it re-triggers itself. Default
   * 5: a 1805 turn costs 2 to 4 s on ARM, so five turns stay well inside the Lambda's timeout.
   */
  readonly maxTurnsPerInvocation?: number;
  /** Times the whole load-resolve-save is retried on store contention. Default 3. */
  readonly contentionRetries?: number;
  /** Times a lost race (another writer saved first) is reloaded and decided again. Default 5. */
  readonly conflictRetries?: number;
  /** Turns in a row without a human acting before a game stops itself. Default 3. */
  readonly idleTurnLimit?: number;
  /** A game of computers plays at most this many turns; then it stops (its deadline is cleared). Default 300. */
  readonly turnLimit?: number;
  readonly now: () => number;
  /** The rules a game was made with, or nothing for a scenario this server does not ship. */
  readonly scenarios: Scenarios;
  readonly stage: string;
  readonly store: GameStore;
}

export interface ResolveOptions {
  /** The turn the caller means (a deadline's, a trigger's). A game on another turn is "already-resolved". */
  readonly turnNumber?: number;
}

/** Nobody is waited on: paused or stopped, still being set up, or given up on by the worker. */
const stopped = (record: GameRecord): boolean =>
  record.status === "stopped" || record.status === "setting-up" || record.status === "stuck";
const everyoneEnded = (record: GameRecord): boolean =>
  Object.values(record.orders).every((saved) => saved?.ended === true);
const countOf = (turn: GameRecord["turns"][number] | undefined, kinds: readonly string[]): number =>
  turn?.outcomes.filter((outcome) => kinds.includes(outcome.kind)).length ?? 0;

/**
 * What an api handler adds to the save that leaves every seat ended (End Turn by the last human):
 * `saveGame(record, version, now, { deadline: deadlineWhenSent(record, now) })`. The sweep then
 * finds the turn even if the inline `resolveIfReady` that follows never runs. Absent when someone
 * is still planning (leave the deadline alone).
 */
export function deadlineWhenSent(record: GameRecord, now: number): DeadlineChange | undefined {
  return record.status === "planning" && everyoneEnded(record)
    ? { at: now, turnNumber: record.state.turnNumber }
    : undefined;
}

/**
 * What a handler adds to the save that takes a seat's End Turn back (`reopened` is the record after
 * it, `before` the one it was made from). When every seat had ended, the last End Turn left the
 * due-now row for the sweep; it must go in this very save, or the sweep would find the turn due and
 * time the reopened seat out: the turn's own deadline takes its place (read from the seats' clocks),
 * or the row is cleared for a game with no timer. While others were still planning the row is the
 * turn's own, and is left alone (`undefined`). `"late"`: the turn's own deadline has already passed.
 */
export function deadlineWhenReopened(
  before: GameRecord,
  reopened: GameRecord,
  now: number
): DeadlineChange | "late" | undefined {
  if (reopened.status !== "planning" || !everyoneEnded(before)) return undefined;
  if (reopened.timerMinutes === 0) return "clear";
  const at = clockDeadline(reopened);
  if (at === undefined) return "clear";
  return at <= now ? "late" : { at, turnNumber: reopened.state.turnNumber };
}

/**
 * Time is up: every seat still planning is marked as timed out, so its last saved orders stand
 * and its units without orders dig in (the service's `expire`). A clock that was never started
 * is treated as spent too: the deadline is the server's word, not the clock's.
 */
function atDeadline(
  scenario: Scenario,
  record: GameRecord,
  now: number,
  entropy: ResolveEntropy
): ReturnType<typeof expireTurn> {
  const spent = { budgetMs: 0, runningSince: now, spentMs: 0 };
  const clocks = {
    ...record.clocks,
    ...Object.fromEntries(
      Object.entries(record.orders).flatMap(([id, saved]) => (saved?.ended === false ? [[id, spent]] : []))
    )
  };
  return expireTurn(scenario, { ...record, clocks }, now, entropy);
}

/** Did any human seat save orders, draft or mark a treaty, or end its turn itself this turn (a timeout is not acting)? */
function humanActed(record: GameRecord): boolean {
  const acts = record.diplomacyActs?.turn === record.state.turnNumber ? record.diplomacyActs.by : {};
  return Object.entries(record.seats).some(([id, seat]) => {
    const saved = (record.orders as Readonly<Record<string, GameRecord["orders"][keyof GameRecord["orders"]]>>)[id];
    return (
      (seat.kind === "human" && ((acts as Readonly<Record<string, number | undefined>>)[id] ?? 0) > 0) ||
      (seat.kind === "human" &&
        saved !== undefined &&
        (saved.revision > 0 || (saved.ended && saved.timedOut === undefined)))
    );
  });
}

/** The public ledger, wars and pacts as a spectator reads them (secret ones are not in it): did this turn change them? Only that fact leaves, and it goes to everyone. */
function publicStandingChanged(scenario: Scenario, before: GameRecord, after: GameRecord): boolean {
  const standing = (record: GameRecord): string => {
    const seen = diplomacyView(record.state.diplomacy, undefined);
    return JSON.stringify([seen?.trust, seen?.wars, seen?.pacts]);
  };
  return scenario.diplomacy !== undefined && standing(before) !== standing(after);
}

/**
 * What only an online game does to the turn that just opened: counts idle turns and stops a game
 * nobody has played for `limit` turns in a row, and starts every seat's clock with the turn so
 * that what a seat shows agrees with the server's deadline.
 */
function opened(before: GameRecord, next: GameRecord, now: number, limit: number): GameRecord {
  if (next.status === "ended" || playersOf(next.seats).length === 0) return next;
  const idleTurns = humanActed(before) ? 0 : (before.idleTurns ?? 0) + 1;
  if (idleTurns >= limit) return { ...next, clocks: {}, idleTurns, status: "stopped", stopReason: "idle" };
  return { ...next, clocks: runningClocks(next, now), idleTurns };
}

/**
 * Resolves a game's current turn, exactly once. "all-sent": every seat has ended its turn.
 * "deadline": the game's deadline for that turn has passed. Safe to call any number of times, from
 * any number of places at once: the save is conditional on the version read, so one wins. A loser
 * reloads and decides again (a save of orders may have raced it, and the turn may still be due);
 * it reports "already-resolved" only when the turn has really moved on. Players see nothing
 * before the commit; `afterCommit` runs after it. If the process dies between the save and
 * `afterCommit`, that one push is lost: nothing is repeated, and clients fetch the game again when
 * they reconnect or on the next change.
 */
export async function resolveTurn(
  deps: TurnDeps,
  gameId: GameId,
  reason: ResolveReason,
  options: ResolveOptions = {}
): Promise<ResolveResult> {
  const started = deps.now();
  const cap = deps.maxTurnsPerInvocation ?? 5;
  const retries = deps.contentionRetries ?? 3;
  const conflictLimit = deps.conflictRetries ?? 5;
  let resolved = 0;
  let outcome: ResolveOutcome = "not-ready";
  let entropy: ResolveEntropy | undefined;
  let busy = 0;
  let conflicts = 0;
  let lostAt: number | undefined;
  /** The game as this call just saved it: a game of computers goes on from it without reading every turn again. */
  let carried: StoredGame | undefined;

  const line = (stage: LogLine["outcome"], fields: Partial<LogLine> = {}): void => {
    deps.log({
      action: "ResolveTurn",
      durationMs: deps.now() - started,
      gameId,
      outcome: stage,
      reason,
      stage: deps.stage,
      time: new Date(deps.now()).toISOString(),
      ...fields
    });
  };
  /** A refused save: false when the call should give up (and has said why). */
  const retry = (saved: Exclude<SaveResult, { readonly ok: true }>, turn: number): boolean => {
    if (saved.reason === "unknown-game") {
      outcome = "unknown-game";
      line("unknown-game", { turn });
      return false;
    }
    if (saved.reason === "version-conflict") {
      conflicts += 1;
      lostAt = turn;
      if (conflicts <= conflictLimit) return true;
    } else {
      busy += 1;
      if (busy <= retries) return true;
    }
    outcome = resolved > 0 ? "resolved" : "contention";
    line("contention", { turn });
    return false;
  };

  while (resolved < cap) {
    const loading = deps.now();
    const stored = carried ?? (await deps.store.loadGame(gameId, { now: deps.now(), turns: "all" }));
    const loadMs = deps.now() - loading;
    carried = undefined;
    const step = await decide(deps, stored, reason, options, resolved === 0);
    if (step.kind === "park") {
      const { record } = step;
      const saved = await deps.store.saveGame(
        { ...record, status: "stopped", stopReason: "needs-version", version: record.version + 1 },
        record.version,
        deps.now(),
        { deadline: "clear" }
      );
      if (!saved.ok && retry(saved, record.state.turnNumber)) continue;
      if (saved.ok) {
        outcome = "refused";
        line("refused", { turn: record.state.turnNumber });
      }
      break;
    }
    if (step.kind === "stop") {
      // Our save lost, and the game is now on another turn: someone else resolved it.
      const moved =
        lostAt !== undefined && step.turn !== undefined && step.turn !== lostAt && step.outcome === "not-ready";
      outcome = resolved > 0 ? "resolved" : moved ? "already-resolved" : step.outcome;
      line(moved ? "already-resolved" : step.outcome, step.turn === undefined ? {} : { turn: step.turn });
      break;
    }
    const { game, scenario } = step;
    const { record } = game;
    const turn = record.state.turnNumber;
    entropy ??= await deps.entropy(gameId, turn);
    const resolving = deps.now();
    const result =
      reason === "deadline" && resolved === 0 && !everyoneEnded(record)
        ? atDeadline(scenario, record, deps.now(), entropy)
        : resolveReady(scenario, record, deps.now(), entropy);
    if (!result.ok || result.record.turns.length === record.turns.length) {
      outcome = "refused";
      line("refused", { turn });
      break;
    }
    const next = opened(record, result.record, deps.now(), deps.idleTurnLimit ?? 3);
    const newTurns = next.turns.slice(game.turnCount);
    const humans = playersOf(next.seats).length > 0;
    const storing = deps.now();
    const resolveMs = storing - resolving;
    let saved: SaveResult;
    try {
      saved = await deps.store.saveGame(next, record.version, deps.now(), {
        deadline: deadlineFor(next, humans, deps.now()),
        newTurns
      });
    } catch (error) {
      if (!(error instanceof StoreError) || error.code !== "too-large") throw error;
      // The turn cannot be kept, and trying again every minute never will: stop the game where it stands (what is stored fits), say why, and leave the sweep.
      const parked = await deps.store.saveGame(
        { ...record, status: "stopped", stopReason: "too-large", version: record.version + 1 },
        record.version,
        deps.now(),
        { deadline: "clear" }
      );
      // Someone saved first: decide again from what is stored now.
      if (!parked.ok) {
        if (retry(parked, turn)) continue;
        break;
      }
      outcome = "too-large";
      line("too-large", { error: `${error.name}: ${error.message}`, turn });
      break;
    }
    if (!saved.ok) {
      if (retry(saved, turn)) continue;
      break;
    }
    resolved += 1;
    outcome = "resolved";
    const finished = newTurns.at(-1);
    line("resolved", {
      battles: countOf(finished, ["battle"]),
      orders: Object.values(record.orders).reduce((sum, seat) => sum + (seat?.orders.length ?? 0), 0),
      refusals: countOf(finished, ["invalid-order", "rejected-order"]),
      steps: { load: loadMs, resolve: resolveMs, store: deps.now() - storing },
      turn
    });
    deps.debug?.({
      action: "ResolveTurn",
      gameId,
      planned: plannedCounts(next),
      stage: deps.stage,
      turn: next.state.turnNumber
    });
    entropy = undefined;
    busy = 0;
    conflicts = 0;
    lostAt = undefined;
    await announce(
      deps,
      {
        ended: next.status === "ended",
        gameId,
        ...(publicStandingChanged(scenario, record, next) ? { standing: true } : {}),
        nextTurn: next.state.turnNumber,
        reason,
        resolvedTurn: turn,
        version: next.version
      },
      line
    );
    // Only a game with nobody to wait for goes on by itself.
    if (humans || next.status !== "planning") break;
    carried = { meta: game.meta, record: next, turnCount: next.turns.length };
  }
  return { gameId, outcome, resolved };
}

/** What each computer seat planned for the turn now open, as counts by order kind: nothing of the orders themselves. */
export function plannedCounts(record: GameRecord): Readonly<Record<string, Readonly<Record<string, number>>>> {
  return Object.fromEntries(
    Object.entries(record.seats).flatMap(([id, seat]) => {
      if (seat.kind !== "computer") return [];
      const counts: Record<string, number> = {};
      for (const order of record.orders[id as keyof GameRecord["orders"]]?.orders ?? [])
        counts[order.kind] = (counts[order.kind] ?? 0) + 1;
      return [[id, counts]];
    })
  );
}

async function announce(
  deps: TurnDeps,
  turn: CommittedTurn,
  line: (outcome: LogLine["outcome"], fields?: Partial<LogLine>) => void
): Promise<void> {
  try {
    await deps.afterCommit?.(turn);
  } catch (error) {
    line("after-commit-failed", { error: describeError(error), turn: turn.resolvedTurn });
  }
}

/**
 * Every state in which a turn is ready has a deadline row for the sweep to find. A game of
 * computers is always ready, so every save of it says "now" (a crash in the middle of a run is
 * picked up); a game with people waits for its timer, or for nobody to be left planning.
 */
function deadlineFor(next: GameRecord, humans: boolean, now: number): DeadlineChange {
  if (next.status !== "planning") return "clear";
  if (!humans) return { at: now, turnNumber: next.state.turnNumber };
  const at = turnDeadline(next, next.state.turnNumber, now);
  return at === undefined ? "clear" : { at, turnNumber: next.state.turnNumber };
}

type Decision =
  | { readonly kind: "go"; readonly game: StoredGame; readonly scenario: Scenario }
  /** This code cannot play the game (other rules or scenario data, or none it knows): it is stopped for good and leaves the sweep. */
  | { readonly kind: "park"; readonly record: GameRecord }
  | { readonly kind: "stop"; readonly outcome: ResolveOutcome; readonly turn?: number };

async function decide(
  deps: TurnDeps,
  stored: StoredGame | undefined,
  reason: ResolveReason,
  options: ResolveOptions,
  first: boolean
): Promise<Decision> {
  if (stored === undefined) return { kind: "stop", outcome: "unknown-game" };
  const { record } = stored;
  const turn = record.state.turnNumber;
  // A game that is over or stopped is waited on by nobody: its deadline must not keep the sweep busy.
  if (record.status === "ended" || stopped(record)) {
    await deps.store.clearDeadline(record.gameId, turn);
    return { kind: "stop", outcome: record.status === "ended" ? "ended" : "stopped", turn };
  }
  if (first && options.turnNumber !== undefined && options.turnNumber !== turn)
    return { kind: "stop", outcome: "already-resolved", turn };
  const rules = deps.scenarios(record.scenarioId);
  if (rules === undefined || recordProblem(record, rules.version) !== undefined) return { kind: "park", record };
  const computersOnly = playersOf(record.seats).length === 0;
  if (computersOnly && turn > (deps.turnLimit ?? 300)) {
    await deps.store.clearDeadline(record.gameId, turn);
    return { kind: "stop", outcome: "turn-limit", turn };
  }
  let ready = everyoneEnded(record);
  if (!ready && reason === "deadline" && first) {
    const due = await deps.store.getDeadline(record.gameId);
    ready = due !== undefined && due.turnNumber === turn && due.at <= deps.now();
  }
  return ready ? { game: stored, kind: "go", scenario: rules.scenario } : { kind: "stop", outcome: "not-ready", turn };
}
