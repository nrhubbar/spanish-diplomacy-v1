import type { ActorKind, ChatReport, DraftBody, FactionId, Order } from "../engine/types";
import type { AskerAdvice } from "../game/advice";
import type { ClientCommand, GameClient, GameEvent, GameReference, OnlineApi, OnlineGame, OnlineRefusal, OnlineResult } from "../game/client";
import type { GameId, GameRefusal, PlayerCommand, PlayerView, TurnSeen } from "../game/types";
import type { AuthPort } from "./auth";
import "./words";
import { startLive, type Live, type LiveOptions } from "./live";
import { browserPage, type Page } from "./page";
import type { SocketFactory } from "./socket";
import { createTransport, type Outcome, type TransportOptions } from "./transport";
import { gameSchema, toOnlineGame, type ChatSeen } from "./wire";

/**
 * The `GameClient` over the API and the socket: the same port the local host fills, so the game's
 * screens play an online game without knowing it. Commands are sent and forgotten; what came of
 * them arrives as events (a new view, or why not). `online` holds what only online play needs.
 * The orders are saved by a debounced autosave that carries its revision; End Turn saves once more
 * and then stops the seat; the view after a turn resolves comes from `GetTurn`.
 */

export interface RemoteClientOptions {
  readonly auth: AuthPort;
  /** How long a burst of order changes waits before it is saved. */
  readonly debounceMs?: number;
  readonly fetch: typeof fetch;
  readonly makeSocket: SocketFactory;
  /** What the page tells us (hidden, visible, back online). The browser's by default. */
  readonly page?: Page;
  readonly pollMs?: number;
  readonly random?: () => number;
  readonly retry?: TransportOptions["retry"];
  readonly sleep?: TransportOptions["sleep"];
  readonly socketUrl?: string;
  readonly timers?: LiveOptions["timers"];
  readonly apiUrl: string;
  readonly visible?: () => boolean;
}

/** What a talk call comes to: its value, or why not (the engine's `bad-chat` reason as the local game gives it, or an online code). */
export type TalkResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly refusal: GameRefusal | OnlineRefusal };

/** The talk commands the server takes, as the local game takes them. */
export type ChatCommand = Extract<PlayerCommand, { kind: "chat-ask" | "chat-mute" | "chat-open-group" | "chat-report" | "chat-say" }>;

/** What the server answers a talk command with. */
export interface ChatSent {
  /** `chat-open-group`: the group opened, or the one that already had these members. */
  readonly channel?: string;
  /** The seat's own talk as it now reads. */
  readonly chat: ChatSeen;
}

/** One seat's talk as the server holds it now, and for the host the reports waiting. */
export interface ChatRead {
  readonly chat: ChatSeen;
  readonly reports: readonly ChatReport[];
}

export interface RemoteClient extends GameClient {
  /** Talk in the open game. Every call is for the game that is open, and asks the server: it never reads or writes a local copy. */
  readonly chat: {
    /** Reads the talk again from the server (for the one seat the player holds, or the seat the open game was opened as). Absent chat: `chat.channels` is empty. */
    /** The host takes a report off its list once read; only the host (`not-host` for anyone else). The answer is the reports still waiting. */
    readonly clearReport: (by: FactionId, channel: string, id: string) => Promise<TalkResult<readonly ChatReport[]>>;
    readonly read: (factionId?: FactionId) => Promise<TalkResult<ChatRead>>;
    /** Sends one talk command, safe to send again (a say or ask carries one request id for all its tries). On success the game's view is read again, so the board shows the talk. */
    readonly send: (command: ChatCommand) => Promise<TalkResult<ChatSent>>;
  };
  readonly diplomacy: {
    /** "What would each computer say to this draft?" (the host's own judgment, from each computer's view; nothing of any other seat). Read-only. */
    readonly advise: (asker: FactionId, body: DraftBody) => Promise<TalkResult<readonly AskerAdvice[]>>;
  };
  /** Sends what is waiting to be saved, then stops watching. */
  readonly dispose: () => void;
  readonly online: OnlineApi;
}

type SaveCommand = Extract<PlayerCommand, { kind: "save-orders" }>;

/** A seat's orders the player has changed and the server may not hold yet. */
interface Draft {
  command: SaveCommand;
  dirty: boolean;
  /** Sent again after a failure of the line this many times in a row; at the limit it waits for the player. */
  failures: number;
  /** The save on its way (an older one than `command` if the player has edited since). */
  inflight?: SaveCommand;
  /** Not sent again by a look before this time (milliseconds). */
  notBefore: number;
  timer?: ReturnType<typeof setTimeout>;
}

