import type { Order } from "../engine/types";
import type { PlayerCommand } from "../game/types";
import { quiet, type Core, type Held } from "./core";
import type { Outcome } from "./transport";
import type { Viewer } from "./view";

/**
 * The player's orders on their way to the server. An edit is a draft, saved after a short quiet
 * spell (the debounce), carrying its revision. A save the line could not take is sent again a few
 * times, with growing waits, and once more whenever the line comes back; the server's "no" ends it.
 * When the page goes, or the game is dropped, every waiting draft goes at once.
 */

export type SaveCommand = Extract<PlayerCommand, { kind: "save-orders" }>;
type EndTurn = Extract<PlayerCommand, { kind: "end-turn" }>;

/** A seat's orders the player has changed and the server may not hold yet. */
export interface Draft {
  command: SaveCommand;
  dirty: boolean;
  /** Sent again after a failure of the line this many times in a row; at the limit it waits for the player. */
  failures: number;
  /** The save on its way (an older one than `command` if the player has edited since). */
  inflight?: SaveCommand;
  /** Not sent again by a look before this time (milliseconds, by the injected clock). */
  notBefore: number;
  timer?: unknown;
}

/** What one save came to. */
export type Saving =
  | { readonly kind: "saved"; readonly revision: number }
  /** The server holds orders newer than this player's last: shown, and the player told. */
  | { readonly kind: "adopted" }
  /** A newer local draft goes on top of what the server holds. */
  | { readonly kind: "superseded" }
  | { readonly kind: "failed"; readonly outcome: Extract<Outcome<unknown>, { ok: false }> };

export interface Drafts {
  /** Sends every waiting draft now, without the queue: the page is going, or the game is being dropped. */
  readonly flushAll: (current: Held, keepalive: boolean) => void;
  /** End Turn carries the newest orders: the seat's draft is dropped, so no older save is queued after it. */
  readonly forget: (current: Held, factionId: string) => void;
  /** The line is back: every waiting draft may be sent at once. */
  readonly lineBack: (current: Held) => void;
  /** Sends the waiting drafts again (the line works). */
  readonly resend: (current: Held) => void;
  /** An edit by the player: saved after the debounce. */
  readonly saveLater: (current: Held, command: SaveCommand) => void;
  /** End Turn's own save, judged as any save is. A failure of the line keeps the orders as a draft. */
  readonly saveForEndTurn: (current: Held, command: EndTurn) => Promise<Saving>;
}

/** A draft the server keeps refusing for a reason of the moment is sent again this many times, then left for the player. */
const maxResends = 5;
/** The longest wait before a draft is sent again. */
const maxBackoffMs = 60_000;

/** The same JSON whatever order its keys came in (the server stores orders as it parsed them). */
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, item: unknown) =>
    typeof item === "object" && item !== null && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)))
      : item
  );
const sameOrders = (a: readonly Order[], b: readonly Order[]): boolean => canonical(a) === canonical(b);
/** The draft has a timer running: it will be sent on its own. */
const waiting = (draft: Draft): boolean => draft.timer !== undefined;
const fresh = (command: SaveCommand): Draft => ({ command, dirty: true, failures: 0, notBefore: 0 });

