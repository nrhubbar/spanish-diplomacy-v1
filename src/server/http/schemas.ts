import { z } from "zod";
import { isOnlineTimer } from "../../main/game/clock";

/**
 * What each action accepts, parsed where the request arrives. Unknown keys are dropped, so a
 * `playerId` (or anything else) smuggled into a body goes nowhere: the caller is the token's.
 * Every string and list has a limit.
 */

const id = z.string().min(1).max(120);
const gameId = id;
const whole = z.number().int().min(0).max(1_000_000);
const code = z.string().min(1).max(32);
const token = z.string().min(1).max(400);

/** A game by its id, or by an invite code (the way a stranger finds it). */
const gameRef = z.object({ gameId: gameId.optional(), inviteCode: code.optional() }).refine((ref) => ref.gameId !== undefined || ref.inviteCode !== undefined);

/** What every treaty action names: the game, the seat acting and the turn (the body of a draft is parsed whole by the game's own `commandSchema`). */
const treaty = { factionId: id, gameId, turnNumber: whole };
const draftRef = { ...treaty, draftId: id };

export const schemas = {
  AbandonDraft: z.object(draftRef),
  AmendDraft: z.object({ ...draftRef, body: z.unknown(), revision: whole }),
  ApproveSeat: z.object({ approve: z.boolean().optional(), factionId: id, gameId }),
  AssociateSeat: z.object({ factionId: id, gameId, inviteCode: code.optional() }),
  CreateDraft: z.object({ ...treaty, body: z.unknown(), requestId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/u).optional() }),
  CreateGame: z.object({ factionId: id.optional(), scenarioId: id, timerMinutes: z.number().refine(isOnlineTimer) }),
  CreateOrders: z.object({ factionId: id, gameId, orders: z.array(z.unknown()).max(600), revision: whole, turnNumber: whole }),
  DeleteGame: z.object({ gameId }),
  DisassociateSeat: z.object({ factionId: id, gameId }),
  EndAgreement: z.object({ ...treaty, agreementId: id, how: z.enum(["notice", "now"]), undo: z.literal(true).optional() }),
  GetGame: gameRef.and(z.object({ knownVersion: whole.optional() })),
  GetTurn: z.object({ factionId: id.optional(), gameId, inviteCode: code.optional(), turnNumber: whole }),
  ListGames: z.object({ nextToken: token.optional() }),
  ListTurns: z.object({ factionId: id.optional(), gameId, nextToken: token.optional() }),
  MarkDraft: z.object({ ...draftRef, mark: z.enum(["signed", "refused", "abandoned"]), revision: whole }),
  RequestSeat: z.object({ factionId: id, gameId, inviteCode: code.optional() }),
  StartGame: z.object({ gameId }),
  StartSeat: z.object({ factionId: id, gameId, reopen: z.boolean().optional(), revision: whole.optional(), turnNumber: whole }),
  StopGame: z.object({ gameId }),
  StopSeat: z.object({ factionId: id, gameId, revision: whole, turnNumber: whole })
} as const;

export function parseBody<Name extends keyof typeof schemas>(name: Name, body: unknown): z.infer<(typeof schemas)[Name]> | undefined {
  try {
    const parsed = schemas[name].safeParse(body ?? {});
    return parsed.success ? (parsed.data as z.infer<(typeof schemas)[Name]>) : undefined;
  } catch {
    return undefined;
  }
}
