import type { ReasonRecord, ReportReason } from "../engine/types";
import type { Brand } from "../engine/ids";
import type {
  ActorKind,
  ChatIntent,
  ChatRefusal,
  DiplomacyRefusal,
  DraftBody,
  FactionId,
  GameState,
  Mark,
  Order,
  Refusal,
  ScenarioId,
  TurnOutcome,
  TurnResolutionResult
} from "../engine/types";

/** A computer seat's order the rules refused when its turn opened, left out with the refusal: the host's own record, in no view. */
export interface DroppedOrder {
  readonly order: Order;
  readonly refusal: Refusal;
}

/**
 * The game service's data: plain JSON, with no browser, store or screen in it, so a server and
 * this device hold the same record. `GameRecord` is private to whoever runs the game. Players
 * only ever get a `PlayerView`.
 */

export type GameId = Brand<string, "GameId">;
/** Who is playing, as the host knows them: an account online, this device locally. */
export type PlayerId = Brand<string, "PlayerId">;

/** Who decides for a faction. One player may hold several seats (several people on one device). */
export type Seat = { readonly kind: "computer" } | { readonly kind: "human"; readonly playerId: PlayerId };

/**
 * A host's source of entropy: each call returns 32 fresh bytes. The local host reads
 * `crypto.getRandomValues`; a server reads KMS `GenerateRandom`, which is asynchronous, so it
 * fetches its bytes first and hands them to the (synchronous) service as data, see `ResolveEntropy`.
 */
export type EntropyPort = () => Uint8Array;

/**
 * The entropy one command may need, as data. The service never fetches any: the caller always
 * supplies both, 2 x 32 bytes per call, and whatever the command does not use is dropped. Two
 * draws exist so that no turn's dice are decided before its resolution:
 * - `nextPlanning` opens the turn that follows (or, for `createGame`, the first turn). It decides
 *   only the weather, which is public, and the computer players' orders, which are fixed at that
 *   moment. It is stored as `GameRecord.planningEntropy`, then in the resolved turn's record.
 * - `resolution` is for the turn being resolved: every battle, raid and other roll. It is not
 *   stored anywhere before the turn resolves; the resolved turn's record keeps it for replay.
 * Streams are named by kind, turn number and index, so even equal bytes never repeat a stream
 * across turns. Neither value may reach a player.
 */
export interface ResolveEntropy {
  readonly nextPlanning: Uint8Array;
  readonly resolution: Uint8Array;
}

/** A faction's orders for the turn being planned: replaced whole each time the player saves. */
export interface FactionOrders {
  /** The player ended the turn (or their time did): no more saves. */
  readonly ended: boolean;
  readonly orders: readonly Order[];
  /** The save's number, rising within a turn, so a late or repeated save is ignored. */
  readonly revision: number;
  /** A computer seat's reason records for the turn, private to the host: why it kept or broke an agreement (`ai/diplomacy`). */
  readonly reasons?: readonly ReasonRecord[];
  /** A computer seat's orders the rules refused when the turn opened, left out so the turn still opens. Private to the host. */
  readonly dropped?: readonly DroppedOrder[];
  readonly timedOut?: true;
  /** How many times this turn the seat took its End Turn back (capped by `maxReopens`). Private to the host. */
  readonly reopens?: number;
}

/** One faction's planning clock for the turn. Times are milliseconds of the host's clock. */
export interface SeatClock {
  readonly budgetMs: number;
  /** Absent before it starts and while paused. */
  readonly runningSince?: number;
  readonly spentMs: number;
}

/** The bytes a turn's rolls came from, in hex: ours alone, for replay and debugging, in no view. */
export interface TurnEntropy {
  /** Drew the turn's weather and its computer players' orders when the turn opened. */
  readonly planning: string;
  /** Drew every roll of the resolution. */
  readonly resolution: string;
}

/** A resolved turn: its outcomes once, and which of them each faction (and a shared screen) saw. */
export interface TurnRecord {
  readonly entropy: TurnEntropy;
  readonly outcomes: readonly TurnOutcome[];
  /** Why each computer seat kept or broke an agreement this turn: the host's own record, in no view. Absent when there were none. */
  readonly reasons?: Readonly<Partial<Record<FactionId, readonly ReasonRecord[]>>>;
  /** The computer seats' orders the rules refused when the turn opened, and why: the host's own record, in no view. Absent when there were none. */
  readonly dropped?: Readonly<Partial<Record<FactionId, readonly DroppedOrder[]>>>;
  readonly seen: {
    readonly byFaction: Readonly<Partial<Record<FactionId, readonly number[]>>>;
    readonly shared: readonly number[];
  };
  readonly turnNumber: number;
}

