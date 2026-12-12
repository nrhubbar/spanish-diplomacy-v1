import type { ActorKind, DraftBody, FactionId, ReportReason, ScenarioId } from "../engine/types";
import type { Advice } from "./advice";
import type { GameId, PlayerCommand, GameRefusal, PlayerView, StopReason } from "./types";

/**
 * The one door between the screens and whoever runs the game. A command is sent and forgotten;
 * what came of it arrives as an event: the player's new view, or why the command was refused. A
 * host may answer within the call or a second later, so nothing here waits.
 */

export interface CreateGame {
  readonly assignments: Readonly<Record<FactionId, ActorKind>>;
  readonly kind: "create";
  readonly scenarioId: ScenarioId;
  readonly timerMinutes: number;
}

/**
 * `expire` and `advance` only ask the host to look: whether time is up, or whether nobody plans so
 * the next turn may run, is the host's own judgment, from its own clock and its own seats. An online
 * game's server keeps both itself, so there each is a look at the game as the server holds it.
 * `create` makes a game on this device; an online game is made in the lobby (`OnlineApi.create`),
 * so an online client refuses it as a request it does not take (`unknown-action`).
 */
export type ClientCommand =
  | CreateGame
  | { readonly command: PlayerCommand; readonly gameId: GameId; readonly kind: "game" }
  | { readonly gameId: GameId; readonly kind: "advance" | "expire"; readonly turnNumber: number }
  | { readonly gameId: GameId; readonly kind: "leave" };

export type GameEvent =
  /** `turnNumber` is the turn the refused command was for, so an answer that comes late is not taken for a newer turn's. */
  | { readonly kind: "refused"; readonly refusal: GameRefusal | OnlineRefusal; readonly turnNumber?: number }
  | { readonly kind: "view"; readonly view: PlayerView };

/** Why an online host or the network turned something down. `reason` is only for `game-stopped`. */
export interface OnlineRefusal {
  readonly code: OnlineRefusalCode;
  /** Set on a refusal that came as an event from an online game: it is worded for every code (`hostRefusalText`), where the local host stays quiet about some. */
  readonly online?: true;
  readonly reason?: StopReason;
}

/** Every code an online game can answer with, besides the local host's own (`GameRefusal`). */
export const onlineRefusalCodes = [
  "busy",
  "bad-response",
  "cannot-pause",
  "chat-limit",
  "deadline-passed",
  "draft-limit",
  "game-ended",
  "game-stopped",
  "game-stuck",
  "in-lobby",
  "internal",
  "malformed",
  "name-blocked",
  "name-invalid",
  "name-taken",
  "network",
  "no-request",
  "not-host",
  "not-lobby",
  "not-ready",
  "not-started",
  "not-your-seat",
  "orders-changed",
  "request-pending",
  "seat-taken",
  "setting-up",
  "signed-out",
  "stale-revision",
  "too-many-changes",
  "turn-ended",
  "unknown-action",
  "unknown-game",
  "unknown-seat",
  "version-mismatch",
  "wrong-revision",
  "wrong-turn"
] as const;
export type OnlineRefusalCode = (typeof onlineRefusalCodes)[number];

/** A game's place in its life, as the server words it. SETTING_UP: just made, its first turn not ready yet. STUCK: the server could not go on with it. */
export type OnlineStatus = "ENDED" | "LOBBY" | "PLAYING" | "SETTING_UP" | "STOPPED" | "STUCK";

export interface OnlineSeat {
  readonly factionId: FactionId;
  /** The person holding it is the host. */
  readonly host: boolean;
  readonly holder: "COMPUTER" | "OPEN" | "PERSON";
  readonly mine: boolean;
  /** A person holds it and has not ended their turn: "still planning". */
  readonly planning: boolean;
  /** Lobby: the person holding it pressed Ready. */
  readonly ready: boolean;
  /** The display name of the person holding it, when they have chosen one. */
  readonly name?: string;
  /** Someone asked the host for this computer seat. */
  readonly requested?: boolean;
  /** Mine: the server would take my End Turn back now. */
  readonly reopenable?: boolean;
}

/** One line of a lobby's table talk. */
export interface LobbyMessage {
  /** The side that said it. */
  readonly author: FactionId;
  readonly id: string;
  /** Said by the side the reader reads as. */
  readonly mine: boolean;
  readonly text: string;
}

/** An online game as the lobby and the game list show it. */
export interface OnlineGame {
  /** When the turn is due, in the server's milliseconds. */
  readonly deadline?: number;
  readonly gameId: GameId;
  /** The signed-in player is the host. */
  readonly host: boolean;
  /** The host's display name, when they have chosen one. */
  readonly hostName?: string;
  /** Only the host and seat holders are told. */
  readonly inviteCode?: string;
  /** Why a STOPPED game stopped. */
  readonly reason?: StopReason;
  readonly scenarioId: ScenarioId;
  readonly seats: readonly OnlineSeat[];
  readonly status: OnlineStatus;
  readonly timerMinutes: number;
  readonly turnNumber: number;
  readonly version: number;
}

/** What an online action came to: its value, or the refusal (already retried where that helps). */
export type OnlineResult<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly refusal: OnlineRefusal };

export type GameReference = { readonly gameId: GameId } | { readonly inviteCode: string };

