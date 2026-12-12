import { z } from "zod";
import type { ApiOutput } from "../../api/call";
import type {
  ChatChannel,
  ChatMute,
  ChatReport,
  FactionId,
  GameState,
  Order,
  ScenarioId,
  TurnOutcome
} from "../engine/types";
import { onlineRefusalCodes, type HostReport, type OnlineGame } from "../game/client";
import type { FactionOrders, GameId, SeatClock, TurnReport } from "../game/types";

/**
 * What the API sends back is read by the generated client (`src/api/call.ts`, the model in
 * `model/`): a reply that does not fit is `bad-response`, never half used. The board, orders and
 * report are the engine's own shapes (documents in the model), taken as they come: the server built
 * them from the same types, and the engine judges their sense. Here: the model's game as the app's.
 */

/** The model's game, as the API sends it. */
export type WireGame = ApiOutput<"GetGame">["game"] & object;
/** The model's turn, as the API sends it. */
export type WireTurn = ApiOutput<"GetTurn">["turn"];

/** One seat's own talk, as `GetGame` and the talk actions send it. */
export interface ChatSeen {
  readonly channels: readonly ChatChannel[];
  readonly mutes: readonly ChatMute[];
  readonly reports: readonly ChatReport[];
}

const holders: ReadonlySet<string> = new Set(["COMPUTER", "OPEN", "PERSON"]);
const statuses: ReadonlySet<string> = new Set(["ENDED", "LOBBY", "PLAYING", "SETTING_UP", "STOPPED", "STUCK"]);
const reasons: ReadonlySet<string> = new Set(["host", "idle", "needs-version", "too-large"]);

/** The API's game, as the app's `OnlineGame` (ids are branded here, once). A value this client does not know reads as the safest one, so a newer server never makes a reply unreadable. */
export function toOnlineGame(game: WireGame): OnlineGame {
  const { deadline, hostName, inviteCode, reason } = game;
  return {
    gameId: game.gameId as GameId,
    host: game.host,
    scenarioId: game.scenarioId as ScenarioId,
    seats: game.seats.map(({ factionId, holder, host, mine, name, planning, ready, reopenable, requested }) => ({
      factionId: factionId as FactionId,
      holder: holders.has(holder) ? holder : "COMPUTER",
      host: host === true,
      mine,
      planning,
      ready: ready === true,
      ...(name === undefined ? {} : { name }),
      ...(reopenable === undefined ? {} : { reopenable }),
      ...(requested === undefined ? {} : { requested })
    })),
    status: statuses.has(game.status) ? game.status : "STOPPED",
    timerMinutes: game.timerMinutes,
    turnNumber: game.turnNumber,
    version: game.version,
    ...(deadline === undefined ? {} : { deadline }),
    ...(hostName === undefined ? {} : { hostName }),
    ...(inviteCode === undefined ? {} : { inviteCode }),
    ...(reason !== undefined && reasons.has(reason) ? { reason: reason as NonNullable<OnlineGame["reason"]> } : {})
  };
}

/** A seat's talk as the API sends it: the engine's own shapes, as documents. */
export type WireChat = NonNullable<WireGame["chat"]>;
export const chatOf = (chat: WireChat): ChatSeen => chat as unknown as ChatSeen;
export const chatOrNothing = (chat: WireChat | undefined): ChatSeen | undefined =>
  chat === undefined ? undefined : chatOf(chat);

/** The host's reports as the API sends them (a reason this client does not know is shown as sent). */
export const reportsOf = (reports: NonNullable<WireGame["chatReports"]>): readonly HostReport[] =>
  reports as unknown as readonly HostReport[];

/** A turn with the engine's shapes named: the board, the seat's orders, what happened and the report. */
export interface EngineTurn {
  readonly board?: GameState;
  readonly clock?: SeatClock;
  readonly orders?: { readonly orders: readonly Order[]; readonly revision: number };
  readonly outcomes?: readonly TurnOutcome[];
  readonly planning?: boolean;
  readonly ready?: readonly string[];
  readonly report?: TurnReport;
  readonly turnNumber: number;
}
export const turnOf = (turn: WireTurn): EngineTurn => turn as unknown as EngineTurn;

/** A seat's saved orders, as the server holds them. */
export type WireSaved = FactionOrders;

/** The orders a `stale-revision` refusal carries, when it carries them whole. */
export const isSaved = (value: unknown): value is WireSaved =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as { ended?: unknown }).ended === "boolean" &&
  Array.isArray((value as { orders?: unknown }).orders) &&
  Number.isSafeInteger((value as { revision?: unknown }).revision);

export type { HostReport };

const known: ReadonlySet<string> = new Set(onlineRefusalCodes);
/** A code this client has words for; anything else is the server's `internal`. */
export const knownCode = (code: string): (typeof onlineRefusalCodes)[number] =>
  known.has(code) ? (code as (typeof onlineRefusalCodes)[number]) : "internal";

const whole = z.number().int().min(0);
const text = z.string().min(1).max(200);

/**
 * What the socket sends: `watching` (the answer to `watch`, with the game's version), `game-changed`
 * (its kind is `orders-sent`, `turn-resolved`, `seats`, `status`, `treaty`, `trust` or `chat`, and may be another: unknown kinds and fields are
 * tolerated), `refused` and `pong`.
 */
export const socketMessage = z.union([
  z.object({
    gameId: text,
    kind: z.string().exactOptional(),
    turnNumber: whole.exactOptional(),
    type: z.literal("game-changed"),
    version: whole
  }),
  z.object({ gameId: text, turnNumber: whole.exactOptional(), type: z.literal("watching"), version: whole }),
  z.object({ type: z.literal("refused") }),
  z.object({ type: z.literal("pong") })
]);

export type SocketMessage =
  | {
      readonly gameId: string;
      readonly kind?: string;
      readonly turnNumber?: number;
      readonly type: "game-changed";
      readonly version: number;
    }
  | { readonly gameId: string; readonly turnNumber?: number; readonly type: "watching"; readonly version: number }
  | { readonly type: "pong" }
  | { readonly type: "refused" };
/** One socket message, or nothing for text that is not one of ours. */
export function parseSocketMessage(text: string): SocketMessage | undefined {
  try {
    const parsed = socketMessage.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}
