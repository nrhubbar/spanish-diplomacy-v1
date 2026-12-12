// The turn's period as the scenario's calendar counts it, without the turn number.
import { describe, expect, it } from "vitest";
import { halvesPerTurn, monthOfTurn, turnDate } from "../../../main/engine/calendar";
import type { CalendarRules, Scenario, ScenarioId } from "../../../main/engine/types";
import { calendarLabel } from "../../../main/presentation/turn/calendar";
import { turnLabel } from "../../../main/presentation/turn/calendar";
import { shippedRegistry, spain, tiny } from "../../support/support";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/calendar";

const europe = (): Scenario => shippedRegistry().require("third-coalition-1805" as ScenarioId).scenario;

function withCalendar(calendar: CalendarRules): Scenario {
  return { ...spain(), calendar };
}

describe("the calendar label", () => {
  it("names half-month turns Early or Late, then the month and year", () => {
    expect(calendarLabel(spain(), 1)).toBe("Late July 1936");
    expect(calendarLabel(spain(), 2)).toBe("Early August 1936");
    expect(calendarLabel(spain(), 12)).toBe("Early January 1937");
    expect(turnLabel(spain(), 1)).toBe(
      `${t("calendar.turn", { turn: 1 })} · ${t("calendar.late", { month: t("calendar.month.7"), year: "1936" })}`
    );
  });

  it("names month turns by the month and year", () => {
    const monthly = withCalendar({ start: { month: 11, year: 1936 }, turnsPerYear: 12 });
    expect(calendarLabel(monthly, 1)).toBe("November 1936");
    expect(calendarLabel(monthly, 3)).toBe("January 1937");
    expect(halvesPerTurn({ turnsPerYear: 12 })).toBe(2);
  });

  it("names Europe 1805's half-month turns from early September", () => {
    expect(calendarLabel(europe(), 1)).toBe("Early September 1805");
    expect(calendarLabel(europe(), 2)).toBe("Late September 1805");
    expect(calendarLabel(europe(), 9)).toBe("Early January 1806");
  });

  it("names season turns by the season the turn starts in, and that month's year", () => {
    const calendar: CalendarRules = { start: { month: 9, year: 1805 }, turnsPerYear: 4 };
    const seasonal = withCalendar(calendar);
    expect(calendarLabel(seasonal, 1)).toBe("Autumn 1805");
    expect(calendarLabel(seasonal, 2)).toBe("Winter 1805");
    expect(calendarLabel(seasonal, 3)).toBe("Spring 1806");
    expect(calendarLabel(seasonal, 4)).toBe("Summer 1806");
    expect(calendarLabel(seasonal, 5)).toBe("Autumn 1806");
    expect(turnLabel(seasonal, 3)).toBe("Turn 3 · Spring 1806");
    // Each season turn's weather is read in its first month.
    expect([1, 2, 3, 4].map((turn) => monthOfTurn(calendar, turn))).toEqual([9, 12, 3, 6]);
    expect(turnDate(calendar, 0)).toEqual({ half: "early", month: 6, year: 1805 });
  });

  it("names the start alone without a calendar", () => {
    expect(calendarLabel(tiny(), 1)).toBe(tiny().snapshotLabel);
    expect(calendarLabel(tiny(), 2)).toBe("");
    expect(turnLabel(tiny(), 2)).toBe("Turn 2");
  });
});
