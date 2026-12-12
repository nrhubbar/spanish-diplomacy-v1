import type { GameId, PlayerId } from "../../main/game/types";
import type { GameStore } from "../store/port";

/**
 * The socket is push-only and says only THAT a game changed, never what changed in it: clients
 * fetch the game again through the HTTP API. Later cards add kinds (chat, treaty drafts) here.
 */
export const changeKinds = [
  "orders-sent",
  "turn-resolved",
  "seats",
  "status",
  "treaty",
  "trust",
  "chat",
  "game-ready"
] as const;
export type ChangeKind = (typeof changeKinds)[number];

/** What a service reports after a commit. Anything else on the object is never sent. */
export interface GameChange {
  readonly gameId: GameId;
  readonly kind: ChangeKind;
  /**
   * Who is told: these players' watchers only. Absent is everyone watching. Never sent in the frame.
   * A `treaty` change always names its recipients (the parties), so a seat that is not a party hears nothing.
   */
  readonly to?: readonly PlayerId[];
  readonly turnNumber: number;
  readonly version: number;
}

/** Server to client. `type` tells the messages apart; unknown fields are ignored by clients. */
export interface GameChangedMessage extends GameChange {
  readonly type: "game-changed";
}
export type ServerMessage =
  | GameChangedMessage
  | { readonly type: "watching"; readonly gameId: GameId; readonly turnNumber: number; readonly version: number }
  | { readonly type: "pong" }
  | { readonly type: "refused" };

/** `gone`: the gateway answered 410, the client is no longer connected. */
export type PostResult = "ok" | "gone";

export interface SocketLog {
  readonly action: "Authorize" | "Connect" | "Disconnect" | "Message" | "Notify";
  readonly durationMs: number;
  /** When something failed: the error's name and message only (`describeError`). */
  readonly error?: string;
  readonly gameId?: string;
  /** Watchers a fan-out reached, found gone, or failed. */
  readonly gone?: number;
  readonly failed?: number;
  readonly sent?: number;
  /** `ok`, or a short code. Never a token, an email, or a player id. */
  readonly outcome: string;
  readonly stage: string;
  readonly time: string;
}

export interface SocketDeps {
  readonly log: (line: SocketLog) => void;
  readonly now: () => number;
  /** Sends one text frame. Resolves "gone" for a closed connection; any other failure rejects. */
  readonly post: (connectionId: string, data: string) => Promise<PostResult>;
  readonly stage: string;
  readonly store: GameStore;
}
