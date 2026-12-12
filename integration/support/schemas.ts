import { z } from "zod";

/**
 * The suite's own picture of the API's replies: what it asserts and no more, written by hand and
 * never imported from src/, so a contract change in the server fails here until someone decides it
 * was meant. The two shapes a leak would enter through (a game and a turn) are strict: a new key
 * on them fails the run. Everything else is loose about what the suite does not care about.
 */

export const seatSchema = z.strictObject({
  factionId: z.string().min(1),
  holder: z.enum(["COMPUTER", "OPEN", "PERSON"]),
  host: z.literal(true).optional(),
  mine: z.boolean(),
  planning: z.boolean(),
  ready: z.literal(true).optional(),
  reopenable: z.literal(true).optional(),
  requested: z.literal(true).optional()
});

/**
 * One seat's view of its diplomacy (in GetGame, and in what a treaty action answers). Strict at the top: no counter, no salt, nothing else.
 * The view's drafts are loose about clauses (what a clause holds is the engine's).
 */
export const draftSchema = z.looseObject({
  author: z.string(),
  clauses: z.array(z.looseObject({ type: z.string() })),
  id: z.string(),
  lifetime: z.number().int(),
  marks: z.record(z.string(), z.enum(["signed", "refused", "abandoned"])),
  parties: z.array(z.string()),
  revision: z.number().int().min(1)
});
export const diplomacySchema = z.strictObject({
  drafts: z.array(draftSchema),
  intents: z.array(z.looseObject({ by: z.string() })).optional(),
  pacts: z.array(z.looseObject({ id: z.string() })).optional(),
  treaties: z.array(z.looseObject({ id: z.string(), parties: z.array(z.string()) })),
  trust: z
    .looseObject({ entries: z.array(z.looseObject({ kind: z.string() })), values: z.record(z.string(), z.number()) })
    .optional(),
  wars: z.array(z.tuple([z.string(), z.string()])).optional()
});
export type Diplomacy = z.infer<typeof diplomacySchema>;

const talkReportSchema = z.strictObject({
  by: z.string(),
  channel: z.string(),
  id: z.union([z.string(), z.number()]),
  reason: z.string(),
  turn: z.number().int()
});
/** A report as the host reads it: a handle and the turn, and the rest only for a channel the host's own seat can read. */
const hostReportSchema = z.strictObject({
  by: z.string().optional(),
  channel: z.string().optional(),
  handle: z.string().regex(/^[0-9a-f]{32}$/u),
  id: z.string().optional(),
  reason: z.string().optional(),
  turn: z.number().int()
});

/** One seat's own talk: its channels with their messages, its mutes and its reports. Strict at the top: no log of stated intentions, no counts. */
export const chatSchema = z.strictObject({
  channels: z.array(
    z.strictObject({
      id: z.string(),
      kind: z.enum(["group", "pair", "table"]),
      members: z.array(z.string()),
      messages: z.array(
        z.strictObject({
          author: z.string(),
          body: z.unknown(),
          id: z.string(),
          kind: z.string(),
          turn: z.number().int()
        })
      ),
      next: z.number().int()
    })
  ),
  mutes: z.array(z.strictObject({ author: z.string(), by: z.string() })),
  reports: z.array(talkReportSchema)
});
export type Chat = z.infer<typeof chatSchema>;

export const gameSchema = z.strictObject({
  /** GetGame only, for a caller holding one seat. */
  chat: chatSchema.optional(),
  /** GetGame only, for the host, while a report waits. */
  chatReports: z.array(hostReportSchema).optional(),
  deadline: z.number().int().positive().optional(),
  /** GetGame only, for a caller holding one seat. */
  diplomacy: diplomacySchema.optional(),
  gameId: z.string().regex(/^g-[0-9a-f]{24}$/u),
  host: z.boolean(),
  inviteCode: z
    .string()
    .regex(/^[A-HJ-NP-Z2-9]{8}$/u)
    .optional(),
  reason: z.enum(["host", "idle", "needs-version", "too-large"]).optional(),
  scenarioId: z.string().min(1),
  seats: z.array(seatSchema).min(2),
  status: z.enum(["ENDED", "LOBBY", "PLAYING", "SETTING_UP", "STOPPED", "STUCK"]),
  timerMinutes: z.number().int().min(0),
  turnNumber: z.number().int().min(1),
  // 0 while the server sets the game up; its first save as a lobby is version 1.
  version: z.number().int().min(0)
});
export type Game = z.infer<typeof gameSchema>;

