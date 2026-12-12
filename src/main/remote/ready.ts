import type { OnlineGame, OnlineResult } from "../game/client";
import type { GameId } from "../game/types";
import { quiet, type Core } from "./core";
import type { Live } from "./live";
import { toOnlineGame } from "./wire";

/**
 * A new game is set up by the server after CreateGame answers (status SETTING_UP). This waits for
 * it: the socket's `game-ready` push (or its `watching` answer) triggers a look at once, and GetGame
 * is polled meanwhile: once at once, then after `firstMs`, then twice as long each time up to `maxMs`, in case
 * the socket is down or the push is lost. It ends with the game once it is ready (or further on),
 * or a refusal: `game-stuck` when the server gave up on it, `busy` after `maxPolls` looks, and
 * `setting-up` when `stop` ended the wait first (the game closed, or another opened): nothing is
 * left running after it.
 */
export interface ReadyOptions {
  readonly firstMs?: number;
  /** Opens the socket for the game: `check` is called whenever it says the game changed. */
  readonly live: (gameId: GameId, check: () => void) => Live;
  readonly maxMs?: number;
  readonly maxPolls?: number;
}

export interface ReadyWait {
  readonly done: Promise<OnlineResult<OnlineGame>>;
  /** Ends the wait now: its socket closes, its polls stop, and `done` says `setting-up`. */
  readonly stop: () => void;
}

export function untilReady(core: Core, gameId: GameId, options: ReadyOptions): ReadyWait {
  const { firstMs = 2000, maxMs = 10_000, maxPolls = 40 } = options;
  let stop = (): void => undefined;
  const done = new Promise<OnlineResult<OnlineGame>>((settle) => {
    const state = { again: false, done: false, looking: false, polls: 0 };
    const held: { live?: Live; timer?: unknown } = {};

    const finish = (result: OnlineResult<OnlineGame>): void => {
      if (state.done) return;
      state.done = true;
      core.timers.clear(held.timer);
      held.live?.stop();
      settle(result);
    };

    /** One GetGame. A push that comes while one is out asks for one more after it. */
    async function look(): Promise<void> {
      if (state.done) return;
      if (state.looking) {
        state.again = true;
        return;
      }
      state.looking = true;
      const outcome = await core.transport.call("GetGame", { gameId });
      state.looking = false;
      if (!outcome.ok) {
        // A failure of the moment is looked past: the next poll tries again.
        if (!quiet.has(outcome.refusal.code)) finish({ ok: false, refusal: outcome.refusal });
      } else if (outcome.value.game !== undefined) {
        const game = toOnlineGame(outcome.value.game);
        if (game.status === "STUCK") finish({ ok: false, refusal: { code: "game-stuck" } });
        else if (game.status !== "SETTING_UP") finish({ ok: true, value: game });
      }
      if (state.again) {
        state.again = false;
        await look();
      }
    }

    /** The next poll, longer than the last, once the one before it has answered. */
    function schedule(): void {
      if (state.done) return;
      if (state.polls >= maxPolls) {
        finish({ ok: false, refusal: { code: "busy" } });
        return;
      }
      const wait = Math.min(maxMs, firstMs * 2 ** state.polls);
      state.polls += 1;
      held.timer = core.timers.set(() => {
        void look().then(schedule);
      }, wait);
    }

    stop = () => {
      finish({ ok: false, refusal: { code: "setting-up" } });
    };
    held.live = options.live(gameId, () => {
      void look();
    });
    // One look at once (a quick server may be done already), then the polls.
    void look().then(schedule);
  });
  return { done, stop: () => stop() };
}
