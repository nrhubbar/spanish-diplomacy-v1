import type { ActorKind, FactionId, ScenarioId } from "../engine/types";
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
 * the next turn may run, is the host's own judgment, from its own clock and its own seats.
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
  "busy", "bad-response", "cannot-pause", "chat-limit", "deadline-passed", "draft-limit", "game-ended", "game-stopped", "in-lobby", "internal", "malformed", "network",
  "no-request", "not-host", "not-lobby", "not-started", "not-your-seat", "orders-changed", "request-pending", "seat-taken", "signed-out", "stale-revision",
  "too-many-changes", "turn-ended", "unknown-action", "unknown-game", "unknown-seat", "version-mismatch", "wrong-revision", "wrong-turn"
] as const;
export type OnlineRefusalCode = (typeof onlineRefusalCodes)[number];

/** A game's place in its life, as the server words it. */
export type OnlineStatus = "ENDED" | "LOBBY" | "PLAYING" | "STOPPED";

export interface OnlineSeat {
  readonly factionId: FactionId;
  readonly holder: "COMPUTER" | "OPEN" | "PERSON";
  readonly mine: boolean;
  /** A person holds it and has not ended their turn: "still planning". */
  readonly planning: boolean;
  /** Someone asked the host for this computer seat. */
  readonly requested?: boolean;
  /** Mine: the server would take my End Turn back now. */
  readonly reopenable?: boolean;
}

/** An online game as the lobby and the game list show it. */
export interface OnlineGame {
  /** When the turn is due, in the server's milliseconds. */
  readonly deadline?: number;
  readonly gameId: GameId;
  /** The signed-in player is the host. */
  readonly host: boolean;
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
export type OnlineResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly refusal: OnlineRefusal };

export type GameReference = { readonly gameId: GameId } | { readonly inviteCode: string };

/** What online play needs beyond commands: the lobby, the list, the seats. Whoever lacks it plays only on this device. */
export interface OnlineApi {
  /** Gives a seat of a computer-held game to the host's yes or no. */
  readonly answerSeatRequest: (gameId: GameId, factionId: FactionId, approve: boolean) => Promise<OnlineResult<OnlineGame>>;
  /** Stops watching the game that is open. */
  readonly close: () => void;
  readonly create: (options: { readonly factionId?: FactionId; readonly scenarioId: ScenarioId; readonly timerMinutes: number }) => Promise<OnlineResult<OnlineGame>>;
  readonly deleteGame: (gameId: GameId) => Promise<OnlineResult<GameId>>;
  /** One look at a game by id or invite code (the way a stranger finds it). Does not open it. */
  readonly find: (reference: GameReference) => Promise<OnlineResult<OnlineGame>>;
  /** Every game the player is in, all pages. */
  readonly list: () => Promise<OnlineResult<readonly OnlineGame[]>>;
  /** Takes an open seat of a lobby. */
  readonly takeSeat: (gameId: GameId, factionId: FactionId, inviteCode?: string) => Promise<OnlineResult<OnlineGame>>;
  readonly leaveSeat: (gameId: GameId, factionId: FactionId) => Promise<OnlineResult<OnlineGame>>;
  /** Makes a game the one on screen: its lobby is pushed to `subscribeGame`, and once it is under way its view arrives as a `view` event. Watched live until `close`. */
  readonly open: (gameId: GameId) => Promise<OnlineResult<OnlineGame>>;
  readonly requestSeat: (gameId: GameId, factionId: FactionId, inviteCode?: string) => Promise<OnlineResult<OnlineGame>>;
  /** Starts a lobby, or resumes a paused game. */
  readonly start: (gameId: GameId) => Promise<OnlineResult<OnlineGame>>;
  /** Order changes that could not be sent yet (the network was down) wait to be sent again; the screens may show that. */
  readonly hasUnsaved: () => boolean;
  readonly subscribeUnsaved: (listener: (unsaved: boolean) => void) => () => void;
  /** The open game as the lobby shows it, whenever it changes (lobby seats, who is planning, deadline, stop reason). */
  readonly subscribeGame: (listener: (game: OnlineGame) => void) => () => void;
}

export interface GameClient {
  /** Online play only: absent on the local host. */
  readonly online?: OnlineApi;
  readonly send: (command: ClientCommand) => void;
  readonly subscribe: (listener: (event: GameEvent) => void) => () => void;
}
