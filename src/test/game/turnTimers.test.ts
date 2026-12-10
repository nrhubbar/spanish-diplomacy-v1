import { describe, expect, it } from "vitest";
import { clockDeadline, isOnlineTimer, onlineTimerMinutes, turnDeadline } from "../../main/game/clock";
import { applyCommand, resolveReady } from "../../main/game/service";
import type { Seat } from "../../main/game/types";
import { seededEntropy } from "../../sim/entropy";
import { drawEntropy } from "../../main/game/service";
import { ana, newGame, scenario } from "../server/fixtures";

const human: Seat = { kind: "human", playerId: ana };
const computer: Seat = { kind: "computer" };
const seats = (seat: Seat): never => ({ a: seat }) as never;

describe("online timers", () => {
  it("are none, 10 and 30 minutes, 24 hours and 3 days", () => {
    expect(onlineTimerMinutes).toEqual([0, 10, 30, 1440, 4320]);
    expect([0, 10, 30, 1440, 4320].every(isOnlineTimer)).toBe(true);
    expect([1, 5, 60].some(isOnlineTimer)).toBe(false);
  });

  it("give a deadline of the turn's full time, double on turn 1, and none without timer, people or game", () => {
    const base = { seats: seats(human), status: "planning", timerMinutes: 10 } as const;
    expect(turnDeadline(base, 2, 1000)).toBe(1000 + 600_000);
    expect(turnDeadline(base, 1, 1000)).toBe(1000 + 1_200_000);
    expect(turnDeadline({ ...base, timerMinutes: 0 }, 2, 1000)).toBeUndefined();
    expect(turnDeadline({ ...base, seats: seats(computer) }, 2, 1000)).toBeUndefined();
    expect(turnDeadline({ ...base, status: "ended" }, 2, 1000)).toBeUndefined();
  });
});

describe("clockDeadline", () => {
  it("is the earliest end of the running clocks, and nothing without a timer or a running clock", () => {
    const clocks = {
      a: { budgetMs: 600_000, runningSince: 1000, spentMs: 0 },
      b: { budgetMs: 300_000, runningSince: 2000, spentMs: 100_000 }
    } as never;
    expect(clockDeadline({ clocks, timerMinutes: 10 })).toBe(202_000);
    expect(clockDeadline({ clocks: { a: { budgetMs: 1, spentMs: 0 } } as never, timerMinutes: 10 })).toBeUndefined();
    expect(clockDeadline({ clocks, timerMinutes: 0 })).toBeUndefined();
  });
});

describe("resolveReady", () => {
  it("waits while anyone is planning, resolves when all have ended, and refuses an ended game", () => {
    const game = newGame({ humans: [ana] });
    const entropy = drawEntropy(seededEntropy(3));
    const waiting = resolveReady(scenario, game.record, 0, entropy);
    expect(waiting).toEqual({ ok: true, record: game.record });
    const sent = {
      ...game.record,
      orders: Object.fromEntries(
        Object.entries(game.record.orders).map(([id, saved]) => [id, { ...saved!, ended: true }])
      )
    };
    const done = resolveReady(scenario, sent, 0, entropy);
    expect(done.ok && done.record.state.turnNumber).toBe(2);
    expect(done.ok && done.record.version).toBe(sent.version + 1);
    expect(resolveReady(scenario, { ...sent, status: "stopped" }, 0, entropy)).toEqual({
      ok: false,
      refusal: { code: "game-stopped" }
    });
    expect(
      applyCommand(scenario, { ...sent, status: "stopped" }, ana, { kind: "expire", turnNumber: 1 }, 0, entropy)
    ).toEqual({ ok: false, refusal: { code: "game-stopped" } });
    expect(resolveReady(scenario, { ...sent, status: "ended" }, 0, entropy)).toEqual({
      ok: false,
      refusal: { code: "game-ended" }
    });
  });
});
