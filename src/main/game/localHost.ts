import { entropyBytes } from "../engine/rolls";
import type { DraftBody, FactionId, Scenario, ScenarioId } from "../engine/types";
import { adviseOnDraft, type Advice } from "./advice";
import type { ChatCommand, ClientCommand, CreateGame, GameClient, GameEvent, GameTalk, HostAnswer } from "./client";
import { parseCommand } from "./commandSchema";
import { playerView } from "./projection";
import { expiryGraceMs } from "./clock";
import { planInProcess, type Planner, runPlanned, runSync, type Steps } from "./planning";
import { applyCommandSteps, createGameSteps, drawEntropy, expireTurnSteps, recordProblem } from "./service";
import type {
  CommandResult,
  EntropyPort,
  GameCommand,
  GameId,
  GameRecord,
  HostCommand,
  PlayerCommand,
  PlayerId,
  Seat
} from "./types";

/**
 * Runs the game service in this process behind the same `GameClient` a remote one will have:
 * what the cloud's functions do with a record, this does with a variable. Every command crosses
 * as plain JSON and is parsed, so nothing works here that would not work over a network.
 */

export interface LocalHostOptions {
  readonly now?: () => number;
  /**
   * Overrides the entropy port outright (tests and tools that fix the dice). Absent, each draw
   * is 32 bytes from `random`.
   */
  readonly entropy?: EntropyPort;
  /** The secure source the draws come from; `crypto` by default. Fake it to count the draws. */
  readonly random?: Pick<Crypto, "getRandomValues">;
  readonly scenario: (id: ScenarioId) => { readonly scenario: Scenario; readonly version: string };
  /**
   * Where the computer players plan when a turn opens (a browser's workers: `planPool.ts`). Absent,
   * they plan here, in turn, and every command is done before `send` returns. Present, a command
   * that opens a turn finishes when the last of them is done, and the commands sent meanwhile wait
   * for it. A planning that fails is done here instead: the orders are the same.
   */
  readonly planner?: Planner;
}

export interface LocalHost extends GameClient {
  /** Takes over a record made elsewhere, and says who sees it. */
  readonly adopt: (record: GameRecord, opened?: FactionId) => void;
  /** Looks at its own clock and ends the turns whose time is up. Call it on a timer: no screen need ask. */
  readonly expireDue: () => void;
  readonly record: () => GameRecord | undefined;
}

const device = "this-device" as PlayerId;

/** Whether the asker is the one person in this game. */
function soleHuman(record: GameRecord, asker: FactionId): boolean {
  const humans = Object.entries(record.seats).filter(([, seat]) => seat.kind === "human");
  return humans.length === 1 && humans[0]?.[0] === asker;
}

