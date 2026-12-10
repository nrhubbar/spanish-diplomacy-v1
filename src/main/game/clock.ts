import type { FactionId } from "../engine/types";
import type { GameRecord, SeatClock } from "./types";

/** Every turn gets the full time again, and turn 1 gets double. */
export function planningBudgetMs(minutes: number, turnNumber: number): number {
  return minutes * 60_000 * (turnNumber === 1 ? 2 : 1);
}

/** Time left at `now`, never below zero. */
export function remainingMs(clock: SeatClock, now: number): number {
  const running = clock.runningSince === undefined ? 0 : Math.max(0, now - clock.runningSince);
  return Math.max(0, clock.budgetMs - clock.spentMs - running);
}

/**
 * How early a single-device host may take its own screen's word that time is up, for the
 * difference between the two clocks. Nobody else is waiting on that device, so no one loses time;
 * a server never uses it, so no deadline is cut short for another player.
 */
export const expiryGraceMs = 1000;

export function isSpent(clock: SeatClock | undefined, now: number, graceMs = 0): boolean {
  return clock?.runningSince !== undefined && remainingMs(clock, now) <= graceMs;
}

export function pausedClock(clock: SeatClock, now: number): SeatClock {
  if (clock.runningSince === undefined) return clock;
  return { budgetMs: clock.budgetMs, spentMs: clock.spentMs + Math.max(0, now - clock.runningSince) };
}

export function runningClock(clock: SeatClock, now: number): SeatClock {
  return clock.runningSince === undefined ? { ...clock, runningSince: now } : clock;
}

/** The human players of a game, each once. */
export function playersOf(seats: GameRecord["seats"]): readonly string[] {
  return [...new Set(Object.values(seats).flatMap((seat) => (seat.kind === "human" ? [seat.playerId] : [])))];
}

/**
 * The clocks of a turn as it opens. Between several players they run at once, so everyone has the
 * same deadline. One player's own game starts each clock when that seat is opened, and may pause.
 */
export function openingClocks(
  record: Pick<GameRecord, "seats" | "timerMinutes">,
  turnNumber: number,
  now: number
): GameRecord["clocks"] {
  if (record.timerMinutes === 0) return {};
  const together = playersOf(record.seats).length > 1;
  const clock: SeatClock = {
    budgetMs: planningBudgetMs(record.timerMinutes, turnNumber),
    spentMs: 0,
    ...(together ? { runningSince: now } : {})
  };
  return Object.fromEntries(
    (Object.entries(record.seats) as [FactionId, GameRecord["seats"][FactionId]][]).flatMap(([id, seat]) =>
      seat.kind === "human" ? [[id, clock]] : []
    )
  );
}

/** A clock's identity: the game, the turn and the planning faction. */
export function clockKey(gameId: string, turnNumber: number, factionId: string): string {
  return `${gameId}:${String(turnNumber)}:${factionId}`;
}

/** The timers an online game offers, in minutes: none, 10 and 30 minutes, 24 hours, 3 days. */
export const onlineTimerMinutes = [0, 10, 30, 1440, 4320] as const;
export type OnlineTimerMinutes = (typeof onlineTimerMinutes)[number];

export const isOnlineTimer = (minutes: number): minutes is OnlineTimerMinutes =>
  (onlineTimerMinutes as readonly number[]).includes(minutes);

/** When the turn just opened must end, or `undefined` for no timer, no human to wait for, or a finished game. */
export function turnDeadline(
  record: Pick<GameRecord, "seats" | "status" | "timerMinutes">,
  turnNumber: number,
  now: number
): number | undefined {
  if (record.status === "ended" || record.timerMinutes === 0 || playersOf(record.seats).length === 0) return undefined;
  return now + planningBudgetMs(record.timerMinutes, turnNumber);
}

/**
 * An online game's clocks all run from the moment the turn opens, whether one person holds the
 * seats or several: the server's deadline is the one truth, and what a seat's clock shows must
 * agree with it. (A device's own single-player game still starts a clock when the seat is opened.)
 */
export function runningClocks(record: Pick<GameRecord, "clocks">, now: number): GameRecord["clocks"] {
  return Object.fromEntries(
    Object.entries(record.clocks).map(([id, clock]) => [id, clock === undefined ? clock : runningClock(clock, now)])
  );
}

/**
 * When the turn being planned ends, read from the seats' running clocks: the earliest of them (online
 * they all run from the turn's opening, so they agree). `undefined` for no timer or no running clock.
 * It is how the real deadline is found again after a seat takes back its End Turn, because the
 * deadline row the last End Turn wrote ("now", for the sweep) has replaced the turn's own.
 */
export function clockDeadline(record: Pick<GameRecord, "clocks" | "timerMinutes">): number | undefined {
  if (record.timerMinutes === 0) return undefined;
  const ends = Object.values(record.clocks).flatMap((clock) =>
    clock?.runningSince === undefined ? [] : [clock.runningSince + clock.budgetMs - clock.spentMs]
  );
  return ends.length === 0 ? undefined : Math.min(...ends);
}
