import type { CommittedTurn } from "./resolve";

type AfterCommit = (turn: CommittedTurn) => Promise<void> | void;

/**
 * One `afterCommit` out of several (the socket's push, the notifications): every one runs, and one
 * failing never stops another. If any failed, the combined call fails too, so the turn service
 * still logs `after-commit-failed`. With nothing to run there is nothing to call.
 */
export function composeAfterCommit(parts: readonly (AfterCommit | undefined)[]): AfterCommit | undefined {
  const list = parts.filter((part): part is AfterCommit => part !== undefined);
  if (list.length === 0) return undefined;
  return async (turn) => {
    const results = await Promise.allSettled(
      list.map(async (part) => {
        await part(turn);
      })
    );
    const failed = results.filter((result) => result.status === "rejected").length;
    if (failed > 0) throw new Error(`${String(failed)} of ${String(list.length)} after-commit steps failed.`);
  };
}
