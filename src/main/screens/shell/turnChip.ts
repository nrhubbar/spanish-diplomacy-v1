import { dateLabel, turnDate } from "../../engine/calendar";
import type { Scenario } from "../../engine/types";
import { glyphs } from "../../presentation/glyphs";

/**
 * The turn chip's words: "1 · Late July 1936". A stand-in until the scenario calendar's label
 * function (workstream `r2-units`, in `presentation/`) lands; swap this body for a call to it,
 * which gives the same output. Without a calendar, turn 1 reads the snapshot date and later
 * turns only their number.
 */
export function turnChipLabel(scenario: Scenario, turnNumber: number): string {
  const turn = String(turnNumber);
  if (scenario.calendar !== undefined) return `${turn} ${glyphs.dot} ${dateLabel(turnDate(scenario.calendar, turnNumber))}`;
  return turnNumber === 1 ? `${turn} ${glyphs.dot} ${scenario.snapshotLabel}` : turn;
}
