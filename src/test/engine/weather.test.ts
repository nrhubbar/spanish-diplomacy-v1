import { describe, expect, it } from "vitest";
import { turnDate } from "../../main/engine/calendar";
import { hookedAllowanceDelta, hookedCanDigIn, hookedCombatModifiers, hookedGrounded } from "../../main/engine/hooks";
import { initialGameState, resolveTurn } from "../../main/engine/resolution";
import { isBattle } from "../../main/presentation/battle/grades";
import type {
  BuildingId,
  GameState,
  Scenario,
  SubTerritoryId,
  WeatherId,
  WeatherState,
  WeatherZoneId
} from "../../main/engine/types";
import { beforePlanning, forecast, isSeaRouteClosed, rollWeather, weatherIn } from "../../main/engine/weather";
import { modifierName } from "../../main/presentation/battle/odds";
import { turnLabel } from "../../main/presentation/turn/calendar";
import { createGame, rollsFrom } from "../../main/game/service";
import { seededEntropy } from "../../sim/entropy";
import { playerView } from "../../main/game/projection";
import { faction, move, spain, territory, tiny, unit, withUnits, testGame, testPlayer } from "../support/support";
import { unfortified } from "../support/pinned";
import { t } from "../../main/i18n";
import "../../main/i18n/en/report";
import "../../main/i18n/en/calendar";

const zones = ["cantabrian", "meseta", "mediterranean", "south"] as const;

function weatherOf(outcomes: Partial<Record<(typeof zones)[number], string>>): WeatherState {
  return { outcomes: outcomes as Readonly<Record<string, string>> as Record<WeatherZoneId, WeatherId>, roll: 10 };
}

function withWeather(
  state: GameState,
  outcomes: Partial<Record<(typeof zones)[number], string>>,
  turnNumber = state.turnNumber
): GameState {
  return { ...state, turnNumber, weather: weatherOf(outcomes) };
}

describe("the calendar", () => {
  const calendar = { start: { half: "late", month: 7, year: 1936 }, turnsPerYear: 24 } as const;

  it("starts in Late July 1936 and moves by half-months", () => {
    expect(turnDate(calendar, 1)).toEqual({ half: "late", month: 7, year: 1936 });
    expect(turnDate(calendar, 2)).toEqual({ half: "early", month: 8, year: 1936 });
    expect(turnDate(calendar, 7)).toEqual({ half: "late", month: 10, year: 1936 });
    expect(turnDate(calendar, 12)).toEqual({ half: "early", month: 1, year: 1937 });
    expect(turnDate(calendar, 25)).toEqual({ half: "late", month: 7, year: 1937 });
  });

  it("puts the date in every turn label of a scenario with a calendar", () => {
    expect(turnLabel(spain(), 7)).toBe(
      `${t("calendar.turn", { turn: 7 })} · ${t("calendar.late", { month: t("calendar.month.10"), year: "1936" })}`
    );
    expect(turnLabel(spain(), 1)).toBe(
      `${t("calendar.turn", { turn: 1 })} · ${t("calendar.late", { month: t("calendar.month.7"), year: "1936" })}`
    );
    expect(turnLabel(tiny(), 2)).toBe("Turn 2");
  });
});

