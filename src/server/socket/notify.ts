import { describeError } from "../http/error";
import type { GameChangedMessage, GameChange, SocketDeps } from "./types";

export interface NotifyResult {
  readonly failed: number;
  readonly gone: number;
  readonly sent: number;
}

/** The whole fan-out may take this long: a slow gateway must never hold the action or the sweep that caused it. */
export const pushDeadlineMs = 1000;
/** At most this many connections are posted to per change (about 20 players watch a game), this many at once. */
export const maxPostsPerChange = 50;
export const postConcurrency = 10;

/**
 * Tells everyone watching a game that it changed. The frame holds the four fields below and
 * nothing else (no state, no orders, no entropy): it is built field by field, so a caller passing
 * more cannot leak it. A connection the gateway reports gone is forgotten. This never throws, and
 * it returns within `deadlineMs` (one second) however the store or the gateway behave: what has
 * not finished by then is abandoned, and clients fetch again on reconnect.
 */
export async function notifyGameChanged(
  deps: SocketDeps,
  change: GameChange,
  deadlineMs = pushDeadlineMs
): Promise<NotifyResult> {
  const started = deps.now();
  const message: GameChangedMessage = {
    gameId: change.gameId,
    kind: change.kind,
    turnNumber: change.turnNumber,
    type: "game-changed",
    version: change.version
  };
  const frame = JSON.stringify(message);
  const tally = { failed: 0, gone: 0, sent: 0 };
  let outcome = "ok";
  /** The first failure's description (`describeError`): the line says what went wrong, not only how often. */
  let error: string | undefined;
  let late = false;
  const work = async (): Promise<void> => {
    const told = change.to === undefined ? undefined : new Set<string>(change.to);
    const watchers = (await deps.store.listConnections(change.gameId))
      .filter((watcher) => told === undefined || told.has(watcher.playerId))
      .slice(0, maxPostsPerChange);
    let next = 0;
    const worker = async (): Promise<void> => {
      for (let watcher = watchers[next++]; watcher !== undefined && !late; watcher = watchers[next++]) {
        const { connectionId } = watcher;
        try {
          if ((await deps.post(connectionId, frame)) === "gone") {
            tally.gone += 1;
            await deps.store.removeConnection(connectionId);
          } else tally.sent += 1;
        } catch (thrown) {
          tally.failed += 1;
          error ??= describeError(thrown);
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(postConcurrency, watchers.length) }, worker));
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => {
      resolve("timeout");
    }, deadlineMs);
  });
  try {
    if ((await Promise.race([work().then(() => "done" as const), timeout])) === "timeout") {
      late = true;
      outcome = "timeout";
    }
  } catch (thrown) {
    outcome = "error";
    error = describeError(thrown);
  } finally {
    clearTimeout(timer);
  }
  deps.log({
    action: "Notify",
    durationMs: Math.max(0, deps.now() - started),
    ...(error === undefined ? {} : { error }),
    failed: tally.failed,
    gameId: change.gameId,
    gone: tally.gone,
    outcome,
    sent: tally.sent,
    stage: deps.stage,
    time: new Date(started).toISOString()
  });
  return { ...tally };
}