/** The latest resolved turn in full, for its report. */
export interface TurnReport extends TurnResolutionResult {
  readonly turnNumber: number;
}

/**
 * 2: no game-long seed; each turn keeps the entropy it drew (`TurnRecord.entropy`, `planningEntropy`).
 * 3: a hand-over clause names a whole territory (`territoryId` only) and Military Access names no places.
 * 4: a faction's manifest may carry `owing` (a finished item's `later-cost` payments still to make).
 * A record of an older schema is refused (`version-mismatch`), as the host does for every other version.
 */
export const recordSchemaVersion = 4;

/**
 * The version of the turn rules as code (the engine's resolution). Raise it whenever a change
 * would make a saved game play differently; a record made under another one is refused, not run.
 * 3: each trade partner earns a share of the other's income (O1), and the sea rules.
 */
export const rulesVersion = 3;

export type StopReason = "host" | "idle" | "needs-version" | "too-large";

export interface GameRecord {
  readonly clocks: Readonly<Partial<Record<FactionId, SeatClock>>>;
  readonly gameId: GameId;
  /** Orders for the turn being planned, by faction. Empty once the game has ended. */
  readonly orders: Readonly<Partial<Record<FactionId, FactionOrders>>>;
  /** Entropy that opened the turn being planned (hex). Private; it moves into the turn's record at resolution. */
  readonly planningEntropy: string;
  /**
   * Set only by an online host (the HTTP API): `lobby` before the game starts (seats still being
   * chosen: a computer seat is an open one). The service itself ignores it; the host refuses
   * commands while it is set. Absent: the game has started. (A paused game has status `stopped`.)
   */
  readonly phase?: "lobby";
  readonly report?: TurnReport;
  /** Players who asked the host to take over a computer seat mid-game, at most one request per faction. Online only. */
  readonly seatRequests?: readonly { readonly factionId: FactionId; readonly playerId: PlayerId }[];
  /** The `rulesVersion` the game was made under. */
  readonly rulesVersion: number;
  readonly scenarioId: ScenarioId;
  /** The scenario data the game was made with, so a later release cannot change its rules unnoticed. */
  readonly scenarioVersion: string;
  readonly schemaVersion: typeof recordSchemaVersion;
  readonly seats: Readonly<Record<FactionId, Seat>>;
  /** Lobby sides whose person pressed Ready. Cleared for a person on any change of their seats. Absent: none. */
  readonly ready?: readonly FactionId[];
  /** The board being planned on, or the final board. */
  readonly state: GameState;
  /**
   * "stopped": nobody is waited on and nothing resolves until the host resumes it (`resumeGame`); see `stopReason`.
   * Online only: "setting-up" while the server's worker makes a new game's first turn (nothing may be done to it
   * yet), and "stuck" when the worker could not set the game up or play its turn after every retry (it goes no further).
   */
  readonly status: "ended" | "planning" | "setting-up" | "stopped" | "stuck";
  /** Why a game stopped itself, for the client to word: "host" (StopGame), "idle" (no human acted for three turns) "needs-version" (this server lacks the rules or scenario data it was made with) or "too-large" (the next turn would not fit the store, so the game is stopped for good). */
  readonly stopReason?: StopReason;
  /** Turns in a row in which no human seat saved orders or ended its turn. Kept by the turn service; absent is zero. */
  readonly idleTurns?: number;
  /** Online only: the treaty commands the seats made on turn `turn` (they count as acting, and are capped per seat), and each seat's latest create request (so a retry makes no second draft). Never in a view. */
  readonly diplomacyActs?: DiplomacyActs;
  /** Online only: the talk commands the seats made on turn `turn` (counted per seat and capped, and never counted as acting for the idle stop) and each seat's latest request ids (so a retried say or ask posts once). Never in a view. */
  readonly chatActs?: ChatCommandActs;
  /** Online only: a secret made with the first report, to key the opaque handles the host is given for reports in channels it is not in. Never in a view. */
  readonly chatKey?: string;
  /**
   * Online only: how many runs of one job (`job`: its item's sort key, `JOB#setup` or
   * `JOB#resolve#<n>`) the server gave up on for a failure that may pass. At three the game is
   * stuck. Another job's count is as good as none. Never in a view.
   */
  readonly jobFailures?: { readonly count: number; readonly job: string };
  /** Minutes to plan a turn; 0 is no timer. */
  readonly timerMinutes: number;
  readonly turns: readonly TurnRecord[];
  /** Rises with every change, so a store can refuse a stale write and a client an old view. */
  readonly version: number;
}

