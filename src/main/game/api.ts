import { z } from "zod";
import type { FactionId } from "../engine/types";
import { chatIntents, reportReasons } from "../engine/types/chat";
import { isOnlineTimer } from "./clock";
import { submissionLimits } from "./commandSchema";
import type { GameId } from "./types";

/**
 * The online API's request bodies: one schema per action, the contract both sides share. The
 * server parses every body with these where the request arrives; the online client types what it
 * sends from them (`ApiRequest`), so a field renamed here fails to compile on both sides.
 *
 * Unknown keys are dropped, so a `playerId` (or anything else) smuggled into a body goes nowhere:
 * the caller is the token's. Every string and list has a limit. Ids are typed once, here.
 */

const text = z.string().min(1).max(120);
const factionId = text.transform((value) => value as FactionId);
const gameId = text.transform((value) => value as GameId);
const whole = z.number().int().min(0).max(1_000_000);
const inviteCode = z.string().min(1).max(32);
const pageToken = z.string().min(1).max(400);
/** A retry carries the id its first try had, so the server does the thing once. */
const requestId = z
  .string()
  .regex(/^[A-Za-z0-9_-]{1,64}$/u)
  .optional();

const game = { gameId };
const seat = { factionId, gameId };
/** What every treaty and talk action names: the game, the seat acting and the turn. */
const turn = { ...seat, turnNumber: whole };
const draft = { ...turn, draftId: text };

/** A push service's address: long enough for every real one. The server checks the host. */
export const maxEndpointLength = 1000;
const pushKey = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[A-Za-z0-9_-]+$/u);
const endpoint = z.string().min(1).max(maxEndpointLength);

export const apiRequests = {
  AbandonDraft: z.object(draft),
  AdviseTreaty: z.object({ ...turn, body: z.unknown() }),
  AmendDraft: z.object({ ...draft, body: z.unknown(), revision: whole }),
  ApproveSeat: z.object({ ...seat, approve: z.boolean().optional() }),
  AssociateSeat: z.object({ ...seat, inviteCode: inviteCode.optional(), move: z.literal(true).optional() }),
  ChatAsk: z.object({
    ...turn,
    channel: text,
    intent: z.enum(chatIntents),
    requestId,
    subject: factionId.optional(),
    to: factionId.optional()
  }),
  ChatClearReport: z.object({ ...game, handle: z.string().regex(/^[0-9a-f]{32}$/u) }),
  ChatMute: z.object({ ...turn, target: factionId, undo: z.literal(true).optional() }),
  ChatOpenGroup: z.object({ ...turn, members: z.array(factionId).min(2).max(submissionLimits.members).readonly() }),
  ChatReport: z.object({ ...turn, channel: text, id: text, reason: z.enum(reportReasons) }),
  ChatSay: z.object({
    ...turn,
    channel: text,
    requestId,
    text: z.string().max(submissionLimits.text),
    to: factionId.optional()
  }),
  CreateDraft: z.object({ ...turn, body: z.unknown(), requestId }),
  CreateGame: z.object({
    factionId: factionId.optional(),
    scenarioId: text,
    timerMinutes: z.number().refine(isOnlineTimer)
  }),
  CreateOrders: z.object({
    ...turn,
    orders: z.array(z.unknown()).max(submissionLimits.orders).readonly(),
    revision: whole
  }),
  CreatePushSubscription: z.object({ endpoint, keys: z.object({ auth: pushKey, p256dh: pushKey }) }),
  DeleteGame: z.object(game),
  DeletePushSubscription: z.object({ endpoint }),
  DisassociateSeat: z.object(seat),
  EndAgreement: z.object({
    ...turn,
    agreementId: text,
    how: z.enum(["notice", "now"]),
    undo: z.literal(true).optional()
  }),
  /** A game by its id, or by an invite code (the way a stranger finds it). */
  GetGame: z
    .object({
      factionId: factionId.optional(),
      gameId: gameId.optional(),
      inviteCode: inviteCode.optional(),
      knownVersion: whole.optional()
    })
    .refine((ref) => ref.gameId !== undefined || ref.inviteCode !== undefined),
  GetTurn: z.object({ ...game, factionId: factionId.optional(), inviteCode: inviteCode.optional(), turnNumber: whole }),
  ListGames: z.object({ nextToken: pageToken.optional() }),
  ListTurns: z.object({ ...game, factionId: factionId.optional(), nextToken: pageToken.optional() }),
  MarkDraft: z.object({ ...draft, mark: z.enum(["signed", "refused", "abandoned"]), revision: whole }),
  ReadySeat: z.object({ ...game, ready: z.boolean() }),
  RequestSeat: z.object({ ...seat, inviteCode: inviteCode.optional() }),
  StartGame: z.object(game),
  StartSeat: z.object({ ...turn, reopen: z.boolean().optional(), revision: whole.optional() }),
  StopGame: z.object(game),
  StopSeat: z.object({ ...turn, revision: whole })
} as const;

export type ApiAction = keyof typeof apiRequests;
/** What the client sends for an action. */
export type ApiRequest<Action extends ApiAction> = z.input<(typeof apiRequests)[Action]>;
/** What the server works with once the body has been parsed. */
export type ParsedRequest<Action extends ApiAction> = z.output<(typeof apiRequests)[Action]>;

/** An action's body, parsed, or nothing for one that does not fit. A hostile object can throw from a getter: that is a misfit too. */
export function parseRequest<Action extends ApiAction>(
  action: Action,
  body: unknown
): ParsedRequest<Action> | undefined {
  try {
    const parsed = apiRequests[action].safeParse(body ?? {});
    return parsed.success ? (parsed.data as ParsedRequest<Action>) : undefined;
  } catch {
    return undefined;
  }
}
