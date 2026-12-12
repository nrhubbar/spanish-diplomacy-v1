import { finishSetup, startLobby } from "../../main/game/online";
import { deadlineChange } from "../http/view";
import type { GameId } from "../../main/game/types";
import { plannedCounts } from "../turn";
import { tell } from "./notify";
import { WorkerBusy, type WorkerDeps, type WorkerResult } from "./types";

const attempts = 3;

/**
 * The work CreateGame and StartGame only ask for. A pending lobby (CreateGame) has its first turn
 * opened (every computer seat plans) and is saved as a lobby; a lobby being started (StartGame,
 * `pendingStart`) is started on fresh plans, with its deadline. Either is one version on. Idempotent: a game that is no longer
 * being set up (done already, deleted, given up on) is left alone. Ends by deleting `JOB#setup` and
 * pushing `game-ready`. A scenario this server does not ship throws: no retry can cure it, and the
 * state machine's Catch marks the game stuck.
 */
export async function setupGame(deps: WorkerDeps, gameId: GameId): Promise<WorkerResult> {
  const { turn } = deps;
  const started = turn.now();
  const steps = { planning: 0, scenario: 0, store: 0 };
  let outcome: string | undefined;
  let retries = 0;
  for (let tries = 0; tries < attempts && outcome === undefined; tries += 1) {
    retries = tries;
    const stored = await turn.store.loadGame(gameId, { now: turn.now(), turns: "none" });
    if (stored === undefined) {
      outcome = "unknown-game";
      break;
    }
    const pending = stored.record;
    if (pending.status !== "setting-up") {
      outcome = "already-done";
      break;
    }
    const loading = turn.now();
    const rules = turn.scenarios(pending.scenarioId);
    steps.scenario = turn.now() - loading;
    if (rules === undefined) throw new Error(`The scenario ${pending.scenarioId} is not on this server.`);
    const { nextPlanning } = await turn.entropy(gameId, 0);
    const planning = turn.now();
    const starting = pending.phase === undefined;
    const lobby = starting
      ? startLobby(rules.scenario, pending, { now: turn.now(), planning: nextPlanning, scenarioVersion: rules.version })
      : finishSetup(rules.scenario, pending, turn.now(), nextPlanning);
    steps.planning = turn.now() - planning;
    const storing = turn.now();
    const change = starting ? { deadline: deadlineChange(lobby, turn.now()) } : {};
    const saved = await turn.store.saveGame(lobby, pending.version, turn.now(), change);
    steps.store = turn.now() - storing;
    if (saved.ok) {
      outcome = starting ? "started" : "ready";
      deps.log({ action: "SetupGame", gameId, planned: plannedCounts(lobby), stage: turn.stage }, "debug");
      await tell(deps, lobby, "game-ready");
    } else if (saved.reason === "unknown-game") outcome = "unknown-game";
  }
  if (outcome === undefined) throw new WorkerBusy(gameId, "setting up the game");
  await turn.store.deleteJob({ gameId, kind: "setup" });
  deps.log({
    action: "SetupGame",
    durationMs: turn.now() - started,
    gameId,
    outcome,
    ...(retries > 0 ? { retries } : {}),
    stage: turn.stage,
    ...(outcome === "ready" ? { steps } : {}),
    time: new Date(started).toISOString()
  });
  return { gameId, kind: "setup", outcome };
}
