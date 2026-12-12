import type { GameRecord } from "../../main/game/types";
import { describeError } from "../http/error";
import type { ChangeKind } from "../socket/types";
import type { WorkerDeps } from "./types";

/** Tells the game's watchers what the worker did. A push that fails is logged: clients poll GetGame meanwhile. */
export async function tell(deps: WorkerDeps, record: GameRecord, kind: ChangeKind): Promise<void> {
  try {
    await deps.changed?.({ gameId: record.gameId, kind, turnNumber: record.state.turnNumber, version: record.version });
  } catch (error) {
    deps.log({ action: "Worker", error: describeError(error), gameId: record.gameId, outcome: "push-failed" }, "error");
  }
}