/** What online play needs beyond commands: the lobby, the list, the seats. Whoever lacks it plays only on this device. */
export interface OnlineApi {
  /** Gives a seat of a computer-held game to the host's yes or no. */
  readonly answerSeatRequest: (
    gameId: GameId,
    factionId: FactionId,
    approve: boolean
  ) => Promise<OnlineResult<OnlineGame>>;
  /** Stops watching the game that is open. */
  readonly close: () => void;
  readonly create: (options: {
    readonly factionId?: FactionId;
    readonly scenarioId: ScenarioId;
    readonly timerMinutes: number;
  }) => Promise<OnlineResult<OnlineGame>>;
  readonly deleteGame: (gameId: GameId) => Promise<OnlineResult<GameId>>;
  /** One look at a game by id or invite code (the way a stranger finds it). Does not open it. */
  readonly find: (reference: GameReference) => Promise<OnlineResult<OnlineGame>>;
  /** The signed-in player's own display name; none until they choose one. */
  readonly profile: () => Promise<OnlineResult<{ readonly name?: string }>>;
  /** Sets the display name. A name that breaks the rules, is blocked or is taken is refused with its own code. */
  readonly setName: (name: string) => Promise<OnlineResult<string>>;
  /** Every game the player is in, all pages. */
  readonly list: () => Promise<OnlineResult<readonly OnlineGame[]>>;
  /** The table talk of a lobby, read as one of my sides. */
  readonly lobbyChat: (gameId: GameId, factionId: FactionId) => Promise<OnlineResult<readonly LobbyMessage[]>>;
  /** Says something to the table of a lobby as one of my sides; answers the talk as it now reads. */
  readonly sayInLobby: (
    gameId: GameId,
    factionId: FactionId,
    turnNumber: number,
    text: string
  ) => Promise<OnlineResult<readonly LobbyMessage[]>>;
  /** Marks every side I hold in a lobby as ready, or takes it back. */
  readonly setReady: (gameId: GameId, ready: boolean) => Promise<OnlineResult<OnlineGame>>;
  /** Takes an open seat of a lobby. With `move`, my other sides open again in the same step. */
  readonly takeSeat: (
    gameId: GameId,
    factionId: FactionId,
    inviteCode?: string,
    options?: { readonly move?: true }
  ) => Promise<OnlineResult<OnlineGame>>;
  readonly leaveSeat: (gameId: GameId, factionId: FactionId) => Promise<OnlineResult<OnlineGame>>;
  /** Makes a game the one on screen: its lobby is pushed to `subscribeGame`, and once it is under way its view arrives as a `view` event. Watched live until `close`. */
  readonly open: (gameId: GameId) => Promise<OnlineResult<OnlineGame>>;
  readonly requestSeat: (
    gameId: GameId,
    factionId: FactionId,
    inviteCode?: string
  ) => Promise<OnlineResult<OnlineGame>>;
  /** Starts a lobby, or resumes a paused game. */
  readonly start: (gameId: GameId) => Promise<OnlineResult<OnlineGame>>;
  /** Order changes that could not be sent yet (the network was down) wait to be sent again; the screens may show that. */
  readonly hasUnsaved: () => boolean;
  readonly subscribeUnsaved: (listener: (unsaved: boolean) => void) => () => void;
  /** The open game as the lobby shows it, whenever it changes (lobby seats, who is planning, deadline, stop reason). */
  readonly subscribeGame: (listener: (game: OnlineGame) => void) => () => void;
}

/** The talk commands, as either host takes them. */
export type ChatCommand = Extract<
  PlayerCommand,
  { kind: "chat-ask" | "chat-mute" | "chat-open-group" | "chat-report" | "chat-say" }
>;

/** What a host answers an ask that waits for it: the value, or why not (the engine's reason as the local game gives it, or an online code). */
export type HostAnswer<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly refusal: GameRefusal | OnlineRefusal };

/** A report as the host of an online game reads it: an opaque handle and the turn, and the rest only for a channel the host's own seat can read. */
export interface HostReport {
  readonly by?: FactionId;
  readonly channel?: string;
  readonly handle: string;
  readonly id?: string;
  readonly reason?: ReportReason;
  readonly turn: number;
}

/** Talk in the game that is open, answered when the host has taken it (where a command is sent and forgotten). */
export interface GameTalk {
  /** The host's own list of reported messages, once one is read: what is still waiting. Only an online game's host has one (`not-host` for anyone else). */
  readonly clearReport: (handle: string) => Promise<HostAnswer<readonly HostReport[]>>;
  /** The reported messages waiting for the host, read for the seat named. */
  readonly reports: (factionId: FactionId) => Promise<HostAnswer<readonly HostReport[]>>;
  /** One talk command; on success the host has taken it and the next view shows it. */
  readonly send: (command: ChatCommand) => Promise<HostAnswer<unknown>>;
}

export interface GameClient {
  /**
   * "What would each computer say to this draft?", from each computer's own view (`game/advice.ts`).
   * Only the host can say: a computer's verdict rests on what only the host holds. Read-only.
   */
  readonly advise: (asker: FactionId, body: DraftBody) => Promise<Advice>;
  readonly chat: GameTalk;
  /** Online play only: absent on the local host. */
  readonly online?: OnlineApi;
  readonly send: (command: ClientCommand) => void;
  readonly subscribe: (listener: (event: GameEvent) => void) => () => void;
}
