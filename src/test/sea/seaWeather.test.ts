import { describe, expect, it } from "vitest";
import { monthOfTurn } from "../../main/engine/calendar";
import { validateMoveOrder } from "../../main/engine/validation";
import { weatherIn } from "../../main/engine/weather";
import type { GameState, MoveOrder, UnitId, WeatherId, WeatherZoneId } from "../../main/engine/types";
import { seaBoard, seaWorld, side, zone } from "../support/seaFixture";

const scenario = seaWorld();
const december = 10;
const july = 1;

/** The board in a turn of the year, with the weather of the one zone every place shares. */
function weatherBoard(turnNumber: number, outcome: string): GameState {
  const state = seaBoard(scenario, [
    ["frigate-1", "blue", "harbor", "frigate"],
    ["frigate-2", "blue", "east-sea", "frigate"]
  ]);
  return {
    ...state,
    turnNumber,
    weather: { outcomes: { plains: outcome as WeatherId } as Record<WeatherZoneId, WeatherId>, roll: 20 }
  };
}

const sail = (unit: string, from: string, ...to: string[]): MoveOrder => ({
  factionId: side("blue"),
  from: zone(from),
  kind: "move",
  legs: to.map((place) => ({ kind: "sea" as const, to: zone(place) })),
  to: zone(to[to.length - 1] ?? from),
  unitId: unit as UnitId
});

const refusal = (state: GameState, order: MoveOrder): string | undefined => {
  const result = validateMoveOrder(scenario, state, order);
  return result.ok ? undefined : result.refusal.code;
};

describe("weather at sea", () => {
  it("gives a sea zone the weather of its weather zone", () => {
    expect(monthOfTurn(scenario.calendar!, december)).toBe(12);
    expect(weatherIn(scenario, weatherBoard(december, "snow"), zone("mid-sea"))?.id).toBe("snow");
    expect(weatherIn(scenario, weatherBoard(july, "clear"), zone("mid-sea"))?.id).toBe("clear");
  });

  it("closes a zone in the months its weather says, to ships sailing into it or past it", () => {
    const winter = weatherBoard(december, "snow");
    expect(refusal(winter, sail("frigate-1", "harbor", "east-sea"))).toBe("sea-closed");
    expect(refusal(winter, sail("frigate-2", "east-sea", "mid-sea"))).toBe("sea-closed");
    // The same weather out of season, or another outcome in winter, leaves the sea open.
    expect(refusal(weatherBoard(july, "snow"), sail("frigate-1", "harbor", "east-sea"))).toBeUndefined();
    expect(refusal(weatherBoard(december, "clear"), sail("frigate-1", "harbor", "east-sea"))).toBeUndefined();
  });

  it("lets a fleet already in a closed zone stay, and sail into port", () => {
    const winter = weatherBoard(december, "snow");
    expect(refusal(winter, sail("frigate-2", "east-sea", "harbor"))).toBeUndefined();
  });
});
