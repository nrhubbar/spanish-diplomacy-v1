import { adviseTreaty } from "./advice";
import { approveSeat, associateSeat, createGameAction, createOrders, deleteGame, disassociateSeat, getGame, getTurn, listGames, listTurns, refuse, requestSeat, startGame, startSeat, stopGame, stopSeat } from "./actions";
import { chatAsk, chatClearReport, chatMute, chatOpenGroup, chatReport, chatSay } from "./chat";
import { abandonDraft, amendDraft, createDraft, endAgreement, markDraft } from "./treaties";
import { createPushSubscription, deletePushSubscription } from "../notify/actions";
import { describeError } from "./error";
import { actionNames, type ActionName, type Caller, type Deps, type Reply } from "./types";

export { statusOfCode } from "./actions";
export type { Caller, Deps, Reply } from "./types";
export { actionNames };

const table: Readonly<Record<ActionName, (deps: Deps, caller: Caller, body: unknown) => Promise<Reply>>> = {
  AbandonDraft: abandonDraft,
  AdviseTreaty: adviseTreaty,
  AmendDraft: amendDraft,
  ApproveSeat: approveSeat,
  AssociateSeat: associateSeat,
  ChatAsk: chatAsk,
  ChatClearReport: chatClearReport,
  ChatMute: chatMute,
  ChatOpenGroup: chatOpenGroup,
  ChatReport: chatReport,
  ChatSay: chatSay,
  CreateDraft: createDraft,
  CreateGame: createGameAction,
  CreateOrders: createOrders,
  CreatePushSubscription: createPushSubscription,
  DeleteGame: deleteGame,
  DeletePushSubscription: deletePushSubscription,
  DisassociateSeat: disassociateSeat,
  EndAgreement: endAgreement,
  GetGame: getGame,
  GetTurn: getTurn,
  ListGames: listGames,
  ListTurns: listTurns,
  MarkDraft: markDraft,
  RequestSeat: requestSeat,
  StartGame: startGame,
  StartSeat: startSeat,
  StopGame: stopGame,
  StopSeat: stopSeat
};

export const isAction = (name: string): name is ActionName => Object.hasOwn(table, name);

const plain = /^[A-Za-z0-9_-]{1,120}$/u;
const field = (body: unknown, name: string): unknown => (typeof body === "object" && body !== null ? (body as Record<string, unknown>)[name] : undefined);

/**
 * Runs one action and logs exactly one line for it. The line names the game, turn and faction the
 * request was about (only when they look like plain ids) and the outcome: `ok` or the refusal
 * code. Never a token, an email, a player id, orders or chat text.
 */
export async function handle(action: string, deps: Deps, caller: Caller, body: unknown): Promise<Reply> {
  const started = deps.now();
  let reply: Reply;
  if (!isAction(action)) reply = refuse("unknown-action");
  else {
    try {
      reply = await table[action](deps, caller, body);
    } catch (error) {
      reply = { ...refuse("internal"), error: describeError(error) };
    }
  }
  const code = field(reply.body, "code");
  const created = field(field(reply.body, "game"), "gameId");
  // A talk refusal's reason (the engine's code, never a word of what was said).
  const reason = code === "bad-chat" ? field(field(reply.body, "refusal"), "code") : undefined;
  const gameId = [field(body, "gameId"), created].find((value): value is string => typeof value === "string" && plain.test(value));
  const faction = field(body, "factionId");
  const turn = field(body, "turnNumber");
  deps.log({
    action: isAction(action) ? action : "unknown",
    durationMs: Math.max(0, deps.now() - started),
    outcome: typeof code === "string" ? code : "ok",
    ...(reply.error === undefined ? {} : { error: reply.error }),
    ...(typeof reason === "string" && plain.test(reason) ? { reason } : {}),
    stage: deps.stage,
    time: new Date(started).toISOString(),
    ...(gameId === undefined ? {} : { gameId }),
    ...(typeof faction === "string" && plain.test(faction) ? { faction } : {}),
    ...(typeof turn === "number" && Number.isSafeInteger(turn) ? { turn } : {})
  });
  return { body: reply.body, status: reply.status };
}