interface Held {
  confirmed: number;
  drafts: Map<string, Draft>;
  game: OnlineGame;
  history: readonly TurnSeen[];
  historyFor: string;
  leavePage: () => void;
  live: Live;
  opened?: FactionId;
  view?: PlayerView;
}

type Saving =
  | { readonly kind: "saved"; readonly revision: number }
  /** The server holds orders newer than this player's last: shown, and the player told. */
  | { readonly kind: "adopted" }
  /** A newer local draft goes on top of what the server holds. */
  | { readonly kind: "superseded" }
  | { readonly kind: "failed"; readonly outcome: Extract<Outcome<unknown>, { ok: false }> };

const statuses = { ENDED: "ended", LOBBY: "planning", PLAYING: "planning", STOPPED: "stopped" } as const;
/** Failures of the moment: a poll or the next message will try again, so a background look says nothing. */
const quiet = new Set(["busy", "network", "bad-response", "internal"]);
/** What a repeated call may answer when its first try had already done the thing. */
const alreadyDone: Readonly<Record<string, readonly string[]>> = { ApproveSeat: ["no-request"], RequestSeat: ["request-pending"] };
const pageLimit = 50;
/** A draft the server keeps refusing for a reason of the moment is sent again this many times, then left for the player. */
const maxResends = 5;
/** The options that were given: an absent one is left out, not passed as undefined. */
const given = <T extends object>(options: T): { [K in keyof T]?: Exclude<T[K], undefined> } => Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined)) as { [K in keyof T]?: Exclude<T[K], undefined> };
/** The draft has a timer running: it will be sent on its own. */
const waiting = (draft: Draft): boolean => draft.timer !== undefined;
/** The same JSON whatever order its keys came in (the server stores orders as it parsed them). */
const canonical = (value: unknown): string => JSON.stringify(value, (_key, item: unknown) => (typeof item === "object" && item !== null && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item));
const sameOrders = (a: readonly Order[], b: readonly Order[]): boolean => canonical(a) === canonical(b);