export const gameReply = z.strictObject({ game: gameSchema });
/** CreateGame answers at once, before the game is set up: its id and status, and the game as it stands. */
export const createdReply = z.strictObject({
  game: gameSchema,
  gameId: z.string().min(1),
  status: z.enum(["LOBBY", "SETTING_UP"])
});
export const unchangedReply = z.strictObject({ unchanged: z.literal(true), version: z.number().int() });
export const gamesReply = z.strictObject({ games: z.array(gameSchema), nextToken: z.string().optional() });
export const deletedReply = z.strictObject({ gameId: z.string() });

/** One order as a player sent it (the suite sends moves, recruits and the like; it reads back what it sent). */
export const orderSchema = z.looseObject({ factionId: z.string(), kind: z.string() });
export type Order = z.infer<typeof orderSchema>;

export const savedOrdersSchema = z.strictObject({
  ended: z.boolean().optional(),
  orders: z.array(orderSchema),
  revision: z.number().int().min(0),
  timedOut: z.boolean().optional()
});
export const ordersReply = z.strictObject({ orders: savedOrdersSchema.extend({ ended: z.boolean() }) });

export const unitSchema = z.looseObject({
  factionId: z.string(),
  id: z.string(),
  strength: z.number(),
  territoryId: z.string()
});
export const boardSchema = z.looseObject({
  control: z.record(z.string(), z.looseObject({ kind: z.enum(["contested", "controlled"]) })),
  turnNumber: z.number().int().min(1),
  units: z.record(z.string(), unitSchema)
});
export type Board = z.infer<typeof boardSchema>;

export const reportSchema = z.looseObject({
  outcomes: z.array(z.looseObject({ kind: z.string() })),
  submittedOrders: z.array(orderSchema),
  turnNumber: z.number().int().min(1)
});

export const currentTurnSchema = z.strictObject({
  board: boardSchema,
  clock: z.strictObject({ budgetMs: z.number(), runningSince: z.number().optional(), spentMs: z.number() }).optional(),
  orders: z.strictObject({ orders: z.array(orderSchema), revision: z.number().int().min(0) }).optional(),
  planning: z.boolean(),
  ready: z.array(z.string()),
  report: reportSchema.optional(),
  turnNumber: z.number().int().min(1)
});
export const pastTurnSchema = z.strictObject({
  outcomes: z.array(z.looseObject({ kind: z.string() })),
  report: reportSchema.optional(),
  turnNumber: z.number().int().min(1)
});
export const turnReply = z.strictObject({ turn: z.union([currentTurnSchema, pastTurnSchema]) });
export const currentTurnReply = z.strictObject({ turn: currentTurnSchema });
export const pastTurnReply = z.strictObject({ turn: pastTurnSchema });
export const turnsReply = z.strictObject({ nextToken: z.string().optional(), turns: z.array(pastTurnSchema) });

/** A refusal: always a code; `refusal` only for bad orders; `saved` only for a stale revision; `retryable` only for busy. */
export const refusalSchema = z.strictObject({
  code: z.string().min(1),
  refusal: z.looseObject({ code: z.string() }).optional(),
  retryable: z.literal(true).optional(),
  saved: z
    .strictObject({ ended: z.boolean(), orders: z.array(orderSchema), revision: z.number().int().min(0) })
    .optional()
});

/** Socket frames the server sends. */
export const socketMessage = z.discriminatedUnion("type", [
  z.strictObject({
    gameId: z.string(),
    kind: z.enum(["orders-sent", "turn-resolved", "seats", "status", "treaty", "trust", "chat"]),
    turnNumber: z.number().int(),
    type: z.literal("game-changed"),
    version: z.number().int()
  }),
  z.strictObject({
    gameId: z.string(),
    turnNumber: z.number().int(),
    type: z.literal("watching"),
    version: z.number().int()
  }),
  z.strictObject({ type: z.literal("pong") }),
  z.strictObject({ type: z.literal("refused") })
]);
export type SocketMessage = z.infer<typeof socketMessage>;

/** What a treaty action answers: the caller's own view of its diplomacy, the draft it made or named, and the version. */
export const treatyReply = z.strictObject({
  diplomacy: diplomacySchema.optional(),
  draftId: z.string().optional(),
  version: z.number().int().min(1)
});

/** What a talk action answers: the seat's own talk, the group an opening made or named, and the version. */
export const chatReply = z.strictObject({
  channel: z.string().optional(),
  chat: chatSchema,
  version: z.number().int().min(1)
});
export const clearReply = z.strictObject({ reports: z.array(hostReportSchema), version: z.number().int().min(1) });
export const adviceReply = z.strictObject({
  advice: z.array(
    z.strictObject({
      faction: z.string(),
      reasons: z.array(z.looseObject({ amount: z.number(), code: z.string() })),
      suggestions: z.array(z.looseObject({ code: z.string() })),
      verdict: z.enum(["sign", "close", "refuse"])
    })
  ),
  version: z.number().int().min(1)
});
