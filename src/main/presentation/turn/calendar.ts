import { turnDate } from "../../engine/calendar";
import type { Scenario } from "../../engine/types";
import { type MessageKey, t } from "../../i18n";
import { glyphs } from "../words/glyphs";
import "../../i18n/en/calendar";

/**
 * When a turn is, in the scenario calendar's own terms and without the turn number: "Late
 * July 1936" for half-month turns, "July 1936" for month turns, "Autumn 1936" for season turns.
 * A season is named by the month the turn starts in (December to February is winter), and the
 * year is that month's. A scenario without a calendar names its start, and nothing after it.
 */
export function calendarLabel(scenario: Scenario, turnNumber: number): string {
  const { calendar } = scenario;
  if (calendar === undefined) return turnNumber === 1 ? scenario.snapshotLabel : "";
  const date = turnDate(calendar, turnNumber);
  const year = String(date.year);
  const month = t(monthKeys[date.month - 1] ?? "calendar.month.1");
  switch (calendar.turnsPerYear) {
    case 24:
      return t(date.half === "early" ? "calendar.early" : "calendar.late", { month, year });
    case 12:
      return t("calendar.month", { month, year });
    case 4:
      return t("calendar.season", { season: t(seasonKeys[date.month - 1] ?? "calendar.season.winter"), year });
  }
}

/** Each month's name, January first. */
const monthKeys: readonly MessageKey[] = [
  "calendar.month.1",
  "calendar.month.2",
  "calendar.month.3",
  "calendar.month.4",
  "calendar.month.5",
  "calendar.month.6",
  "calendar.month.7",
  "calendar.month.8",
  "calendar.month.9",
  "calendar.month.10",
  "calendar.month.11",
  "calendar.month.12"
];

/** The season each month of the year falls in, January first. */
const seasonKeys: readonly MessageKey[] = [
  "calendar.season.winter",
  "calendar.season.winter",
  "calendar.season.spring",
  "calendar.season.spring",
  "calendar.season.spring",
  "calendar.season.summer",
  "calendar.season.summer",
  "calendar.season.summer",
  "calendar.season.autumn",
  "calendar.season.autumn",
  "calendar.season.autumn",
  "calendar.season.winter"
];

/**
 * "Turn 7 · Late October 1936" wherever the turn is shown, when the scenario has a
 * calendar. Without one, the snapshot date describes the start only. Kept apart from
 * `text.ts` so the screens in the initial chunk (the handoff) do not pull the report text and
 * flavor lines in with it.
 */
export function turnLabel(scenario: Scenario, turnNumber: number): string {
  const turn = t("calendar.turn", { turn: turnNumber });
  const when = calendarLabel(scenario, turnNumber);
  return when === "" ? turn : `${turn} ${glyphs.dot} ${when}`;
}
