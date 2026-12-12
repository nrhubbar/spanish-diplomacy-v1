import type { z } from "zod";
import { actionsIn } from "../../src/server/http/types";
import { hear, observe } from "./recorder";
import { createdReply } from "./schemas";
import type { Target } from "./target";

/**
 * The driver: one `Player` per signed-in person, with one typed call per API action. A call
 * never throws on a refusal; it returns what the server said. Every reply goes through the
 * recorder, which enforces the rules that hold for all of them (no leaks, known refusal codes).
 *
 * To add an action: add its body type and a one-line method here, and its shape to schemas.ts.
 */

export interface Reply {
  readonly action: string;
  readonly body: unknown;
  readonly ms: number;
  readonly status: number;
}

/** The refusal code in a reply, if there is one. */
export const codeOf = (reply: Reply): string | undefined => {
  const code =
    typeof reply.body === "object" && reply.body !== null ? (reply.body as { code?: unknown }).code : undefined;
  return typeof code === "string" ? code : undefined;
};

/** The reply, checked against a schema, or an error that shows the whole reply (so a failure reads on its own). */
export function expectShape<T extends z.ZodType>(reply: Reply, schema: T, status = 200): z.infer<T> {
  const shown = `${reply.action} answered HTTP ${String(reply.status)}: ${JSON.stringify(reply.body).slice(0, 600)}`;
  if (reply.status !== status) throw new Error(`Expected HTTP ${String(status)}. ${shown}`);
  const parsed = schema.safeParse(reply.body);
  if (!parsed.success)
    throw new Error(
      `The reply does not match its schema (${parsed.error.issues
        .slice(0, 4)
        .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
        .join("; ")}). ${shown}`
    );
  return parsed.data;
}

export interface Ref {
  gameId: string;
}
export interface SeatRef extends Ref {
  factionId: string;
}
export interface TurnRef extends SeatRef {
  turnNumber: number;
}
export interface SaveRef extends TurnRef {
  orders: readonly unknown[];
  revision: number;
}
export interface EndRef extends TurnRef {
  revision: number;
}

/** One call at a time per process, this far apart, so a deployed stage's throttle (10 a second) is not hit. */
let nextAt = 0;
const gate = async (gapMs: number): Promise<void> => {
  const wait = Math.max(0, nextAt - Date.now());
  nextAt = Date.now() + wait + gapMs;
  if (wait > 0) await new Promise((done) => setTimeout(done, wait));
};

export interface RawRequest {
  /** Header value; `null` sends no Authorization header at all. */
  readonly authorization?: string | null;
  readonly body?: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly method?: string;
  readonly path: string;
}

/** How many times CreateGame's wait looks at a game being set up (80 ms apart, about a minute in all). */
const setupLooks = 750;

export class Player {
  readonly label: string;
  private readonly target: Target;
  private readonly base: string;
  private readonly slot: number;

  constructor(target: Target, slot: number, label: string, base = target.baseUrl) {
    this.target = target;
    this.slot = slot;
    this.label = label;
    this.base = base;
  }

  /** The Authorization header value this person sends. */
  authorization(): Promise<string> {
    return this.target.authorization(this.slot, this.label);
  }

