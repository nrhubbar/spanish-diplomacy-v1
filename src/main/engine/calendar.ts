import type { CalendarRules } from "./types";

/**
 * T1: turns from the calendar's start, each a season (4 a year), a month (12) or half a month
 * (24), as the scenario's data says. Turn 1 is the start; each turn after it is the next period.
 * The date is never stored: it derives from the turn number (CT-8). Its words are presentation's
 * (`presentation/calendar.ts`).
 */

export interface TurnDate {
  /** The half of the month the turn starts in. */
  readonly half: "early" | "late";
  /** Calendar month, 1-12, the turn starts in. */
  readonly month: number;
  readonly year: number;
}

const halvesPerMonth = 2;
const monthsPerYear = 12;
const halvesPerYear = halvesPerMonth * monthsPerYear;

/** Half-months a turn lasts. */
export function halvesPerTurn(calendar: Pick<CalendarRules, "turnsPerYear">): number {
  return halvesPerYear / calendar.turnsPerYear;
}

/** When a turn starts. Turns before 1 count back from the start. */
export function turnDate(calendar: CalendarRules, turnNumber: number): TurnDate {
  const { start } = calendar;
  const startHalf = ((start.year * monthsPerYear) + (start.month - 1)) * halvesPerMonth + (start.half === "late" ? 1 : 0);
  const half = startHalf + (turnNumber - 1) * halvesPerTurn(calendar);
  const monthIndex = Math.floor(half / halvesPerMonth);
  return {
    half: half % halvesPerMonth === 0 ? "early" : "late",
    month: (monthIndex % monthsPerYear) + 1,
    year: Math.floor(monthIndex / monthsPerYear)
  };
}

/** The calendar month (1-12) a turn starts in: the weather's season reads it. */
export function monthOfTurn(calendar: CalendarRules, turnNumber: number): number {
  return turnDate(calendar, turnNumber).month;
}