describe("the weather roll", () => {
  it("is one seeded d20 a turn, the same wherever it is computed", () => {
    const a = rollWeather(spain(), 42, 5);
    expect(a).toEqual(rollWeather(spain(), 42, 5));
    expect(a?.roll).toBeGreaterThanOrEqual(1);
    expect(a?.roll).toBeLessThanOrEqual(20);
    expect(Object.keys(a?.outcomes ?? {}).sort()).toEqual([...zones].sort());
    const rolls = new Set(Array.from({ length: 60 }, (_, seed) => rollWeather(spain(), seed, 5)?.roll));
    expect(rolls.size).toBeGreaterThan(10);
  });

  it("reads one roll against every zone's table, best to worst", () => {
    // Winter (turn 12, January): a 20 is the worst row everywhere, a 1 the best.
    for (let seed = 0; seed < 200; seed += 1) {
      const weather = rollWeather(spain(), seed, 12);
      if (weather?.roll === 20)
        expect(weather.outcomes).toEqual({
          cantabrian: "severe-cold",
          mediterranean: "snow",
          meseta: "severe-cold",
          south: "mud"
        });
      if (weather?.roll === 1) expect(Object.values(weather.outcomes)).toEqual(["clear", "clear", "clear", "clear"]);
    }
  });

  it("has no weather without the module", () => {
    expect(rollWeather(tiny(), 1, 1)).toBeUndefined();
    const state = initialGameState(tiny());
    expect(beforePlanning(tiny(), state, 1)).toBe(state);
  });

  it("is in the state before planning, idempotently (step 0)", () => {
    const start = initialGameState(spain());
    const ready = beforePlanning(spain(), start, 7);
    expect(ready.weather).toEqual(rollWeather(spain(), 7, 1));
    expect(beforePlanning(spain(), ready, 7)).toBe(ready);
    const game = createGame(
      spain(),
      {
        gameId: testGame,
        scenarioVersion: "test",
        seats: {
          [faction("republic")]: { kind: "human", playerId: testPlayer },
          [faction("north")]: { kind: "computer" },
          [faction("south")]: { kind: "computer" }
        },
        timerMinutes: 0
      },
      0,
      seededEntropy(7)()
    );
    expect(game.status).toBe("planning");
    // The turn's weather is rolled from the bytes recorded for the turn's opening.
    expect(game.state.weather).toEqual(beforePlanning(spain(), start, rollsFrom(game.planningEntropy)).weather);
    expect(playerView(spain(), game, testPlayer).state.weather).toEqual(game.state.weather);
  });

  it("forecasts a turn from its season's table, most likely first", () => {
    const summer = forecast(spain(), "meseta" as WeatherZoneId, 1);
    expect(summer.map((entry) => [entry.outcome.id, entry.chance])).toEqual([
      ["clear", 0.5],
      ["hot", 0.5]
    ]);
    const winter = forecast(spain(), "cantabrian" as WeatherZoneId, 12);
    expect(winter.reduce((sum, entry) => sum + entry.chance, 0)).toBeCloseTo(1);
    expect(winter[0]?.outcome.id).toBe("rain");
    expect(forecast(tiny(), "meseta" as WeatherZoneId, 1)).toEqual([]);
  });

  it("records the turn's weather in the report", () => {
    const state = withWeather(initialGameState(spain()), {
      cantabrian: "rain",
      mediterranean: "clear",
      meseta: "clear",
      south: "hot"
    });
    const result = resolveTurn(spain(), state, [], 3);
    expect(result.outcomes).toContainEqual({ kind: "weather-rolled", turnNumber: 1, weather: state.weather });
  });
});

