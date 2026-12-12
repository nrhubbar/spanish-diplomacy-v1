import { createServe } from "../../api/serve";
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
import { getProfile, setName } from "./profile";
import { getGame, getTurn, listGames, listTurns } from "./read";
import { refuse } from "./reply";
import { fitsRules, type ParsedRequest } from "./request";
import { abandonDraft, amendDraft, createDraft, endAgreement, markDraft, setWarCase } from "./treaties";
import { actionNames, type ActionName, type Caller, type Deps, type Reply } from "./types";

export { statusOfCode } from "./reply";
export type { Caller, Deps, Reply } from "./types";
export { actionNames };

/** One action: its body has been read and validated through the model (`model/`, the generated server SDK) before it runs. */
type Handler<Action extends ActionName> = (deps: Deps, caller: Caller, body: ParsedRequest<Action>) => Promise<Reply>;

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
  SetWarCase: setWarCase,
  GetGame: getGame,
  GetProfile: getProfile,
  GetTurn: getTurn,
  ListGames: listGames,
  ListTurns: listTurns,
  MarkDraft: markDraft,
  ReadySeat: readySeat,
  RequestSeat: requestSeat,
  SetName: setName,
  StartGame: startGame,
  StartSeat: startSeat,
  StopGame: stopGame,
  StopSeat: stopSeat
};

export const isAction = (name: string): name is ActionName => Object.hasOwn(routes, name);

/** What one request carries through the generated server: who and with what, and what the action answered or threw. */
interface Call {
  readonly caller: Caller;
  readonly deps: Deps;
  reply?: Reply;
  thrown?: { readonly error: unknown };
}

/** Thrown to leave the generated server once the action has answered with a refusal (kept on the call, never serialized). */
class Refused extends Error {}

/**
 * The API's generated server (`src/api/serve.ts`) reads and validates the body by the model, then
 * runs the model's rules a validator cannot hold, then the action. A refusal's body is the server's
 * own (`refuse`), as before; a success is written by the model's output shape.
 */
let served: ReturnType<typeof createServe<Call>> | undefined;
const serve = (): ReturnType<typeof createServe<Call>> =>
  (served ??= createServe<Call>(async (action, input, call) => {
    const fields = input as Readonly<Record<string, unknown>>;
    try {
      call.reply = fitsRules(action, fields)
        ? // The generated server read `input` by this action's input shape: the one its handler takes.
          await (routes[action] as (deps: Deps, caller: Caller, body: object) => Promise<Reply>)(
            call.deps,
            call.caller,
            input
          )
        : refuse("malformed");
    } catch (error) {
      call.thrown = { error };
      throw new Refused();
    }
    if (call.reply.status !== 200) throw new Refused();
    return call.reply.body;
  }));

/** Runs the action through the generated server: a body that does not fit its input shape is `malformed`. */
async function run(action: ActionName, deps: Deps, caller: Caller, raw: unknown): Promise<Reply> {
  let json: string;
  try {
    const body = raw ?? {};
    if (typeof body !== "object" || Array.isArray(body)) return refuse("malformed");
    // A type tag is the AWS JSON protocols' way to name a shape; this API never sends one.
    if (Object.hasOwn(body, "__type")) return refuse("malformed");
    json = JSON.stringify(body);
  } catch {
    // A hostile object can throw from a getter: that is a misfit too.
    return refuse("malformed");
  }
  const call: Call = { caller, deps };
  const response = await serve()(action, json, call);
  if (call.thrown !== undefined) throw call.thrown.error;
  if (call.reply === undefined) return refuse("malformed");
  if (call.reply.status !== 200) return call.reply;
  if (response.status !== 200)
    throw new Error(`the ${action} reply does not fit the model (${String(response.status)})`);
  return { ...call.reply, body: response.body === "" ? {} : (JSON.parse(response.body) as unknown) };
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
/** What the host knows of the request, for the log line: its id, and whether it is this process's first. */
export interface RequestContext {
  readonly cold?: boolean;
  readonly requestId?: string;
}

export async function handle(
  action: string,
  deps: Deps,
  caller: Caller,
  body: unknown,
  context: RequestContext = {}
): Promise<Reply> {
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
    ...subjectOf(body, reply),
    ...(context.requestId === undefined ? {} : { requestId: context.requestId }),
    ...(context.cold === true ? { cold: true as const } : {}),
    ...(reply.detail?.retries === undefined || reply.detail.retries === 0 ? {} : { retries: reply.detail.retries }),
    ...(reply.detail?.steps === undefined ? {} : { steps: reply.detail.steps })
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