export function createRemoteClient(options: RemoteClientOptions): RemoteClient {
  const { auth, debounceMs = 600, makeSocket, pollMs, socketUrl } = options;
  const page = options.page ?? browserPage();
  const visible = options.visible ?? page.visible;
  const transport = createTransport({ apiUrl: options.apiUrl, auth, fetch: options.fetch, ...given({ random: options.random, retry: options.retry, sleep: options.sleep }) });
  const listeners = new Set<(event: GameEvent) => void>();
  const gameListeners = new Set<(game: OnlineGame) => void>();
  const unsavedListeners = new Set<(unsaved: boolean) => void>();
  let held: Held | undefined;
  /** Rises whenever the open game is dropped or replaced: a reply asked for under an earlier one is not used. */
  let generation = 0;
  let chain: Promise<unknown> = Promise.resolve();
  let flight: Promise<void> | undefined;
  let rerun = false;
  let rerunForce = false;
  let unsaved = false;

  const emit = (event: GameEvent): void => { for (const listener of [...listeners]) listener(event); };
  const refuse = (refusal: OnlineRefusal, turnNumber?: number): void => {
    const reason = refusal.code === "game-stopped" ? (refusal.reason ?? held?.game.reason) : undefined;
    emit({ kind: "refused", refusal: { ...refusal, online: true, ...(reason === undefined ? {} : { reason }) }, ...(turnNumber === undefined ? {} : { turnNumber }) });
  };
  /** Mutations run one after another, so End Turn never overtakes the save before it. */
  const enqueue = <T>(task: () => Promise<T>): Promise<T> => {
    const next = chain.then(task, task);
    chain = next.catch(() => undefined);
    return next;
  };
  const setUnsaved = (): void => {
    const now = held !== undefined && [...held.drafts.values()].some((draft) => draft.dirty);
    if (now === unsaved) return;
    unsaved = now;
    for (const listener of [...unsavedListeners]) listener(now);
  };

  const viewerOf = (game: OnlineGame, opened: FactionId | undefined): FactionId | undefined => {
    const mine = game.seats.filter((seat) => seat.mine).map((seat) => seat.factionId);
    return mine.length === 1 ? mine[0] : mine.find((id) => id === opened);
  };
  /** The faction named in a request: only when one person holds several seats. */
  const named = (game: OnlineGame, opened: FactionId | undefined): { factionId?: FactionId } => {
    const viewer = viewerOf(game, opened);
    return game.seats.filter((seat) => seat.mine).length > 1 && viewer !== undefined ? { factionId: viewer } : {};
  };

  async function pastTurns(current: Held, game: OnlineGame): Promise<readonly TurnSeen[]> {
    const need = game.turnNumber - 1;
    const key = `${current.opened ?? ""}/${String(viewerOf(game, current.opened))}`;
    if (current.historyFor === key && current.history.length >= need) return current.history.slice(0, need);
    const found: TurnSeen[] = [];
    let nextToken: string | undefined;
    for (let step = 0; step < pageLimit; step += 1) {
      const got = await transport.call("ListTurns", { gameId: game.gameId, ...named(game, current.opened), ...(nextToken === undefined ? {} : { nextToken }) });
      if (!got.ok) return current.history.slice(0, need);
      for (const turn of got.value.turns) found.push({ outcomes: turn.outcomes ?? [], turnNumber: turn.turnNumber });
      nextToken = got.value.nextToken;
      if (nextToken === undefined) break;
    }
    current.history = found;
    current.historyFor = key;
    return found;
  }

  const assignmentsOf = (game: OnlineGame): Record<FactionId, ActorKind> =>
    Object.fromEntries(game.seats.map((seat): [FactionId, ActorKind] => [seat.factionId, seat.holder !== "PERSON" ? "computer" : seat.mine ? "local-human" : "online-human"]));

  /** Two views that differ only by this player's own save coming back to them. */
  const echoOfOwnSave = (current: Held, next: PlayerView): boolean => {
    const before = current.view;
    if (before === undefined || next.saved === undefined || before.saved === undefined || next.saved.revision > current.confirmed || next.saved.ended !== before.saved.ended) return false;
    const plain = (view: PlayerView): string => JSON.stringify({ ...view, saved: undefined, version: 0 });
    return plain(before) === plain(next);
  };

  function notify(game: OnlineGame): void { for (const listener of [...gameListeners]) listener(game); }

  /** Takes a game as it now stands: tells the lobby, and unless it is a lobby loads the turn and tells the screens. */
  async function adopt(current: Held, game: OnlineGame, force: boolean): Promise<boolean> {
    // An older answer never replaces a newer one.
    if (game.version < current.game.version) return true;
    current.game = game;
    // Orders for a turn that is over are never sent into the next one, and the player is not told.
    for (const [key, draft] of current.drafts) {
      if (draft.command.turnNumber < game.turnNumber) { clearTimeout(draft.timer); current.drafts.delete(key); }
    }
    setUnsaved();
    notify(game);
    if (game.status === "LOBBY") { delete current.view; return true; }
    const got = await transport.call("GetTurn", { gameId: game.gameId, turnNumber: game.turnNumber, ...named(game, current.opened) });
    if (held !== current) return false;
    if (!got.ok) { if (!quiet.has(got.refusal.code)) refuse(got.refusal); return false; }
    const { turn } = got.value;
    if (turn.board === undefined) { refuse({ code: "bad-response" }); return false; }
    const history = await pastTurns(current, game);
    if (held !== current) return false;
    const viewer = viewerOf(game, current.opened);
    const view: PlayerView = {
      assignments: assignmentsOf(game),
      gameId: game.gameId,
      history,
      pausable: game.host && game.status === "PLAYING" && game.seats.filter((seat) => seat.holder === "PERSON").length === 1,
      ready: (turn.ready ?? []).map((id) => id as FactionId),
      scenarioId: game.scenarioId,
      seats: game.seats.filter((seat) => seat.mine).map((seat) => seat.factionId),
      state: turn.board,
      status: statuses[game.status],
      timerMinutes: game.timerMinutes,
      version: game.version,
      ...(turn.clock === undefined ? {} : { clock: turn.clock }),
      ...(turn.report === undefined ? {} : { report: turn.report }),
      ...(turn.orders === undefined ? {} : { saved: { ended: turn.planning !== true, orders: turn.orders.orders, revision: turn.orders.revision } }),
      ...(viewer === undefined ? {} : { viewer })
    };
    const quietly = !force && echoOfOwnSave(current, view);
    current.view = view;
    if (!quietly) emit({ kind: "view", view });
    return true;
  }

  async function lookOnce(force: boolean): Promise<void> {
    const current = held;
    if (current === undefined) return;
    const got = await transport.call("GetGame", { gameId: current.game.gameId, ...(force ? {} : { knownVersion: current.game.version }) });
    if (held !== current) return;
    if (!got.ok) { if (!quiet.has(got.refusal.code)) refuse(got.refusal); return; }
    if (!("unchanged" in got.value)) await adopt(current, toOnlineGame(got.value.game), force);
    // The line works: whatever could not be sent before goes now.
    if (held === current) resend(current);
  }

  /** One look at what changed. Concurrent asks fold into at most one more look, forced if any of them was. */
  function look(force = false): Promise<void> {
    if (flight !== undefined) { rerun = true; rerunForce ||= force; return flight; }
    flight = (async () => {
      let next: boolean | undefined = force;
      while (next !== undefined) {
        await lookOnce(next);
        next = rerun ? rerunForce : undefined;
        rerun = false;
        rerunForce = false;
      }
    })().finally(() => { flight = undefined; });
    return flight;
  }

  /** A refused command: the player is brought up to date first (so the words are read against the game), then told why. */
  async function refused<T>(outcome: Extract<Outcome<T>, { ok: false }>, turnNumber?: number): Promise<void> {
    const { code } = outcome.refusal;
    const current = held;
    if (outcome.badTreaty !== undefined) {
      // The player is brought up to date first (a changed draft is read again), then told as a local game would.
      if (current !== undefined) await look(true);
      emit({ kind: "refused", refusal: { code: "bad-treaty", refusal: outcome.badTreaty }, ...(turnNumber === undefined ? {} : { turnNumber }) });
      return;
    }
    if (outcome.badOrders !== undefined) { emit({ kind: "refused", refusal: { code: "bad-orders", refusal: outcome.badOrders }, ...(turnNumber === undefined ? {} : { turnNumber }) }); return; }
    if (current !== undefined && !quiet.has(code) && code !== "signed-out" && !(code === "stale-revision" && outcome.saved !== undefined)) await look(true);
    refuse(outcome.refusal, turnNumber);
  }

  const result = <T, U>(outcome: Outcome<T>, pick: (value: T) => U): OnlineResult<U> => (outcome.ok ? { ok: true, value: pick(outcome.value) } : { ok: false, refusal: outcome.refusal });
  const gameOf = (reply: { readonly game: Parameters<typeof toOnlineGame>[0] }): OnlineGame => toOnlineGame(reply.game);

  /** An action of the lobby: its answer is the game, which the open game takes in at once. */
  async function lobbyAction(action: "ApproveSeat" | "AssociateSeat" | "DisassociateSeat" | "RequestSeat" | "StartGame", gameId: GameId, body: object): Promise<OnlineResult<OnlineGame>> {
    let outcome = await enqueue(() => transport.call(action, { ...body, gameId }));
    // A repeat that finds its first try already done is a success: say how the game stands.
    if (!outcome.ok && outcome.retried === true && (alreadyDone[action] ?? []).includes(outcome.refusal.code)) {
      const now = await transport.call("GetGame", { gameId });
      if (now.ok && !("unchanged" in now.value)) outcome = { ok: true, value: { game: now.value.game } };
    }
    const answer = result(outcome, gameOf);
    if (answer.ok && held?.game.gameId === answer.value.gameId) await adopt(held, answer.value, true);
    return answer;
  }

  /** Drops the open game: sends what is waiting first, and leaves nothing running. */
  const stopWatching = (): void => {
    generation += 1;
    const current = held;
    if (current === undefined) return;
    flushDrafts(current, false);
    current.live.stop();
    current.leavePage();
    held = undefined;
    setUnsaved();
  };

  /**
   * One save of orders, judged. The server may already hold this very save (a retry whose first try landed): that is a
   * success, silently. If it holds newer orders than anything this player has sent (`newest`), they are adopted and the
   * player is told; otherwise a newer local draft will go on top.
   */
  async function sendSave(current: Held, command: SaveCommand, newest: () => number, keepalive: boolean): Promise<Saving> {
    const outcome = await transport.call("CreateOrders", { factionId: command.factionId, gameId: current.game.gameId, orders: command.orders, revision: command.revision, turnNumber: command.turnNumber }, keepalive ? { keepalive: true } : {});
    if (outcome.ok) {
      current.confirmed = Math.max(current.confirmed, outcome.value.orders.revision);
      return { kind: "saved", revision: outcome.value.orders.revision };
    }
    const { saved } = outcome;
    if (outcome.refusal.code === "stale-revision" && saved !== undefined) {
      current.confirmed = Math.max(current.confirmed, saved.revision);
      // The very save this client sent (a retry whose first try landed): done, silently.
      if (saved.revision === command.revision && sameOrders(saved.orders, command.orders)) return { kind: "saved", revision: saved.revision };
      // The same revision with other orders is another device's save: a real conflict, never taken for this client's own.
      const conflict = saved.revision === command.revision;
      if (!conflict && saved.revision <= newest()) return { kind: "superseded" };
      if (held === current && current.view !== undefined) {
        current.view = { ...current.view, saved };
        emit({ kind: "view", view: current.view });
        refuse({ code: conflict ? "orders-changed" : "stale-revision" }, command.turnNumber);
      }
      return { kind: "adopted" };
    }
    return { kind: "failed", outcome };
  }

  /** Sends one seat's draft if it is waiting. `silent`: a failure of the line is not told again. */
  async function flushDraft(current: Held, key: string, _silent: boolean, keepalive = false): Promise<void> {
    const draft = current.drafts.get(key);
    // `keepalive` is the page going or the game being dropped: the newest draft goes even while an older save is on its way (the server orders them by revision).
    if (draft === undefined || !draft.dirty || draft.inflight === draft.command || (draft.inflight !== undefined && !keepalive)) return;
    clearTimeout(draft.timer);
    delete draft.timer;
    const { command } = draft;
    draft.inflight = command;
    const done = await sendSave(current, command, () => draft.command.revision, keepalive).finally(() => { if (draft.inflight === command) delete draft.inflight; });
    // The turn moved on while this was on its way: that draft is of no use, and nobody is told.
    const old = command.turnNumber < current.game.turnNumber;
    if (old && draft.command === command) draft.dirty = false;
    if (done.kind === "saved" || done.kind === "adopted") {
      draft.failures = 0;
      if (draft.command === command) draft.dirty = false;
    } else if (done.kind === "failed" && !old) {
      const { code } = done.outcome.refusal;
      // A failure of the line leaves the draft to be sent again, a few times; the server's "no" ends it.
      if (!quiet.has(code) && code !== "signed-out" && draft.command === command) draft.dirty = false;
      else {
        draft.failures += 1;
        draft.notBefore = Date.now() + Math.min(60_000, debounceMs * 2 ** draft.failures);
        // The game was dropped with this still unsent: keep trying, quietly, for a while.
        if (held !== current && draft.failures <= maxResends) setTimeout(() => { void flushDraft(current, key, true, true); }, debounceMs * 2 ** draft.failures);
      }
      // A failure of the line is the pill's to tell ("Not saved yet"), never an error: the save is tried again by itself.
      if (held === current && !quiet.has(code)) await refused(done.outcome, command.turnNumber);
    }
    // A newer draft written meanwhile goes out on its own timer; one superseded here is sent now.
    if (draft.dirty && !waiting(draft) && draft.command !== command) schedule(current, key);
    if (held === current) setUnsaved();
  }

  function schedule(current: Held, key: string): void {
    const draft = current.drafts.get(key);
    if (draft === undefined) return;
    clearTimeout(draft.timer);
    draft.timer = setTimeout(() => {
      delete draft.timer;
      void enqueue(() => flushDraft(current, key, false));
    }, debounceMs);
  }

  /** Sends the waiting drafts again (the line came back). */
  function resend(current: Held): void {
    for (const [key, draft] of current.drafts) {
      if (draft.dirty && draft.inflight === undefined && !waiting(draft) && draft.failures <= maxResends && Date.now() >= draft.notBefore) void enqueue(() => flushDraft(current, key, true));
    }
  }

  /** Sends every waiting draft now, without the queue: the page is going, or the game is being dropped. */
  function flushDrafts(current: Held, keepalive: boolean): void {
    for (const key of current.drafts.keys()) void flushDraft(current, key, true, keepalive);
  }

  function saveLater(current: Held, command: SaveCommand): void {
    const key = command.factionId;
    const draft = current.drafts.get(key);
    // An edit by the player starts the count again.
    if (draft === undefined) current.drafts.set(key, { command, dirty: true, failures: 0, notBefore: 0 });
    else { draft.command = command; draft.dirty = true; draft.failures = 0; draft.notBefore = 0; }
    schedule(current, key);
    setUnsaved();
  }

  async function endTurn(current: Held, command: Extract<PlayerCommand, { kind: "end-turn" }>): Promise<void> {
    if (held !== current) return;
    const asSave: SaveCommand = { factionId: command.factionId, kind: "save-orders", orders: command.orders, revision: command.revision, turnNumber: command.turnNumber };
    const kept = await sendSave(current, asSave, () => command.revision, false);
    if (kept.kind === "failed") {
      // The orders are not lost: they wait to be sent again.
      if (quiet.has(kept.outcome.refusal.code)) { current.drafts.set(command.factionId, { command: asSave, dirty: true, failures: 0, notBefore: 0 }); setUnsaved(); }
      await refused(kept.outcome, command.turnNumber);
      return;
    }
    if (kept.kind !== "saved") return;
    const stopped = await transport.call("StopSeat", { factionId: command.factionId, gameId: current.game.gameId, revision: kept.revision, turnNumber: command.turnNumber });
    if (!stopped.ok) { await refused(stopped, command.turnNumber); return; }
    // The turn may have resolved with this stop: the view comes from the turn as it now is.
    await adopt(current, gameOf(stopped.value), true);
  }

  async function play(gameId: GameId, command: PlayerCommand): Promise<void> {
    const current = held;
    if (current?.game.gameId !== gameId) { refuse({ code: "unknown-game" }); return; }
    switch (command.kind) {
      case "save-orders":
      case "end-turn":
        // Handled when sent: the orders are drafts, and End Turn takes over from them.
        if (command.kind === "end-turn") await endTurn(current, command);
        return;
      case "open":
      case "reopen": {
        const outcome = await transport.call("StartSeat", { factionId: command.factionId, gameId, turnNumber: command.turnNumber, ...(command.kind === "reopen" ? { reopen: true, ...(command.revision === undefined ? {} : { revision: command.revision }) } : {}) });
        if (!outcome.ok) { await refused(outcome, command.turnNumber); return; }
        current.opened = command.factionId;
        await adopt(current, gameOf(outcome.value), true);
        return;
      }
      case "pause":
      case "resume": {
        const outcome = await transport.call(command.kind === "pause" ? "StopGame" : "StartGame", { gameId });
        if (!outcome.ok) { await refused(outcome, command.turnNumber); return; }
        await adopt(current, gameOf(outcome.value), true);
        return;
      }
      case "draft-treaty":
      case "mark-treaty":
      case "abandon-treaty":
      case "end-agreement":
        await treaty(current, command);
        return;
      case "chat-say":
      case "chat-ask":
      case "chat-open-group":
      case "chat-mute":
      case "chat-report":
        await talkFrom(current, command);
    }
  }

  /** A request id for one CreateDraft, made once and sent again with every retry of it: the server makes one draft per id. */
  const requestId = (): string => Array.from({ length: 4 }, () => Math.floor((options.random ?? Math.random)() * 2 ** 32).toString(36)).join("");

  /**
   * The four treaty commands, as the local game takes them, over the five treaty actions. Each is safe to send again
   * (the transport sends again only after a busy or lost reply): a create carries its request id, an amendment or
   * a mark that already landed is answered as done by the server, and an abandon whose first try landed finds the draft gone, which is success.
   * On success the game is looked at again, so the board shows the draft as the server holds it.
   */
  async function treaty(current: Held, command: Extract<PlayerCommand, { kind: "abandon-treaty" | "draft-treaty" | "end-agreement" | "mark-treaty" }>): Promise<void> {
    const seat = { factionId: command.factionId, gameId: current.game.gameId, turnNumber: command.turnNumber };
    const outcome = await (() => {
      switch (command.kind) {
        case "draft-treaty":
          return command.draftId === undefined
            ? transport.call("CreateDraft", { ...seat, body: command.body, requestId: requestId() })
            : transport.call("AmendDraft", { ...seat, body: command.body, draftId: command.draftId, revision: command.revision ?? 0 });
        case "mark-treaty":
          return transport.call("MarkDraft", { ...seat, draftId: command.draftId, mark: command.mark, revision: command.revision });
        case "abandon-treaty":
          return transport.call("AbandonDraft", { ...seat, draftId: command.draftId });
        case "end-agreement":
          return transport.call("EndAgreement", { ...seat, agreementId: command.agreementId, how: command.how, ...(command.undo === true ? { undo: true as const } : {}) });
      }
    })();
    // The first try of an abandon (or of the mark that abandons it for every party) may have landed and removed the draft: that is done.
    const done = !outcome.ok && outcome.retried === true && (command.kind === "abandon-treaty" || (command.kind === "mark-treaty" && command.mark === "abandoned")) && outcome.badTreaty?.code === "draft-unknown";
    if (!outcome.ok && !done) { await refused(outcome, command.turnNumber); return; }
    await look(true);
  }

  /** A talk command over its action. A say or an ask carries one request id for all its tries, so a lost reply posts once. */
  async function talk(current: Held, command: ChatCommand): Promise<TalkResult<ChatSent>> {
    const gameId = current.game.gameId;
    const seat = { factionId: command.factionId, gameId, turnNumber: command.turnNumber };
    const outcome = await (() => {
      switch (command.kind) {
        case "chat-say":
          return transport.call("ChatSay", { ...seat, channel: command.channel, requestId: requestId(), text: command.text, ...(command.to === undefined ? {} : { to: command.to }) });
        case "chat-ask":
          return transport.call("ChatAsk", { ...seat, channel: command.channel, intent: command.intent, requestId: requestId(), ...(command.subject === undefined ? {} : { subject: command.subject }), ...(command.to === undefined ? {} : { to: command.to }) });
        case "chat-open-group":
          return transport.call("ChatOpenGroup", { ...seat, members: command.members });
        case "chat-mute":
          return transport.call("ChatMute", { ...seat, target: command.target, ...(command.undo === true ? { undo: true as const } : {}) });
        case "chat-report":
          return transport.call("ChatReport", { ...seat, channel: command.channel, id: command.id, reason: command.reason });
      }
    })();
    if (!outcome.ok) return { ok: false, refusal: outcome.badChat === undefined ? outcome.refusal : { code: "bad-chat", refusal: outcome.badChat } };
    await look(true);
    const { channel, chat: seen } = outcome.value;
    return { ok: true, value: { chat: seen, ...(channel === undefined ? {} : { channel }) } };
  }

  /** A talk command played from a screen's `send`: a refusal comes back as an event, as every command's does. */
  async function talkFrom(current: Held, command: ChatCommand): Promise<void> {
    const result = await talk(current, command);
    if (result.ok) return;
    if (current !== held) return;
    if (result.refusal.code === "bad-chat") emit({ kind: "refused", refusal: result.refusal, turnNumber: command.turnNumber });
    else if (!quiet.has(result.refusal.code)) refuse(result.refusal as OnlineRefusal, command.turnNumber);
  }

  const send = (command: ClientCommand): void => {
    switch (command.kind) {
      case "create":
        // An online game is made in the lobby (`online.create`), not from a local game's setup.
        refuse({ code: "malformed" });
        return;
      case "game": {
        const current = held;
        if (current?.game.gameId === command.gameId && command.command.kind === "save-orders") { saveLater(current, command.command); return; }
        if (command.command.kind === "end-turn" && current?.game.gameId === command.gameId) {
          // End Turn carries the newest orders: no older save may be queued after it.
          const draft = current.drafts.get(command.command.factionId);
          if (draft !== undefined) { clearTimeout(draft.timer); current.drafts.delete(command.command.factionId); setUnsaved(); }
        }
        void enqueue(() => play(command.gameId, command.command));
        return;
      }
      case "advance":
        return;
      case "expire":
        void look();
        return;
      case "leave":
        if (held?.game.gameId === command.gameId) stopWatching();
    }
  };

  const online: OnlineApi = {
    answerSeatRequest: (gameId, factionId, approve) => lobbyAction("ApproveSeat", gameId, { approve, factionId }),
    close: stopWatching,
    create: async (input) => {
      const outcome = await transport.call("CreateGame", { scenarioId: input.scenarioId, timerMinutes: input.timerMinutes, ...given({ factionId: input.factionId }) });
      return result(outcome, gameOf);
    },
    deleteGame: async (gameId) => {
      const outcome = await transport.call("DeleteGame", { gameId });
      // A repeat that finds the game gone has done what was asked.
      const gone = !outcome.ok && outcome.retried === true && outcome.refusal.code === "unknown-game";
      if ((outcome.ok || gone) && held?.game.gameId === gameId) stopWatching();
      return gone ? { ok: true, value: gameId } : result(outcome, (value) => value.gameId as GameId);
    },
    find: async (reference: GameReference) => {
      const outcome = await transport.call("GetGame", "gameId" in reference ? { gameId: reference.gameId } : { inviteCode: reference.inviteCode });
      if (outcome.ok && "unchanged" in outcome.value) return { ok: false, refusal: { code: "bad-response" } };
      return result(outcome, (value) => gameOf(value as { game: Parameters<typeof toOnlineGame>[0] }));
    },
    hasUnsaved: () => unsaved,
    leaveSeat: (gameId, factionId) => lobbyAction("DisassociateSeat", gameId, { factionId }),
    list: async () => {
      const games: OnlineGame[] = [];
      let nextToken: string | undefined;
      for (let step = 0; step < pageLimit; step += 1) {
        const outcome = await transport.call("ListGames", nextToken === undefined ? {} : { nextToken });
        if (!outcome.ok) return { ok: false, refusal: outcome.refusal };
        // A game this version cannot read is left out rather than failing the list.
        for (const item of outcome.value.games) {
          const parsed = gameSchema.safeParse(item);
          if (parsed.success) games.push(toOnlineGame(parsed.data));
        }
        nextToken = outcome.value.nextToken;
        if (nextToken === undefined) break;
      }
      return { ok: true, value: games };
    },
    open: async (gameId) => {
      stopWatching();
      const mine = generation;
      const outcome = await transport.call("GetGame", { gameId });
      if (!outcome.ok) return { ok: false, refusal: outcome.refusal };
      if ("unchanged" in outcome.value) return { ok: false, refusal: { code: "bad-response" } };
      const game = toOnlineGame(outcome.value.game);
      // Another open (or a close) came in while this was asked: this answer is not used, and nothing is left running for it.
      if (mine !== generation) return { ok: true, value: game };
      const current: Held = {
        confirmed: 0, drafts: new Map(), game, history: [], historyFor: "", leavePage: () => undefined,
        live: startLive({
          auth, check: () => { void look(); }, gameId, held: () => held?.game.version ?? 0, makeSocket,
          ...given({ pollMs, random: options.random, timers: options.timers }), socketUrl, visible
        })
      };
      const offHidden = page.onHidden(() => { flushDrafts(current, true); });
      // The line is back: whatever waited is sent after this look, which tells us it is true.
      const offOnline = page.onOnline(() => { for (const draft of current.drafts.values()) { draft.failures = 0; draft.notBefore = 0; } void look(); });
      const offVisible = page.onVisible(() => { void look(); });
      current.leavePage = () => { offHidden(); offOnline(); offVisible(); };
      held = current;
      await adopt(current, game, true);
      return { ok: true, value: current.game };
    },
    requestSeat: (gameId, factionId, inviteCode) => lobbyAction("RequestSeat", gameId, { factionId, ...given({ inviteCode }) }),
    start: (gameId) => lobbyAction("StartGame", gameId, {}),
    subscribeGame: (listener) => { gameListeners.add(listener); return () => { gameListeners.delete(listener); }; },
    subscribeUnsaved: (listener) => { unsavedListeners.add(listener); return () => { unsavedListeners.delete(listener); }; },
    takeSeat: (gameId, factionId, inviteCode) => lobbyAction("AssociateSeat", gameId, { factionId, ...given({ inviteCode }) })
  };

  const chat: RemoteClient["chat"] = {
    clearReport: (by, channel, id) => enqueue(async (): Promise<TalkResult<readonly ChatReport[]>> => {
      const current = held;
      if (current === undefined) return { ok: false, refusal: { code: "unknown-game" } };
      const outcome = await transport.call("ChatClearReport", { by, channel, gameId: current.game.gameId, id });
      if (!outcome.ok) return { ok: false, refusal: outcome.badChat === undefined ? outcome.refusal : { code: "bad-chat", refusal: outcome.badChat } };
      await look(true);
      return { ok: true, value: outcome.value.reports };
    }),
    read: (factionId) => enqueue(async (): Promise<TalkResult<ChatRead>> => {
      const current = held;
      if (current === undefined) return { ok: false, refusal: { code: "unknown-game" } };
      const outcome = await transport.call("GetGame", { gameId: current.game.gameId, ...(factionId === undefined ? named(current.game, current.opened) : { factionId }) });
      if (!outcome.ok) return { ok: false, refusal: outcome.refusal };
      if ("unchanged" in outcome.value) return { ok: false, refusal: { code: "bad-response" } };
      const { game } = outcome.value;
      return { ok: true, value: { chat: game.chat ?? { channels: [], mutes: [], reports: [] }, reports: game.chatReports ?? [] } };
    }),
    send: (command) => enqueue(async () => {
      const current = held;
      return current === undefined ? { ok: false, refusal: { code: "unknown-game" } } : talk(current, command);
    })
  };

  const diplomacy: RemoteClient["diplomacy"] = {
    advise: (asker, body) => enqueue(async (): Promise<TalkResult<readonly AskerAdvice[]>> => {
      const current = held;
      if (current === undefined) return { ok: false, refusal: { code: "unknown-game" } };
      const outcome = await transport.call("AdviseTreaty", { body, factionId: asker, gameId: current.game.gameId, turnNumber: current.game.turnNumber });
      if (outcome.ok) return { ok: true, value: outcome.value.advice };
      return { ok: false, refusal: outcome.badTreaty === undefined ? outcome.refusal : { code: "bad-treaty", refusal: outcome.badTreaty } };
    })
  };

  return {
    chat,
    diplomacy,
    dispose: stopWatching,
    online,
    send,
    subscribe: (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }
  };
}
