import { z } from "zod";
import type { AskerAdvice } from "../game/advice";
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
import type { ApiAction } from "../game/api";
import { onlineRefusalCodes, type HostReport, type OnlineGame } from "../game/client";
import type { FactionOrders, GameId, TurnReport } from "../game/types";

/**
 * What the API sends back, parsed at the boundary. The envelope is checked field by field; the
 * board, orders and report are the engine's own shapes, taken as objects here: the server built
 * them from the same types, and the engine judges their sense. A reply that does not fit is
 * `bad-response`, never half used.
 */

const object = <Shape>() => z.custom<Shape>((value) => typeof value === "object" && value !== null);
const whole = z.number().int().min(0);
const text = z.string().min(1).max(200);

const seat = z.object({
  factionId: text,
  // A value this client does not know reads as the safest one, so a newer server never makes a reply unreadable.
  holder: z.enum(["COMPUTER", "OPEN", "PERSON"]).catch("COMPUTER"),
  host: z.literal(true).exactOptional(),
  mine: z.boolean(),
  planning: z.boolean(),
  ready: z.literal(true).exactOptional(),
  reopenable: z.boolean().exactOptional(),
  requested: z.boolean().exactOptional()
});

/** One seat's own talk, as `GetGame` and the talk actions send it. */
export interface ChatSeen {
  readonly channels: readonly ChatChannel[];
  readonly mutes: readonly ChatMute[];
  readonly reports: readonly ChatReport[];
}

export const gameSchema = z.object({
  chat: object<ChatSeen>().exactOptional(),
  chatReports: z.array(object<HostReport>()).exactOptional(),
  deadline: z.number().exactOptional(),
  gameId: text,
  host: z.boolean(),
  inviteCode: z.string().exactOptional(),
  reason: z.enum(["host", "idle", "needs-version", "too-large"]).optional().catch(undefined),
  scenarioId: text,
  seats: z.array(seat),
  status: z.enum(["ENDED", "LOBBY", "PLAYING", "STOPPED"]).catch("STOPPED"),
  timerMinutes: whole,
  turnNumber: whole,
  version: whole
});

/** The API's game, as the app's `OnlineGame` (ids are branded here, once). */
export function toOnlineGame(game: z.infer<typeof gameSchema>): OnlineGame {
  // The talk is read through `chat.read`, not kept on the lobby's game.
  const { deadline, inviteCode, reason, ...kept } = game;
  const rest: Partial<typeof kept> = { ...kept };
  delete rest.chat;
  delete rest.chatReports;
  return {
    ...(rest as Omit<typeof kept, "chat" | "chatReports">),
    gameId: game.gameId as GameId,
    scenarioId: game.scenarioId as ScenarioId,
    seats: game.seats.map(({ host, ready, reopenable, requested, ...seen }) => ({
      ...seen,
      host: host === true,
      ready: ready === true,
      factionId: seen.factionId as FactionId,
      ...(reopenable === undefined ? {} : { reopenable }),
      ...(requested === undefined ? {} : { requested })
    })),
    ...(deadline === undefined ? {} : { deadline }),
    ...(inviteCode === undefined ? {} : { inviteCode }),
    ...(reason === undefined ? {} : { reason })
  };
}

const clock = z.object({ budgetMs: z.number(), runningSince: z.number().exactOptional(), spentMs: z.number() });

export const turnSchema = z.object({
  board: object<GameState>().exactOptional(),
  clock: clock.exactOptional(),
  orders: z.object({ orders: z.array(object<Order>()), revision: whole }).exactOptional(),
  outcomes: z.array(object<TurnOutcome>()).exactOptional(),
  planning: z.boolean().exactOptional(),
  ready: z.array(text).exactOptional(),
  report: object<TurnReport>().exactOptional(),
  turnNumber: whole
});

const savedOrders = z.object({ ended: z.boolean(), orders: z.array(object<Order>()), revision: whole });
export const savedSchema = savedOrders;
export type WireSaved = FactionOrders;

/** What a treaty action answers: the caller's own view of its diplomacy (not used: the view is fetched again), the draft it made or named, and the game's version. */
const treatyReply = z.object({ diplomacy: z.unknown().exactOptional(), draftId: text.exactOptional(), version: whole });

/** What a talk action answers: the seat\'s own talk as it now reads, the group an opening made or named, and the game's version. */
const chatReply = z.object({ channel: text.exactOptional(), chat: object<ChatSeen>(), version: whole });
const adviceReply = z.object({ advice: z.array(object<AskerAdvice>()), version: whole });

/** Per action, what a good reply holds. */
export const replies = {
  AbandonDraft: treatyReply,
  AdviseTreaty: adviceReply,
  AmendDraft: treatyReply,
  ApproveSeat: z.object({ game: gameSchema }),
  AssociateSeat: z.object({ game: gameSchema }),
  ChatAsk: chatReply,
  ChatClearReport: z.object({ reports: z.array(object<HostReport>()), version: whole }),
  ChatMute: chatReply,
  ChatOpenGroup: chatReply,
  ChatReport: chatReply,
  ChatSay: chatReply,
  CreateDraft: treatyReply,
  CreateGame: z.object({ game: gameSchema }),
  CreateOrders: z.object({ orders: savedOrders }),
  DeleteGame: z.object({ gameId: text }),
  DisassociateSeat: z.object({ game: gameSchema }),
  EndAgreement: treatyReply,
  GetGame: z.union([z.object({ unchanged: z.literal(true), version: whole }), z.object({ game: gameSchema })]),
  GetTurn: z.object({ turn: turnSchema }),
  ListGames: z.object({ games: z.array(z.unknown()), nextToken: z.string().exactOptional() }),
  ListTurns: z.object({ nextToken: z.string().exactOptional(), turns: z.array(turnSchema) }),
  MarkDraft: treatyReply,
  ReadySeat: z.object({ game: gameSchema }),
  RequestSeat: z.object({ game: gameSchema }),
  StartGame: z.object({ game: gameSchema }),
  StartSeat: z.object({ game: gameSchema }),
  StopGame: z.object({ game: gameSchema }),
  StopSeat: z.object({ game: gameSchema })
} as const satisfies Partial<Record<ApiAction, z.ZodType>>;
/** The actions this client calls: every one but the push subscriptions, which the browser's push code sends. */
export type Action = keyof typeof replies;
export type { HostReport };

/** A refusal body: a code, and for some, more. */
export const refusalSchema = z.object({
  code: z.string(),
  refusal: z.unknown().exactOptional(),
  retryable: z.boolean().exactOptional(),
  saved: savedOrders.exactOptional()
});

const known: ReadonlySet<string> = new Set(onlineRefusalCodes);
/** A code this client has words for; anything else is the server's `internal`. */
export const knownCode = (code: string): (typeof onlineRefusalCodes)[number] =>
  known.has(code) ? (code as (typeof onlineRefusalCodes)[number]) : "internal";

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