export function createDrafts(core: Core, debounceMs: number, viewer: () => Viewer): Drafts {
  const { emit, held, refuse, timers, transport } = core;

  /**
   * One save of orders, judged. The server may already hold this very save (a retry whose first try landed): that is a
   * success, silently. If it holds newer orders than anything this player has sent (`newest`), they are adopted and the
   * player is told; otherwise a newer local draft will go on top.
   */
  async function sendSave(
    current: Held,
    command: SaveCommand,
    newest: () => number,
    keepalive: boolean
  ): Promise<Saving> {
    const { factionId, orders, revision, turnNumber } = command;
    const body = { factionId, gameId: current.game.gameId, orders, revision, turnNumber };
    const outcome = await transport.call("CreateOrders", body, keepalive ? { keepalive: true } : {});
    if (outcome.ok) {
      current.confirmed = Math.max(current.confirmed, outcome.value.orders.revision);
      return { kind: "saved", revision: outcome.value.orders.revision };
    }
    const { saved } = outcome;
    if (outcome.refusal.code !== "stale-revision" || saved === undefined) return { kind: "failed", outcome };
    current.confirmed = Math.max(current.confirmed, saved.revision);
    // The very save this client sent (a retry whose first try landed): done, silently.
    if (saved.revision === revision && sameOrders(saved.orders, orders)) return { kind: "saved", revision };
    // The same revision with other orders is another device's save: a real conflict, never taken for this client's own.
    const conflict = saved.revision === revision;
    if (!conflict && saved.revision <= newest()) return { kind: "superseded" };
    if (held() === current && current.view !== undefined) {
      current.view = { ...current.view, saved };
      emit({ kind: "view", view: current.view });
      refuse({ code: conflict ? "orders-changed" : "stale-revision" }, turnNumber);
    }
    return { kind: "adopted" };
  }

  /** Sends one seat's draft if it is waiting. `keepalive`: the page going or the game being dropped. */
  async function flushDraft(current: Held, key: string, keepalive = false): Promise<void> {
    const draft = current.drafts.get(key);
    // While dropping, the newest draft goes even with an older save on its way (the server orders them by revision).
    const busy = draft?.inflight !== undefined && (draft.inflight === draft.command || !keepalive);
    if (draft === undefined || !draft.dirty || busy) return;
    timers.clear(draft.timer);
    delete draft.timer;
    const { command } = draft;
    draft.inflight = command;
    const done = await sendSave(current, command, () => draft.command.revision, keepalive).finally(() => {
      if (draft.inflight === command) delete draft.inflight;
    });
    // The turn moved on while this was on its way: that draft is of no use, and nobody is told.
    const old = command.turnNumber < current.game.turnNumber;
    if (old && draft.command === command) draft.dirty = false;
    if (done.kind === "saved" || done.kind === "adopted") {
      draft.failures = 0;
      if (draft.command === command) draft.dirty = false;
    } else if (done.kind === "failed" && !old) await failed(current, key, draft, command, done.outcome);
    // A newer draft written meanwhile goes out on its own timer; one superseded here is sent now.
    if (draft.dirty && !waiting(draft) && draft.command !== command) schedule(current, key);
    if (held() === current) core.setUnsaved();
  }

  /** A save that failed: the server's "no" ends the draft; a failure of the line leaves it to be sent again, a few times. */
  async function failed(
    current: Held,
    key: string,
    draft: Draft,
    sent: SaveCommand,
    outcome: Extract<Saving, { kind: "failed" }>["outcome"]
  ): Promise<void> {
    const { code } = outcome.refusal;
    if (!quiet.has(code) && code !== "signed-out" && draft.command === sent) draft.dirty = false;
    else {
      draft.failures += 1;
      const wait = debounceMs * 2 ** draft.failures;
      draft.notBefore = core.now() + Math.min(maxBackoffMs, wait);
      // The game was dropped with this still unsent: keep trying, quietly, for a while.
      if (held() !== current && draft.failures <= maxResends)
        timers.set(() => {
          void flushDraft(current, key, true);
        }, wait);
    }
    // A failure of the line is the pill's to tell ("Not saved yet"), never an error: the save is tried again by itself.
    if (held() === current && !quiet.has(code)) await viewer().refused(outcome, sent.turnNumber);
  }

  function schedule(current: Held, key: string): void {
    const draft = current.drafts.get(key);
    if (draft === undefined) return;
    timers.clear(draft.timer);
    draft.timer = timers.set(() => {
      delete draft.timer;
      void core.enqueue(() => flushDraft(current, key));
    }, debounceMs);
  }

  const due = (draft: Draft): boolean =>
    draft.dirty &&
    draft.inflight === undefined &&
    !waiting(draft) &&
    draft.failures <= maxResends &&
    core.now() >= draft.notBefore;

  return {
    flushAll: (current, keepalive) => {
      for (const key of current.drafts.keys()) void flushDraft(current, key, keepalive);
    },
    forget: (current, factionId) => {
      const draft = current.drafts.get(factionId);
      if (draft === undefined) return;
      timers.clear(draft.timer);
      current.drafts.delete(factionId);
      core.setUnsaved();
    },
    lineBack: (current) => {
      for (const draft of current.drafts.values()) {
        draft.failures = 0;
        draft.notBefore = 0;
      }
    },
    resend: (current) => {
      for (const [key, draft] of current.drafts) if (due(draft)) void core.enqueue(() => flushDraft(current, key));
    },
    saveForEndTurn: async (current, command) => {
      const { factionId, orders, revision, turnNumber } = command;
      const asSave: SaveCommand = { factionId, kind: "save-orders", orders, revision, turnNumber };
      const kept = await sendSave(current, asSave, () => revision, false);
      // The orders are not lost: they wait to be sent again.
      if (kept.kind === "failed" && quiet.has(kept.outcome.refusal.code)) {
        current.drafts.set(factionId, fresh(asSave));
        core.setUnsaved();
      }
      return kept;
    },
    saveLater: (current, command) => {
      const key = command.factionId;
      const draft = current.drafts.get(key);
      // An edit by the player starts the count again.
      if (draft === undefined) current.drafts.set(key, fresh(command));
      else Object.assign(draft, { command, dirty: true, failures: 0, notBefore: 0 });
      schedule(current, key);
      core.setUnsaved();
    }
  };
}
