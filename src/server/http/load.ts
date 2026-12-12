import type { FactionId, Scenario } from "../../main/engine/types";
import type { Actor, Due } from "../../main/game/online";
import { notReady, pastDeadline } from "../../main/game/online";
import { seatsOf } from "../../main/game/projection";
import { recordProblem } from "../../main/game/service";
import type { GameId, GameRecord, PlayerId, ResolveEntropy } from "../../main/game/types";
import type { ChangeKind } from "../socket/types";
import type { SaveChange, StoredGame } from "../store/port";
import { describeError } from "./error";
import { normalizeInvite } from "./invite";
import { isReply, ok, refuse } from "./reply";
import type { Caller, Deps, Reply } from "./types";
import { gameShape } from "./view";

/**
 * Loading a game for a caller and saving what an action decided. Identity is only ever the
 * caller's verified id; a stranger with no seat and no invite code cannot tell a game that exists
 * from one that does not.
 */

/** The caller's game, as an action finds it. */
export interface Found {
  /** The caller, and whether they host the game: who the game service judges. */
  readonly actor: Actor;
  readonly meta: StoredGame["meta"];
  readonly record: GameRecord;
  readonly scenario: Scenario;
  /** Factions the caller holds. */
  readonly seats: readonly FactionId[];
  readonly stored: StoredGame;
  /** The scenario data version this server holds for the game. */
  readonly version: string;
}

/** A game named by its id, or by its invite code. */
export interface GameRef {
  readonly gameId?: GameId | undefined;
  readonly inviteCode?: string | undefined;
}

/** Whether a game this code cannot run is refused (`version-mismatch`), or only shown. */
type Use = "play" | "show";

export async function findGame(deps: Deps, caller: Caller, ref: GameRef, use: Use): Promise<Found | Reply> {
  // No code never matches: a stored one is eight symbols.
  const code = normalizeInvite(ref.inviteCode ?? "");
  const options = { now: deps.now(), turns: "none" } as const;
  const stored =
    ref.gameId === undefined
      ? await deps.store.loadByInviteCode(code, options)
      : await deps.store.loadGame(ref.gameId, options);
  if (stored === undefined) return refuse("unknown-game");
  // Who the caller is comes first: a stranger learns nothing, not even that this server cannot play the game.
  const host = stored.meta.hostId === caller.playerId;
  const holds = Object.values(stored.record.seats).some(
    (seat) => seat.kind === "human" && seat.playerId === caller.playerId
  );
  if (!host && !holds && code !== stored.meta.inviteCode) return refuse("unknown-game");
  const rules = deps.scenarios(stored.record.scenarioId);
  if (rules === undefined) return refuse("version-mismatch");
  // A game still being set up, or one the worker gave up on, takes no action: it may only be read or deleted.
  const problem = use === "play" ? (notReady(stored.record) ?? recordProblem(stored.record, rules.version)) : undefined;
  if (problem !== undefined) return refuse(problem.code);
  return {
    actor: { host, playerId: caller.playerId },
    meta: stored.meta,
    record: stored.record,
    scenario: rules.scenario,
    seats: seatsOf(rules.scenario, stored.record, caller.playerId),
    stored,
    version: rules.version
  };
}

/** Who a save's change is told to: everyone watching, or only these players. */
export interface Push {
  readonly kind: ChangeKind;
  readonly to?: readonly PlayerId[];
}

/** What an action decides: a reply with no change, or a record to save and the reply that follows it. */
export type Decision =
  | Reply
  | {
      readonly change?: SaveChange;
      /** Overrides the action's change kind and who it is pushed to (default: everyone watching). */
      readonly push?: Push;
      readonly record: GameRecord;
      readonly reply: (saved: GameRecord) => Promise<Reply> | Reply;
    };

const attempts = 3;

/**
 * Loads the game, lets `decide` judge it, and saves with the version it loaded. On `contention` or
 * `version-conflict` the whole action is redone from a fresh load, up to three saves, then `busy`
 * (a retryable code). No history is loaded: no action here resolves a turn.
 */