/** What an online host keeps of one turn's treaty commands. Another turn's is as good as none. */
export interface DiplomacyActs {
  /** Accepted treaty commands per seat this turn. */
  readonly by: Readonly<Partial<Record<FactionId, number>>>;
  /** Each seat's latest CreateDraft request id, and the draft it made. */
  readonly requests?: Readonly<Partial<Record<FactionId, { readonly draftId: string; readonly id: string }>>>;
  readonly turn: number;
}

/** What an online host keeps of one turn's talk commands. Another turn's is as good as none. */
export interface ChatCommandActs {
  /** Accepted talk commands per seat this turn (a repeat that changed nothing is not counted). */
  readonly by: Readonly<Partial<Record<FactionId, number>>>;
  /** Each seat's latest few request ids of a say or an ask. */
  readonly requests?: Readonly<Partial<Record<FactionId, readonly string[]>>>;
  readonly turn: number;
}

/** One turn as the viewer saw it. */
export interface TurnSeen {
  readonly outcomes: readonly TurnOutcome[];
  readonly turnNumber: number;
}

/** What every screen of a game reads. */
export interface GameView {
  readonly assignments: Readonly<Record<FactionId, ActorKind>>;
  readonly gameId: GameId;
  readonly history: readonly TurnSeen[];
  /** Factions whose turn has ended. Readiness is public; orders are not. */
  readonly ready: readonly FactionId[];
  readonly scenarioId: ScenarioId;
  readonly state: GameState;
}

/** The whole of what a player is sent. Built field by field in `projection.ts`. */
export interface PlayerView extends GameView {
  readonly clock?: SeatClock;
  /** Only one player is in the game, so its clock may be paused. */
  readonly pausable: boolean;
  readonly report?: TurnReport;
  /** The viewer's own saved orders. */
  readonly saved?: FactionOrders;
  /** The factions this player plays, in scenario order. */
  readonly seats: readonly FactionId[];
  readonly status: GameRecord["status"];
  readonly timerMinutes: number;
  /** The record's version when the view was made. */
  readonly version: number;
  /** Whose view this is. Absent on a shared screen, which shows only what is public. */
  readonly viewer?: FactionId;
}

export interface NewGame {
  readonly gameId: GameId;
  readonly scenarioVersion: string;
  readonly seats: GameRecord["seats"];
  readonly timerMinutes: number;
}

/**
 * What the host itself does to a game. A player can never send these: `parseCommand` has no such
 * kinds, and the host runs them only on its own authority (its own clock, or a game with no
 * human in it), so a stranger cannot end anyone's turn or run anyone's game.
 */
export type HostCommand =
  /** Resolves a turn nobody plans: only in a game without human seats. */
  | { readonly kind: "advance"; readonly turnNumber: number }
  /** Ends the turns whose time is up, by the host's own clock. */
  | { readonly kind: "expire"; readonly turnNumber: number }
  /** The host has read a report on a message and takes it off the list (the reporter may report again, and the message may be trimmed). */
  | {
      readonly by: FactionId;
      readonly channel: string;
      readonly id: string;
      readonly kind: "chat-clear-report";
      readonly turnNumber: number;
    };

