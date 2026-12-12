import type { FactionId, Scenario } from "../../../main/engine/types";
import type { PlayerId } from "../../../main/game/types";
import { handle } from "../../../server/http/handlers";
import type { TurnDeps } from "../../../server/turn";
import { runJob } from "../../../server/worker";
import type { ActionLog, Deps, Reply } from "../../../server/http/types";
import { createMemoryStore } from "../../../server/store/memory";
import type { GameStore } from "../../../server/store/port";
import { scenario as shipped, scenarioVersion } from "../fixtures";

export const people = {
  ana: "sub-ana" as PlayerId,
  bea: "sub-bea" as PlayerId,
  cara: "sub-cara" as PlayerId,
  stranger: "sub-stranger" as PlayerId
};
export type Person = keyof typeof people;
export const [republic, north, south] = ["republic", "north", "south"] as FactionId[] as [
  FactionId,
  FactionId,
  FactionId
];

export interface Harness {
  /** Every byte the entropy source ever handed out. */
  readonly bytes: Uint8Array[];
  readonly call: (person: Person, action: string, body?: unknown) => Promise<Reply>;
  readonly clock: { now: number };
  readonly deps: Deps;
  readonly logs: ActionLog[];
  readonly store: GameStore;
  /** The turn service's deps the harness's jobs run with. */
  readonly turn: TurnDeps;
}

/** The handlers on an in-memory store, a clock that moves only when told, and entropy that is different every call. */
export function harness(options: { scenario?: Scenario; store?: GameStore } = {}): Harness {
  const scenario = options.scenario ?? shipped;
  const clock = { now: 1_800_000_000_000 };
  const logs: ActionLog[] = [];
  const bytes: Uint8Array[] = [];
  let state = 0x9e3779b9;
  const next = (): number => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state;
  };
  const store = options.store ?? createMemoryStore();
  const entropy = (): Promise<Uint8Array> => {
    const fresh = Uint8Array.from({ length: 64 }, () => next() & 255);
    bytes.push(fresh);
    return Promise.resolve(fresh);
  };
  // The turn service, on the same store, clock and entropy source: the only thing that resolves a turn. The worker runs
  // each job an action asks for at once, before the action answers, so a test reads the game as the job left it.
  const turn: TurnDeps = {
    entropy: async () => {
      const fresh = await entropy();
      return { nextPlanning: fresh.slice(32), resolution: fresh.slice(0, 32) };
    },
    log: () => undefined,
    now: () => clock.now,
    scenarios: () => ({ scenario, version: scenarioVersion }),
    stage: "test",
    store
  };
  const deps: Deps = {
    entropy,
    log: (line) => {
      logs.push(line);
    },
    now: () => clock.now,
    scenarios: (id) => (id === scenario.id ? { scenario, version: scenarioVersion } : undefined),
    stage: "test",
    startJob: async (job) => {
      await runJob({ log: () => undefined, turn }, job);
    },
    store
  };
  return {
    bytes,
    call: (person, action, body = {}) => handle(action, deps, { playerId: people[person] }, body),
    clock,
    deps,
    logs,
    store,
    turn
  };
}

/** The body of a reply as a plain object. */
export const bodyOf = (reply: Reply): Record<string, any> => reply.body as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** A lobby made by ana (the republic) with bea and cara free to join. */
export async function lobby(h: Harness, timerMinutes = 0): Promise<{ gameId: string; inviteCode: string }> {
  const made = await h.call("ana", "CreateGame", { scenarioId: shipped.id, timerMinutes });
  const game = bodyOf(made)["game"];
  return { gameId: game.gameId, inviteCode: game.inviteCode };
}

/** Each guest of a lobby presses Ready, so the host may start it. */
export async function readyGuests(h: Harness, gameId: string, guests: readonly Person[]): Promise<void> {
  for (const guest of guests) await h.call(guest, "ReadySeat", { gameId, ready: true });
}

/** A game in play: ana holds the republic, bea the north, the south is the computer's. */
export async function started(h: Harness, timerMinutes = 0): Promise<{ gameId: string; inviteCode: string }> {
  const made = await lobby(h, timerMinutes);
  await h.call("bea", "AssociateSeat", { factionId: north, gameId: made.gameId, inviteCode: made.inviteCode });
  await readyGuests(h, made.gameId, ["bea"]);
  const go = await h.call("ana", "StartGame", { gameId: made.gameId });
  if (go.status !== 200) throw new Error(JSON.stringify(go.body));
  return made;
}