export async function mutate(
  deps: Deps,
  caller: Caller,
  ref: GameRef,
  decide: (found: Found) => Promise<Decision> | Decision,
  kind?: ChangeKind
): Promise<Reply> {
  for (let tries = 0; tries < attempts; tries += 1) {
    const found = await findGame(deps, caller, ref, "play");
    if (isReply(found)) return found;
    const decision = await decide(found);
    if (isReply(decision)) return decision;
    const saved = await deps.store.saveGame(decision.record, found.record.version, deps.now(), decision.change);
    if (saved.ok) {
      const push = decision.push ?? (kind === undefined ? undefined : { kind });
      const failed = push === undefined ? undefined : await announce(deps, decision.record, push);
      const reply = await decision.reply(decision.record);
      return failed === undefined || reply.error !== undefined ? reply : { ...reply, error: failed };
    }
    if (saved.reason === "unknown-game") return refuse("unknown-game");
  }
  return refuse("busy");
}

/**
 * Tells watchers a save landed. A failed push never fails the action that was saved (clients look
 * again on reconnect and at the next change): its error goes to the action's log line.
 */
async function announce(deps: Deps, record: GameRecord, push: Push): Promise<string | undefined> {
  try {
    await deps.changed?.({
      gameId: record.gameId,
      kind: push.kind,
      ...(push.to === undefined ? {} : { to: push.to }),
      turnNumber: record.state.turnNumber,
      version: record.version
    });
    return undefined;
  } catch (error) {
    return `push failed: ${describeError(error)}`;
  }
}

/** The stored deadline of a timed game, or nothing (an untimed game only ever holds the due-now row its last End Turn writes). */
export async function dueOf(deps: Deps, record: GameRecord): Promise<Due | undefined> {
  return record.timerMinutes > 0 ? await deps.store.getDeadline(record.gameId) : undefined;
}

/** `deadline-passed` once the turn's stored deadline has passed, else nothing. */
export async function lateFor(deps: Deps, record: GameRecord): Promise<Reply | undefined> {
  return pastDeadline(record, await dueOf(deps, record), deps.now()) ? refuse("deadline-passed") : undefined;
}

/** The people whose names a view of this game shows: the host and whoever holds a seat, each once. */
export const namedIn = (found: Found): readonly PlayerId[] => [
  ...new Set([
    found.meta.hostId,
    ...Object.values(found.record.seats).flatMap((seat) => (seat.kind === "human" ? [seat.playerId] : []))
  ])
];

/** The game as the caller sees it, with its deadline as the store holds it. */
export async function shapeFor(
  deps: Deps,
  found: Found,
  record: GameRecord,
  known?: Readonly<Record<string, string>>
): Promise<ReturnType<typeof gameShape>> {
  const due =
    record.status === "planning" && record.phase === undefined && record.timerMinutes > 0
      ? await deps.store.getDeadline(record.gameId)
      : undefined;
  const at = due?.turnNumber === record.state.turnNumber ? due.at : undefined;
  // Names are read for the host and the people seated: nobody else's.
  const names = known ?? (await deps.store.getNames(namedIn(found)));
  return gameShape(found.scenario, record, found.meta, found.actor.playerId, at, names);
}

/** The reply most actions give: the game as the caller now sees it. */
export const gameReply =
  (deps: Deps, found: Found) =>
  async (saved: GameRecord): Promise<Reply> =>
    ok({ game: await shapeFor(deps, found, saved) });

/** 32 fresh bytes for a turn that opens: the first of a new or started game. */
export async function planningBytes(deps: Deps): Promise<Uint8Array> {
  const bytes = await deps.entropy();
  if (bytes.length < 64) throw new Error("The entropy source returned fewer than 64 bytes.");
  return bytes.slice(0, 32);
}

/** For a command that cannot resolve a turn (a save, opening a seat): nothing here resolves, so the service draws none. */
export const unusedEntropy: ResolveEntropy = { nextPlanning: new Uint8Array(32), resolution: new Uint8Array(32) };