/** What a player may ask of a game in play, for a seat they hold. Parsed from untrusted input by `commandSchema`. */
export type PlayerCommand =
  | {
      readonly factionId: FactionId;
      readonly kind: "end-turn";
      readonly orders: readonly Order[];
      readonly revision: number;
      readonly turnNumber: number;
    }
  /** The player has this seat's planning in front of them. */
  | { readonly factionId: FactionId; readonly kind: "open"; readonly turnNumber: number }
  /** Takes back this seat's End Turn while the turn is still unresolved: its saved orders can be changed and sent again. An online host's only; a device's own game never offers it. */
  | { readonly factionId: FactionId; readonly kind: "reopen"; readonly revision?: number; readonly turnNumber: number }
  | { readonly factionId: FactionId; readonly kind: "pause" | "resume"; readonly turnNumber: number }
  /**
   * Treaty drafts and marks: applied to the board at once and kept with it, not with the
   * orders. A draft is created without `draftId` and amended with it (and the `revision` the player read: a changed draft is refused); all three are refused once the
   * sender's turn has ended.
   */
  | {
      readonly body: DraftBody;
      readonly draftId?: string;
      readonly factionId: FactionId;
      readonly kind: "draft-treaty";
      readonly revision?: number;
      readonly turnNumber: number;
    }
  | {
      readonly draftId: string;
      readonly factionId: FactionId;
      readonly kind: "mark-treaty";
      readonly mark: Mark;
      readonly revision: number;
      readonly turnNumber: number;
    }
  | {
      readonly draftId: string;
      readonly factionId: FactionId;
      readonly kind: "abandon-treaty";
      readonly turnNumber: number;
    }
  /**
   * Ending a pact or treaty: `notice` gives a turn's notice, `now` leaves a pact at once or
   * takes back granted passage (each breaks a promise). Queued with the board and carried out at the
   * income step; `undo` takes the queued ending back. Refused once the sender's turn has ended.
   */
  | {
      readonly agreementId: string;
      readonly factionId: FactionId;
      readonly how: "notice" | "now";
      readonly kind: "end-agreement";
      readonly turnNumber: number;
      readonly undo?: true;
    }
  /**
   * A case for war (the consent rule): begin making one against `against`, or with `drop` give it up.
   * Queued with the board and carried out at the income step; `undo` takes the queued request back.
   */
  | {
      readonly against: FactionId;
      readonly drop?: true;
      readonly factionId: FactionId;
      readonly kind: "war-case";
      readonly turnNumber: number;
      readonly undo?: true;
    }
  | {
      readonly factionId: FactionId;
      readonly kind: "save-orders";
      readonly orders: readonly Order[];
      readonly revision: number;
      readonly turnNumber: number;
    }
  /**
   * Talk: applied to the board's chat at once, refused once the sender's turn has ended. `chat-say` is free text to a
   * channel (`to` names the computer it is aimed at, in a channel of more than two); `chat-ask` is a question from the fixed list (`subject`
   * is who it is about, `to` whom it is put to); a computer in the channel answers at once, in the same result.
   */
  | {
      readonly channel: string;
      readonly factionId: FactionId;
      readonly kind: "chat-say";
      readonly text: string;
      readonly to?: FactionId;
      readonly turnNumber: number;
    }
  | {
      readonly channel: string;
      readonly factionId: FactionId;
      readonly intent: ChatIntent;
      readonly kind: "chat-ask";
      readonly subject?: FactionId;
      readonly to?: FactionId;
      readonly turnNumber: number;
    }
  | {
      readonly factionId: FactionId;
      readonly kind: "chat-open-group";
      readonly members: readonly FactionId[];
      readonly turnNumber: number;
    }
  /** Hides a person's messages from the sender's own view (`undo` shows them again). */
  | {
      readonly factionId: FactionId;
      readonly kind: "chat-mute";
      readonly target: FactionId;
      readonly turnNumber: number;
      readonly undo?: true;
    }
  /** Records a report on a message for the host: its id in its channel, a reason code, nothing of its text. */
  | {
      readonly channel: string;
      readonly factionId: FactionId;
      readonly id: string;
      readonly kind: "chat-report";
      readonly reason: ReportReason;
      readonly turnNumber: number;
    };

export type GameCommand = HostCommand | PlayerCommand;

/** Why a command was refused. Codes only; `presentation` words them. */
export type GameRefusal =
  | {
      readonly code:
        | "cannot-pause"
        | "game-ended"
        | "game-stopped"
        | "malformed"
        | "not-your-seat"
        | "stale-revision"
        | "too-many-changes"
        | "turn-ended"
        | "unknown-game"
        | "version-mismatch"
        | "wrong-revision"
        | "wrong-turn";
    }
  | { readonly code: "bad-orders"; readonly refusal: Refusal }
  | { readonly code: "bad-treaty"; readonly refusal: DiplomacyRefusal }
  | { readonly code: "bad-chat"; readonly refusal: ChatRefusal };

export type CommandResult =
  { readonly ok: true; readonly record: GameRecord } | { readonly ok: false; readonly refusal: GameRefusal };
