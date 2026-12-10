import { parseRequest, type ApiAction, type ParsedRequest } from "../../main/game/api";
import { createPushSubscription, deletePushSubscription } from "../notify/actions";
import { adviseTreaty } from "./advice";
import { chatAsk, chatClearReport, chatMute, chatOpenGroup, chatReport, chatSay } from "./chat";
import { describeError } from "./error";
import {
  approveSeat,
  associateSeat,
  createGame,
  deleteGame,
  disassociateSeat,
  readySeat,
  requestSeat,
  startGame,
  stopGame
} from "./lobby";
import { createOrders, startSeat, stopSeat } from "./play";
import { getGame, getTurn, listGames, listTurns } from "./read";
import { refuse } from "./reply";
import { abandonDraft, amendDraft, createDraft, endAgreement, markDraft } from "./treaties";
import { actionNames, type ActionName, type Caller, type Deps, type Reply } from "./types";

export { statusOfCode } from "./reply";
export type { Caller, Deps, Reply } from "./types";
export { actionNames };

/** One action: its body has been parsed with the shared contract (`game/api.ts`) before it runs. */
type Handler<Action extends ActionName> = (deps: Deps, caller: Caller, body: ParsedRequest<Action>) => Promise<Reply>;

/** The server's action list and the contract's must name the same actions. Compile-time only. */
export const sameActions: [ActionName] extends [ApiAction] ? ([ApiAction] extends [ActionName] ? true : never) : never =
  true;

const routes: { readonly [Action in ActionName]: Handler<Action> } = {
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
  CreateGame: createGame,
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
  ReadySeat: readySeat,
  RequestSeat: requestSeat,
  StartGame: startGame,
  StartSeat: startSeat,
  StopGame: stopGame,
  StopSeat: stopSeat
};

export const isAction = (name: string): name is ActionName => Object.hasOwn(routes, name);

/** Parses the body with the action's schema and runs it; a body that does not fit is `malformed`. */
// The type parameter is what ties the action's parsed body to its own handler.
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters
async function run<Action extends ActionName>(
  action: Action,
  deps: Deps,
  caller: Caller,
  raw: unknown
): Promise<Reply> {
  const body = parseRequest(action, raw);
  return body === undefined ? refuse("malformed") : routes[action](deps, caller, body);
}

const plain = /^[A-Za-z0-9_-]{1,120}$/u;
const field = (body: unknown, name: string): unknown =>
  typeof body === "object" && body !== null ? (body as Record<string, unknown>)[name] : undefined;
const plainText = (value: unknown): string | undefined =>
  typeof value === "string" && plain.test(value) ? value : undefined;

/**
 * Runs one action and logs exactly one line for it. The line names the game, turn and faction the
 * request was about (read from the raw body, so a malformed call still says which game, and only
 * when they look like plain ids) and the outcome: `ok` or the refusal code. Never a token, an
 * email, a player id, orders or chat text.
 */
export async function handle(action: string, deps: Deps, caller: Caller, body: unknown): Promise<Reply> {
  const started = deps.now();
  let reply: Reply;
  try {
    reply = isAction(action) ? await run(action, deps, caller, body) : refuse("unknown-action");
  } catch (error) {
    reply = { ...refuse("internal"), error: describeError(error) };
  }
  deps.log({
    action: isAction(action) ? action : "unknown",
    durationMs: Math.max(0, deps.now() - started),
    stage: deps.stage,
    time: new Date(started).toISOString(),
    ...outcomeOf(reply),
    ...subjectOf(body, reply)
  });
  return { body: reply.body, status: reply.status };
}

/** The outcome fields of the log line: `ok` or the code, a talk refusal's reason (the engine's code, never what was said), and a hidden error. */
function outcomeOf(reply: Reply): { outcome: string; reason?: string; error?: string } {
  const code = field(reply.body, "code");
  const reason = code === "bad-chat" ? plainText(field(field(reply.body, "refusal"), "code")) : undefined;
  return {
    outcome: typeof code === "string" ? code : "ok",
    ...(reason === undefined ? {} : { reason }),
    ...(reply.error === undefined ? {} : { error: reply.error })
  };
}

/** What the request was about: the game (or the one it made), the faction and the turn. */
function subjectOf(body: unknown, reply: Reply): { faction?: string; gameId?: string; turn?: number } {
  const gameId = plainText(field(body, "gameId")) ?? plainText(field(field(reply.body, "game"), "gameId"));
  const faction = plainText(field(body, "factionId"));
  const turn = field(body, "turnNumber");
  return {
    ...(gameId === undefined ? {} : { gameId }),
    ...(faction === undefined ? {} : { faction }),
    ...(typeof turn === "number" && Number.isSafeInteger(turn) ? { turn } : {})
  };
}
