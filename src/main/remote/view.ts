import type { ActorKind, FactionId } from "../engine/types";
import type { OnlineGame, OnlineStatus } from "../game/client";
import type { PlayerView } from "../game/types";
import { quiet, named, viewerOf, type Core, type Held } from "./core";
import { pastTurns } from "./history";
import type { Outcome } from "./transport";
import { toOnlineGame, turnOf, type EngineTurn } from "./wire";

/**
 * Taking in the game as the server holds it: the lobby is told of every change, and a game under
 * way is turned into the player's view (its turn, read as the seat the player sees it as, and the
 * turns before). A look asks the server what changed; looks asked at once fold into one.
 */

export interface Viewer {
  /** Takes a game as it now stands. `force`: the screens are told even if only this player's own save came back. False: the open game changed meanwhile. */
  readonly adopt: (current: Held, game: OnlineGame, force: boolean) => Promise<boolean>;
  /** One look at what changed. Concurrent asks fold into at most one more look, forced if any of them was. */
  readonly look: (force?: boolean) => Promise<void>;
  /** A refused command: the player is brought up to date first (so the words are read against the game), then told why. */
  readonly refused: (outcome: Extract<Outcome<unknown>, { ok: false }>, turnNumber?: number) => Promise<void>;
}

export interface ViewerParts {
  /** The lobby's listeners. */
  readonly notify: (game: OnlineGame) => void;
  /** Sends again what could not be sent (the line works). */
  readonly resend: (current: Held) => void;
}

const statuses = {
  ENDED: "ended",
  LOBBY: "planning",
  PLAYING: "planning",
  SETTING_UP: "setting-up",
  STOPPED: "stopped",
  STUCK: "stuck"
} as const satisfies Record<OnlineStatus, PlayerView["status"]>;

const assignmentsOf = (game: OnlineGame): Record<FactionId, ActorKind> =>
  Object.fromEntries(
    game.seats.map((seat): [FactionId, ActorKind] => [
      seat.factionId,
      seat.holder !== "PERSON" ? "computer" : seat.mine ? "local-human" : "online-human"
    ])
  );

/** Two views that differ only by this player's own save coming back to them. */
function echoOfOwnSave(current: Held, next: PlayerView): boolean {
  const before = current.view;
  if (
    before === undefined ||
    next.saved === undefined ||
    before.saved === undefined ||
    next.saved.revision > current.confirmed ||
    next.saved.ended !== before.saved.ended
  )
    return false;
  const plain = (view: PlayerView): string => JSON.stringify({ ...view, saved: undefined, version: 0 });
  return plain(before) === plain(next);
}

type Turn = EngineTurn;

/** The player's view of a game under way, from its turn and the turns before. */
function viewOf(
  current: Held,
  game: OnlineGame,
  turn: Turn & { readonly board: PlayerView["state"] },
  history: PlayerView["history"]
): PlayerView {
  const viewer = viewerOf(game, current.opened);
  const people = game.seats.filter((seat) => seat.holder === "PERSON").length;
  return {
    assignments: assignmentsOf(game),
    gameId: game.gameId,
    history,
    pausable: game.host && game.status === "PLAYING" && people === 1,
    ready: (turn.ready ?? []).map((id) => id as FactionId),
    scenarioId: game.scenarioId,
    seats: game.seats.filter((seat) => seat.mine).map((seat) => seat.factionId),
    state: turn.board,
    status: statuses[game.status],
    timerMinutes: game.timerMinutes,
    version: game.version,
    ...(turn.clock === undefined ? {} : { clock: turn.clock }),
    ...(turn.report === undefined ? {} : { report: turn.report }),
    ...(turn.orders === undefined
      ? {}
      : { saved: { ended: turn.planning !== true, orders: turn.orders.orders, revision: turn.orders.revision } }),
    ...(viewer === undefined ? {} : { viewer })
  };
}

export function createViewer(core: Core, parts: ViewerParts): Viewer {
  const { emit, held, refuse, transport } = core;
  let flight: Promise<void> | undefined;
  let rerun = false;
  let rerunForce = false;

  /** Orders for a turn that is over are never sent into the next one, and the player is not told. */
  function dropOldDrafts(current: Held, game: OnlineGame): void {
    for (const [key, draft] of current.drafts) {
      if (draft.command.turnNumber < game.turnNumber) {
        core.timers.clear(draft.timer);
        current.drafts.delete(key);
      }
    }
    core.setUnsaved();
  }

  async function adopt(current: Held, game: OnlineGame, force: boolean): Promise<boolean> {
    // An older answer never replaces a newer one.
    if (game.version < current.game.version) return true;
    current.game = game;
    dropOldDrafts(current, game);
    parts.notify(game);
    // A lobby has no board to show, nor a game the server is still starting.
    if (game.status === "LOBBY" || game.status === "SETTING_UP") {
      delete current.view;
      return true;
    }
    const got = await transport.call("GetTurn", {
      gameId: game.gameId,
      turnNumber: game.turnNumber,
      ...named(game, current.opened)
    });
    if (held() !== current) return false;
    if (!got.ok) {
      if (!quiet.has(got.refusal.code)) refuse(got.refusal);
      return false;
    }
    const turn = turnOf(got.value.turn);
    const { board } = turn;
    if (board === undefined) {
      refuse({ code: "bad-response" });
      return false;
    }
    const history = await pastTurns(transport, current, game);
    if (held() !== current) return false;
    const view = viewOf(current, game, { ...turn, board }, history);
    const quietly = !force && echoOfOwnSave(current, view);
    current.view = view;
    if (!quietly) emit({ kind: "view", view });
    return true;
  }

  async function lookOnce(force: boolean): Promise<void> {
    const current = held();
    if (current === undefined) return;
    const got = await transport.call("GetGame", {
      gameId: current.game.gameId,
      ...(force ? {} : { knownVersion: current.game.version })
    });
    if (held() !== current) return;
    if (!got.ok) {
      if (!quiet.has(got.refusal.code)) refuse(got.refusal);
      return;
    }
    if (got.value.game !== undefined) await adopt(current, toOnlineGame(got.value.game), force);
    // The line works: whatever could not be sent before goes now.
    if (held() === current) parts.resend(current);
  }

  function look(force = false): Promise<void> {
    if (flight !== undefined) {
      rerun = true;
      rerunForce ||= force;
      return flight;
    }
    flight = (async () => {
      let next: boolean | undefined = force;
      while (next !== undefined) {
        await lookOnce(next);
        next = rerun ? rerunForce : undefined;
        rerun = false;
        rerunForce = false;
      }
    })().finally(() => {
      flight = undefined;
    });
    return flight;
  }

  async function refused(outcome: Extract<Outcome<unknown>, { ok: false }>, turnNumber?: number): Promise<void> {
    const { code } = outcome.refusal;
    const current = held();
    const turn = turnNumber === undefined ? {} : { turnNumber };
    if (outcome.badTreaty !== undefined) {
      // A changed draft is read again first, then the player is told as a local game would.
      if (current !== undefined) await look(true);
      emit({ kind: "refused", refusal: { code: "bad-treaty", refusal: outcome.badTreaty }, ...turn });
      return;
    }
    if (outcome.badOrders !== undefined) {
      emit({ kind: "refused", refusal: { code: "bad-orders", refusal: outcome.badOrders }, ...turn });
      return;
    }
    const ownSaveCameBack = code === "stale-revision" && outcome.saved !== undefined;
    if (current !== undefined && !quiet.has(code) && code !== "signed-out" && !ownSaveCameBack) await look(true);
    refuse(outcome.refusal, turnNumber);
  }

  return { adopt, look, refused };
}