export function createLocalHost({
  entropy,
  now = Date.now,
  planner,
  random = globalThis.crypto,
  scenario
}: LocalHostOptions): LocalHost {
  // The browser tests' seeded dice are keyed by the turn a command is for and the draw's place in it, not by how many
  // commands came before (saves, opens and the clock's looks each draw too): the same turn rolls the same dice.
  let turnKey = "create";
  let drawn = 0;
  const port: EntropyPort = entropy ?? (() => e2eEntropy(`${turnKey}|${String(drawn++)}`) ?? secureEntropy(random));
  const aim = (key: string): void => {
    turnKey = key;
    drawn = 0;
  };
  const listeners = new Set<(event: GameEvent) => void>();
  let record: GameRecord | undefined;
  let opened: FactionId | undefined;
  let made = 0;
  // Counts the games this host has held: a planning that ends after its game was left is dropped.
  let generation = 0;
  // The command waiting on its computer players, if any: the others queue behind it.
  let inFlight: Promise<void> | undefined;

  const track = (work: Promise<void>): Promise<void> => {
    const tracked: Promise<void> = work
      .catch((error: unknown) => {
        // A command that failed is answered all the same, so the screen that sent it is not left waiting.
        console.error(error);
        emit({ kind: "refused", refusal: { code: "internal" } });
      })
      .finally(() => {
        if (inFlight === tracked) inFlight = undefined;
      });
    inFlight = tracked;
    return tracked;
  };
  /** Does the task now, unless a command is waiting on its planning: then after it, in the order sent. */
  const enqueue = (task: () => Promise<void> | undefined): Promise<void> => {
    if (inFlight !== undefined) return track(inFlight.then(task));
    const started = task();
    return started === undefined ? Promise.resolve() : track(started);
  };
  /** Runs the steps: here, or with the computer players' planning handed to `planner` (falling back to here). */
  const drive = <Result>(
    rules: Scenario,
    steps: Steps<Result>,
    then: (result: Result) => void
  ): Promise<void> | undefined => {
    if (planner === undefined) {
      then(runSync(rules, steps));
      return undefined;
    }
    const held = generation;
    const outcome = runPlanned(steps, (request) =>
      planner(request).catch((error: unknown) => {
        console.error(error);
        return planInProcess(rules, request);
      })
    );
    if (!(outcome instanceof Promise)) {
      then(outcome);
      return undefined;
    }
    return outcome.then((result) => {
      if (generation === held) then(result);
    });
  };

  const emit = (event: GameEvent): void => {
    const sent = JSON.parse(JSON.stringify(event)) as GameEvent;
    for (const listener of [...listeners]) listener(sent);
  };
  const push = (): void => {
    if (record !== undefined)
      emit({ kind: "view", view: playerView(scenario(record.scenarioId).scenario, record, device, opened) });
  };

  const create = (command: CreateGame): Promise<void> | undefined => {
    const { scenario: rules, version } = scenario(command.scenarioId);
    const seats = Object.fromEntries(
      rules.factions.map((faction): [FactionId, Seat] => [
        faction.id,
        command.assignments[faction.id] === "computer" ? { kind: "computer" } : { kind: "human", playerId: device }
      ])
    );
    made += 1;
    aim(`create${String(made)}`);
    generation += 1;
    opened = undefined;
    record = undefined;
    const game = {
      gameId: `local-${String(made)}` as GameId,
      scenarioVersion: version,
      seats,
      timerMinutes: command.timerMinutes
    };
    return drive(rules, createGameSteps(rules, game, now(), port()), (opening) => {
      record = opening;
      push();
    });
  };

  /** Runs a command on the held game and tells whoever listens. `quiet`: the host acted on its own and says nothing if nothing came of it. */
  const run = (current: GameRecord, command: GameCommand, graceMs = 0, quiet = false): Promise<void> | undefined => {
    const rules = scenario(current.scenarioId);
    const problem = recordProblem(current, rules.version);
    if (problem !== undefined) {
      if (!quiet) emit({ kind: "refused", refusal: problem, turnNumber: command.turnNumber });
      return undefined;
    }
    aim(`${current.gameId}|${String(current.state.turnNumber)}`);
    const entropy = drawEntropy(port);
    // Time is up by this host's clock alone; the screen only asks it to look.
    const steps =
      command.kind === "expire"
        ? expireTurnSteps(rules.scenario, current, now(), entropy, graceMs)
        : applyCommandSteps(rules.scenario, current, device, command, now(), entropy);
    return drive(rules.scenario, steps, (result) => {
      settle(current, command, result, quiet);
    });
  };

  /** What came of a command: the refusal said, or the record kept and shown. */
  const settle = (current: GameRecord, command: GameCommand, result: CommandResult, quiet: boolean): void => {
    if (!result.ok) {
      const { code } = result.refusal;
      // The player is behind the game, so they are sent where it is now, and first, so that what the
      // refusal says is read against it: a refused save sends the saved orders back.
      if (code !== "bad-orders") push();
      emit({ kind: "refused", refusal: result.refusal, turnNumber: command.turnNumber });
      return;
    }
    const moved =
      result.record.state.turnNumber !== current.state.turnNumber || result.record.status !== current.status;
    if (command.kind === "open") opened = command.factionId;
    // Between people on one device, the last player's view closes with their turn.
    else if (command.kind === "end-turn" || moved || result.record.orders[opened ?? ("" as FactionId)]?.ended === true)
      opened = undefined;
    // Asked for the time, the host always answers: a client whose clock ran ahead learns by how much.
    if (result.record === current && (quiet || (command.kind !== "open" && command.kind !== "expire"))) return;
    record = result.record;
    // A save changes nothing anyone can see; it is not pushed back over the player's own edits.
    if (command.kind !== "save-orders") push();
  };

  const play = (gameId: GameId, input: PlayerCommand): Promise<void> | undefined => {
    if (record?.gameId !== gameId) {
      emit({ kind: "refused", refusal: { code: "unknown-game" } });
      return undefined;
    }
    const parsed = parseCommand(JSON.parse(JSON.stringify(input)));
    if (!parsed.ok) {
      emit({ kind: "refused", refusal: parsed.refusal });
      return undefined;
    }
    return run(record, parsed.command);
  };

  /** Host-internal: only for the game this host holds, and for the turn the asker names. */
  const hostCommand = (gameId: GameId, command: HostCommand, graceMs: number): Promise<void> | undefined => {
    if (record?.gameId !== gameId) {
      emit({ kind: "refused", refusal: { code: "unknown-game" } });
      return undefined;
    }
    if (command.turnNumber !== record.state.turnNumber) {
      push();
      emit({ kind: "refused", refusal: { code: "wrong-turn" }, turnNumber: command.turnNumber });
      return undefined;
    }
    return run(record, command, graceMs);
  };

  /** Only the seat whose turn screen is open may ask (`advise`). */
  const adviceFor = (asker: FactionId, body: DraftBody): Advice =>
    // A game with one person at the device has that seat open from the start of planning (no hand-off, no timer to say so); with two or more, a seat stays closed until its hand-off, so no one asks on another's draft.
    record === undefined || (opened !== asker && !soleHuman(record, asker))
      ? { ok: false, refusal: { code: "not-your-seat" } }
      : adviseOnDraft(scenario(record.scenarioId).scenario, record, asker, body);

  /** Plays a talk command and says what came of it: the refusal it was answered with, if any (the view went out as an event). */
  const talk = async (command: ChatCommand): Promise<HostAnswer<undefined>> => {
    let answer: HostAnswer<undefined> = { ok: true, value: undefined };
    const listener = (event: GameEvent): void => {
      if (event.kind === "refused") answer = { ok: false, refusal: event.refusal };
    };
    // Heard only while its own command runs, after whatever was sent before it.
    await enqueue(() => {
      if (record === undefined) {
        answer = { ok: false, refusal: { code: "unknown-game" } };
        return undefined;
      }
      listeners.add(listener);
      const work = play(record.gameId, command);
      if (work === undefined) {
        listeners.delete(listener);
        return undefined;
      }
      return work.finally(() => listeners.delete(listener));
    });
    return answer;
  };

  // Reported messages are an online host's to read: a game on one device has nobody to report.
  const chat: GameTalk = {
    clearReport: () => Promise.resolve({ ok: false, refusal: { code: "not-host" } }),
    reports: () => Promise.resolve({ ok: false, refusal: { code: "not-host" } }),
    send: talk
  };

  const expireDue = (): void => {
    // While the computer players plan, the turn is not open yet: there is no time to run out.
    if (inFlight !== undefined || record === undefined || record.status === "ended") return;
    const held = record;
    // Nobody asked, so nobody is answered when nothing was due.
    void enqueue(() => run(held, { kind: "expire", turnNumber: held.state.turnNumber }, 0, true));
  };

  return {
    advise: (asker, body) => Promise.resolve(adviceFor(asker, body)),
    adopt: (taken, seat) => {
      generation += 1;
      record = taken;
      opened = seat;
    },
    chat,
    expireDue,
    record: () => record,
    send: (command: ClientCommand) => {
      switch (command.kind) {
        case "create":
          void enqueue(() => create(command));
          return;
        case "game":
          void enqueue(() => play(command.gameId, command.command));
          return;
        case "advance":
          void enqueue(() => hostCommand(command.gameId, { kind: "advance", turnNumber: command.turnNumber }, 0));
          return;
        case "expire":
          void enqueue(() =>
            hostCommand(command.gameId, { kind: "expire", turnNumber: command.turnNumber }, expiryGraceMs)
          );
          return;
        case "leave":
          void enqueue(() => {
            if (record?.gameId === command.gameId) record = undefined;
            return undefined;
          });
      }
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }
  };
}

