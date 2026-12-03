import type { Scenario } from "../../engine/types";
import { calendarLabel } from "../../presentation/calendar";
import { glyphs } from "../../presentation/glyphs";

/**
 * The turn chip's words: the turn, then when it is in the scenario's calendar ("1 · Late July
 * 1936", "3 · Spring 1806"). A scenario without a calendar names its start on turn 1 and only
 * the turn's number after it.
 */
export function turnChipLabel(scenario: Scenario, turnNumber: number): string {
  const turn = String(turnNumber);
  const when = calendarLabel(scenario, turnNumber);
  return when === "" ? turn : `${turn} ${glyphs.dot} ${when}`;
}