describe("the weather's effects", () => {
  const madrid = territory("madrid");
  const base = () =>
    withUnits(spain(), [
      ["r1", "republic", "madrid"],
      ["n1", "north", "castilla-y-leon"]
    ]);

  it("puts the soft attack modifier on battles", () => {
    const context = (scenario: Scenario, state: GameState) => ({
      attackerFactionId: faction("north"),
      defenderFactionIds: [faction("republic")],
      diggingIn: false,
      scenario,
      state,
      territoryId: madrid
    });
    const severe = withWeather(unfortified(base()), { meseta: "severe-cold" });
    expect(hookedCombatModifiers(context(spain(), severe))).toEqual([
      { kind: "weather", roll: -6, weatherId: "severe-cold" }
    ]);
    expect(hookedCombatModifiers(context(spain(), withWeather(unfortified(base()), { meseta: "mud" })))).toEqual([
      { kind: "weather", roll: -3, weatherId: "mud" }
    ]);
    expect(hookedCombatModifiers(context(spain(), withWeather(unfortified(base()), { meseta: "rain" })))).toEqual([]);
    expect(hookedCombatModifiers(context(spain(), unfortified(base())))).toEqual([]);
  });

  it("stops digging in during Snow and Severe cold", () => {
    const at = (state: GameState) =>
      hookedCanDigIn({ factionId: faction("republic"), scenario: spain(), state, territoryId: madrid });
    expect(at(withWeather(unfortified(base()), { meseta: "snow" }))).toBe(false);
    expect(at(withWeather(unfortified(base()), { meseta: "severe-cold" }))).toBe(false);
    expect(at(withWeather(unfortified(base()), { meseta: "mud" }))).toBe(true);
    expect(at(base())).toBe(true);
  });

  it("takes a move off the allowance in Mud and Snow", () => {
    const delta = (state: GameState) =>
      hookedAllowanceDelta({
        factionId: faction("republic"),
        from: madrid,
        scenario: spain(),
        state,
        unitIds: [unit("r1")]
      });
    expect(delta(withWeather(unfortified(base()), { meseta: "mud" }))).toBe(-1);
    expect(delta(withWeather(unfortified(base()), { meseta: "snow" }))).toBe(-1);
    expect(delta(withWeather(unfortified(base()), { meseta: "severe-cold" }))).toBe(0);
  });

  it("grounds aircraft in Rain, Mud and Snow unless their airfield is paved", () => {
    const muddy = withWeather(unfortified(base()), { meseta: "mud" });
    const grounded = (state: GameState) =>
      hookedGrounded({ scenario: spain(), state, territoryId: madrid, unitId: unit("r1") });
    expect(grounded(muddy)).toBe(true);
    expect(grounded(withWeather(unfortified(base()), { meseta: "rain" }))).toBe(true);
    expect(grounded(withWeather(unfortified(base()), { meseta: "snow" }))).toBe(true);
    expect(grounded(withWeather(unfortified(base()), { meseta: "clear" }))).toBe(false);
    const site = "madrid" as SubTerritoryId;
    const current = muddy.subTerritories[site];
    if (current === undefined) throw new Error("Madrid has no sub-territory state.");
    const paved = {
      ...muddy,
      subTerritories: {
        ...muddy.subTerritories,
        [site]: { ...current, buildings: [...current.buildings, "paved-airfield" as BuildingId] }
      }
    };
    expect(grounded(paved)).toBe(current.holder !== faction("republic"));
  });

  it("closes the sea when a coastal zone touching it has Rain in December to February", () => {
    const january = withWeather(unfortified(base()), { mediterranean: "rain", south: "clear" }, 12);
    expect(isSeaRouteClosed(spain(), january, territory("catalunya"), territory("islas-baleares"))).toBe(true);
    expect(isSeaRouteClosed(spain(), january, territory("andalucia"), territory("ceuta"))).toBe(false);
    expect(
      isSeaRouteClosed(
        spain(),
        withWeather(unfortified(base()), { mediterranean: "rain" }, 7),
        territory("catalunya"),
        territory("islas-baleares")
      )
    ).toBe(false);
    expect(isSeaRouteClosed(spain(), january, territory("madrid"), territory("castilla-la-mancha"))).toBe(false);
  });

  it("costs units that move in Severe cold 5 percent of their men", () => {
    const state = withWeather(unfortified(base()), { meseta: "severe-cold" });
    const result = resolveTurn(
      spain(),
      state,
      [{ factionId: faction("republic"), orders: [move("republic", "r1", "madrid", "castilla-la-mancha")] }],
      1
    );
    expect(result.outcomes).toContainEqual({
      factionId: "republic",
      kind: "frostbite",
      men: 5,
      territoryId: "castilla-la-mancha",
      unitId: "r1"
    });
    expect(result.finalState.units[unit("r1")]?.strength).toBe(95);
    expect(result.finalState.units[unit("n1")]?.strength).toBe(100);
    expect(weatherIn(spain(), state, madrid)?.name).toBe("Severe cold");
  });

  it("costs a unit that withdraws in Severe cold too, read where it ends up", () => {
    const start = initialGameState(spain());
    const militia = unit("rep-asturian-militia");
    const state = withWeather(start, { cantabrian: "severe-cold" });
    const order = {
      factionId: faction("republic"),
      from: territory("asturias"),
      kind: "withdraw",
      to: territory("cantabria"),
      unitId: militia
    } as const;
    const result = resolveTurn(spain(), state, [{ factionId: faction("republic"), orders: [order] }], 1);
    const withdrew = result.outcomes.find((outcome) => outcome.kind === "withdrew");
    expect(withdrew).toBeDefined();
    const before = start.units[militia]!.strength;
    expect(result.outcomes).toContainEqual({
      factionId: "republic",
      kind: "frostbite",
      men: Math.round(before * 0.05),
      territoryId: result.finalState.units[militia]!.territoryId,
      unitId: militia
    });
  });
});

