import type { Scenarios } from "../app/ports";
import type { GameId, PlayerId } from "../../main/game/types";
import type { PushStore } from "../notify/store";
import type { GameStore } from "../store/port";
import type { GameChange } from "../socket/types";

/** What a handler needs, passed in so tests (and `npm run dev:server`) can fake all of it. */
export interface Deps {
  /**
   * Tells the game's watchers (the socket) that it changed, after a mutating action saved. Absent
   * where there is no socket. A rejection is swallowed by the caller: a push never fails an action.
   */
  readonly changed?: (change: GameChange) => Promise<void>;
  /** 64 fresh random bytes per call (KMS GenerateRandom in a Lambda). Never returned in any response. */
  readonly entropy: () => Promise<Uint8Array>;
  /**
   * The turn service's `resolveIfReady`, bound to its own dependencies (it draws its own entropy):
   * called after a seat has been saved as ended, it resolves the turn only if everyone has ended.
   * Safe to call any number of times. A rejection means nothing was committed.
   */
  readonly resolve: (gameId: GameId) => Promise<{ readonly outcome: string }>;
  /** One JSON-able line per action. The adapter writes it to the log as one line. */
  readonly log: (line: ActionLog) => void;
  readonly now: () => number;
  /** Push subscriptions (the notify card). Absent, the two push actions answer "unavailable". */
  readonly push?: PushStore;
  /** A shipped scenario with its data version, or nothing for an id we do not have. */
  readonly scenarios: Scenarios;
  readonly stage: string;
  readonly store: GameStore;
}

/** Who is calling: from the verified token's claims, never from a request body. */
export interface Caller {
  readonly playerId: PlayerId;
}

/** The one line an action logs. No token, no email, no chat text, no player id. */
export interface ActionLog {
  readonly action: string;
  readonly durationMs: number;
  /** When something threw: the error's name and message only (`describeError`). */
  readonly error?: string;
  readonly faction?: string;
  readonly gameId?: string;
  /** `ok`, or the refusal code. */
  readonly outcome: string;
  /** A talk refusal's reason: the engine's code. Never what was said. */
  readonly reason?: string;
  readonly stage: string;
  readonly time: string;
  readonly turn?: number;
}

export interface Reply {
  readonly body: unknown;
  /** Set when the answer hides an error from the player: goes to the action's log line, never to the response. */
  readonly error?: string;
  readonly status: number;
}

export const actionNames = [
  "CreateGame",
  "GetGame",
  "ListGames",
  "StartGame",
  "StopGame",
  "DeleteGame",
  "AssociateSeat",
  "DisassociateSeat",
  "ReadySeat",
  "StartSeat",
  "StopSeat",
  "CreateOrders",
  "GetTurn",
  "ListTurns",
  "RequestSeat",
  "ApproveSeat",
  "CreatePushSubscription",
  "DeletePushSubscription",
  "CreateDraft",
  "AmendDraft",
  "MarkDraft",
  "AbandonDraft",
  "EndAgreement",
  "ChatSay",
  "ChatAsk",
  "ChatOpenGroup",
  "ChatMute",
  "ChatReport",
  "ChatClearReport",
  "AdviseTreaty"
] as const;
export type ActionName = (typeof actionNames)[number];

/**
 * What each action is about, so a subset is read from here rather than listed again: `game` (the
 * games, seats and turns), `treaty` (drafts and agreements), `talk` (chat), `advice` (a computer's
 * opinion of a draft) and `push` (a device's subscription, not about any game). Treaty, talk and
 * advice are the chatty routes the gateway throttles on their own.
 */
export type ActionGroup = "advice" | "game" | "push" | "talk" | "treaty";

export const actionGroups = {
  AbandonDraft: "treaty",
  AdviseTreaty: "advice",
  AmendDraft: "treaty",
  ApproveSeat: "game",
  AssociateSeat: "game",
  ChatAsk: "talk",
  ChatClearReport: "talk",
  ChatMute: "talk",
  ChatOpenGroup: "talk",
  ChatReport: "talk",
  ChatSay: "talk",
  CreateDraft: "treaty",
  CreateGame: "game",
  CreateOrders: "game",
  CreatePushSubscription: "push",
  DeleteGame: "game",
  DeletePushSubscription: "push",
  DisassociateSeat: "game",
  ReadySeat: "game",
  EndAgreement: "treaty",
  GetGame: "game",
  GetTurn: "game",
  ListGames: "game",
  ListTurns: "game",
  MarkDraft: "treaty",
  RequestSeat: "game",
  StartGame: "game",
  StartSeat: "game",
  StopGame: "game",
  StopSeat: "game"
} as const satisfies Readonly<Record<ActionName, ActionGroup>>;

/** The actions of the groups named, in the order of `actionNames`. */
export const actionsIn = (...groups: readonly ActionGroup[]): readonly ActionName[] =>
  actionNames.filter((name) => groups.includes(actionGroups[name]));