/**
 * The browser tests' dice (never in a real build: `MODE` is a compile-time constant). A test that sets
 * `window.__e2eSeed` to a short word before the page starts gets the same bytes for the same key (a turn and the draw's place in it), so its game plays out the same way every run. Without a seed, the real source is used.
 */
export function e2eEntropy(key: string, given?: unknown): Uint8Array | undefined {
  // The check comes first, so a production build drops everything below, the name `__e2eSeed` too.
  if (import.meta.env.MODE !== "e2e") return undefined;
  const seed = given ?? (globalThis as { __e2eSeed?: unknown }).__e2eSeed;
  if (typeof seed !== "string") return undefined;
  // xmur3 hashes the seed and the key, then mulberry32 spreads it over the bytes.
  let h = 1779033703 ^ seed.length;
  for (const char of `${seed}|${key}`) {
    h = Math.imul(h ^ char.charCodeAt(0), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let state = Math.imul(h ^ (h >>> 16), 2246822507) >>> 0;
  return Uint8Array.from({ length: entropyBytes }, () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let z = Math.imul(state ^ (state >>> 15), state | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) & 255;
  });
}

/** One turn's entropy: 32 fresh bytes from the platform's secure source. */
export function secureEntropy(random: Pick<Crypto, "getRandomValues">): Uint8Array {
  return random.getRandomValues(new Uint8Array(entropyBytes));
}

/**
 * The host's own timer: every `everyMs` it looks at its own clock and ends the turns whose time
 * is up. Screens only display their countdowns; a closed or stalled screen changes nothing here.
 * Returns the function that stops it.
 */
export function runHostClock(host: Pick<LocalHost, "expireDue">, everyMs = 1000): () => void {
  const timer = setInterval(() => {
    host.expireDue();
  }, everyMs);
  return () => {
    clearInterval(timer);
  };
}