describe("time running out", () => {
  it("reports whose time ran out and how many units held", () => {
    const state = withUnits(spain(), [
      ["r1", "republic", "madrid"],
      ["r2", "republic", "madrid"],
      ["r3", "republic", "madrid"]
    ]);
    const result = resolveTurn(
      spain(),
      state,
      [
        {
          factionId: faction("republic"),
          orders: [move("republic", "r1", "madrid", "castilla-la-mancha")],
          timedOut: true
        }
      ],
      1
    );
    expect(result.outcomes).toContainEqual({ factionId: "republic", heldUnitCount: 2, kind: "time-ran-out" });
    const tinyResult = resolveTurn(
      tiny(),
      initialGameState(tiny()),
      [{ factionId: faction("red"), orders: [], timedOut: true }],
      1
    );
    expect(tinyResult.outcomes.filter((outcome) => outcome.kind === "time-ran-out")).toHaveLength(1);
  });
});

describe("time running out, said to the reader", () => {
  it("tells the player who did not send what stood in their place, and the others who did not send", async () => {
    const { describeTimeRanOutFor } = await import("../../main/presentation/report/system/weather");
    const outcome = { factionId: faction("republic"), heldUnitCount: 2, kind: "time-ran-out" } as const;
    expect(describeTimeRanOutFor(spain(), outcome, faction("republic"), 3)).toBe(
      [t("report.lateSaved"), t("report.lateHeld", { count: 2 })].join(" ")
    );
    expect(describeTimeRanOutFor(spain(), { ...outcome, heldUnitCount: 0 }, faction("republic"), 0)).toBe(
      t("report.lateNoneSaved")
    );
    expect(describeTimeRanOutFor(spain(), { ...outcome, heldUnitCount: 1 }, faction("north"), 0)).toBe(
      [t("report.lateOther", { side: "Republican Government" }), t("report.lateHeld", { count: 1 })].join(" ")
    );
  });
});

describe("the weather modifier in the odds and battle text", () => {
  it("names the weather and its roll change on battle cards", () => {
    const state = withWeather(initialGameState(spain()), { meseta: "mud" });
    const attackers = Object.values(state.units).filter(
      (candidate) => candidate.factionId === faction("north") && candidate.territoryId === territory("castilla-y-leon")
    );
    const orders = attackers.map((candidate) => move("north", candidate.id, "castilla-y-leon", "madrid"));
    const result = resolveTurn(spain(), state, [{ factionId: faction("north"), orders }], 1);
    const battle = result.outcomes.filter(isBattle)[0];
    expect(battle?.modifiers).toContainEqual({ kind: "weather", roll: -3, weatherId: "mud" });
    expect(modifierName({ kind: "weather", roll: -6, weatherId: "severe-cold" as WeatherId })).toBe("Severe cold");
  });
});