  /** Any request at all, for the cases a typed call cannot make (a wrong method, bad JSON, no token). */
  async raw(request: RawRequest, action = request.path.replace(/^\//u, "") || "/"): Promise<Reply> {
    const auth = request.authorization === undefined ? await this.authorization() : request.authorization;
    const headers: Record<string, string> = {
      "content-type": "application/json",
      ...request.headers,
      ...(auth === null ? {} : { authorization: auth })
    };
    for (let attempt = 0; ; attempt += 1) {
      await gate(this.target.capabilities.minGapMs);
      const started = performance.now();
      const response = await fetch(`${this.base}${request.path}`, {
        ...(request.body === undefined ? {} : { body: request.body }),
        headers,
        method: request.method ?? "POST"
      }).catch((error: unknown) => {
        // Say which call and which attempt failed to connect: a bare "fetch failed" names neither.
        throw new Error(
          `${action} (attempt ${String(attempt)}) did not reach ${this.base}: ${String((error as { cause?: unknown }).cause ?? error)}`,
          { cause: error }
        );
      });
      const text = await response.text();
      let body: unknown;
      try {
        body = text === "" ? {} : JSON.parse(text);
      } catch {
        body = { notJson: text.slice(0, 200) };
      }
      // A deployed stage may throttle; waiting is the answer, and it is not what a test is about.
      // (Ours is told by its code: a seat that made too many treaty commands is `draft-limit`, which waiting does not cure.)
      const ours = typeof body === "object" && body !== null && "code" in body;
      if (response.status === 429 && !ours && attempt < 6) {
        await new Promise((done) => setTimeout(done, 400 * (attempt + 1)));
        continue;
      }
      const reply: Reply = { action, body, ms: Math.round(performance.now() - started), status: response.status };
      observe(reply);
      hear(this.label, reply);
      return reply;
    }
  }

  /** `POST /<action>` with a JSON body, as a signed-in person. `headers`: the local test seams' (`x-dev-tag`, `x-dev-after`). */
  call(action: string, body: unknown = {}, headers: Readonly<Record<string, string>> = {}): Promise<Reply> {
    return this.raw({ body: JSON.stringify(body), headers, path: `/${action}` }, action);
  }

  // The 16 actions, in the order of the contract.
  /**
   * CreateGame, then (when it answers) GetGame until the server has set the game up: the reply is
   * the made game as `{ game }`, as GetGame gives it, so a test starts from a lobby. A refusal is
   * returned as it came. `createGameNow` is the bare call.
   */
  createGame = async (
    body: { factionId?: string; scenarioId: string; timerMinutes: number },
    seed?: string
  ): Promise<Reply> => {
    const made = await this.createGameNow(body, seed);
    if (made.status !== 200) return made;
    const { gameId } = expectShape(made, createdReply);
    return this.untilSetUp(gameId, made);
  };

  /** GetGame until the server has set the game up (or started it): that answer, as `made`'s action. */
  private async untilSetUp(gameId: string, made: Reply): Promise<Reply> {
    for (let look = 0; look < setupLooks; look += 1) {
      const seen = await this.getGame({ gameId });
      const game = (seen.body as { game?: { status?: string } }).game;
      if (seen.status !== 200 || game?.status !== "SETTING_UP") return { ...seen, action: made.action, ms: made.ms };
      await new Promise((done) => setTimeout(done, 80));
    }
    throw new Error(`Game ${gameId} was still being set up after ${String(setupLooks)} looks.`);
  }
  /**
   * `seed` (local server only, `x-dev-seed`): every die of this game, from setup on, is repeatable from it.
   * A deployed stage refuses the header, so the driver leaves it off there (`capabilities.seeds`) and the test must hold for any dice.
   */
  createGameNow = (
    body: { factionId?: string; scenarioId: string; timerMinutes: number },
    seed?: string
  ): Promise<Reply> =>
    this.call("CreateGame", body, seed === undefined || !this.target.capabilities.seeds ? {} : { "x-dev-seed": seed });
  getGame = (body: { gameId?: string; inviteCode?: string; knownVersion?: number }): Promise<Reply> =>
    this.call("GetGame", body);
  listGames = (body: { nextToken?: string } = {}): Promise<Reply> => this.call("ListGames", body);
  /** StartGame, then (when it answers that the server is starting the game) GetGame until it has: `startGameNow` is the bare call. */
  startGame = async (body: Ref): Promise<Reply> => {
    const made = await this.startGameNow(body);
    const game = (made.body as { game?: { status?: string } }).game;
    return made.status === 200 && game?.status === "SETTING_UP" ? this.untilSetUp(body.gameId, made) : made;
  };
  startGameNow = (body: Ref): Promise<Reply> => this.call("StartGame", body);
  stopGame = (body: Ref): Promise<Reply> => this.call("StopGame", body);
  deleteGame = (body: Ref): Promise<Reply> => this.call("DeleteGame", body);
  associateSeat = (body: SeatRef & { inviteCode?: string; move?: true }): Promise<Reply> =>
    this.call("AssociateSeat", body);
  readySeat = (body: Ref & { ready: boolean }): Promise<Reply> => this.call("ReadySeat", body);
  disassociateSeat = (body: SeatRef): Promise<Reply> => this.call("DisassociateSeat", body);
  startSeat = (body: TurnRef & { reopen?: boolean; revision?: number }): Promise<Reply> => this.call("StartSeat", body);
  stopSeat = (body: EndRef): Promise<Reply> => this.call("StopSeat", body);
  createOrders = (body: SaveRef): Promise<Reply> => this.call("CreateOrders", body);
  getTurn = (body: Ref & { factionId?: string; inviteCode?: string; turnNumber: number }): Promise<Reply> =>
    this.call("GetTurn", body);
  listTurns = (body: Ref & { factionId?: string; nextToken?: string }): Promise<Reply> => this.call("ListTurns", body);
  requestSeat = (body: SeatRef & { inviteCode?: string }): Promise<Reply> => this.call("RequestSeat", body);
  approveSeat = (body: SeatRef & { approve?: boolean }): Promise<Reply> => this.call("ApproveSeat", body);
  // The treaty actions: drafts, marks, agreements and cases for war (not orders, and not counted in `actionNames`).
  createDraft = (body: TurnRef & { body: unknown; requestId?: string }): Promise<Reply> =>
    this.call("CreateDraft", body);
  amendDraft = (body: TurnRef & { body: unknown; draftId: string; revision: number }): Promise<Reply> =>
    this.call("AmendDraft", body);
  markDraft = (body: TurnRef & { draftId: string; mark: string; revision: number }): Promise<Reply> =>
    this.call("MarkDraft", body);
  abandonDraft = (body: TurnRef & { draftId: string }): Promise<Reply> => this.call("AbandonDraft", body);
  endAgreement = (body: TurnRef & { agreementId: string; how: string; undo?: true }): Promise<Reply> =>
    this.call("EndAgreement", body);
  setWarCase = (body: TurnRef & { against: string; drop?: true; undo?: true }): Promise<Reply> =>
    this.call("SetWarCase", body);
  // The two push-subscription actions (not about any game, so not in `actionNames`).
  createPushSubscription = (body: { endpoint: string; keys: { auth: string; p256dh: string } }): Promise<Reply> =>
    this.call("CreatePushSubscription", body);
  deletePushSubscription = (body: { endpoint: string }): Promise<Reply> => this.call("DeletePushSubscription", body);
}

/** The 15 game actions of this API, from the server's one list; `pushActionNames` are the two that are about a device, not a game. */
export const actionNames = actionsIn("game");

/**
 * The people of one suite. Locally they are named `<run>-<suite>-<name>`, new every run, so
 * nothing from another run or suite can be in their games; on a deployed stage they are the
 * shared test users, in order, and a suite asks for no more of them than exist.
 */
export function cast(
  target: Target,
  suite: string,
  names: readonly string[],
  { fast = false, via }: { fast?: boolean; via?: "down" | "ordered" } = {}
): Player[] {
  const base =
    via === "ordered" ? target.orderedUrl : via === "down" ? target.downUrl : fast ? target.fastUrl : target.baseUrl;
  if (base === undefined) throw new Error("This target has no such server (fast clock, ordered or down).");
  return names.map((name, slot) => new Player(target, slot, `${suite}-${name}`, base));
}

export const treatyActionNames = actionsIn("treaty");
export const pushActionNames = actionsIn("push");
