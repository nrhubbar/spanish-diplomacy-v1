// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clockText, TimerChip } from "../../main/components/header/TimerChip";
import { TimerChoice } from "../../main/components/timer/TimerChoice";
import { initialGameState, resolveTurn } from "../../main/engine/resolution";
import type { TurnResolutionResult, WeatherId, WeatherZoneId } from "../../main/engine/types";
import { RegistryContext } from "../../main/hooks";
import { TurnConditions } from "../../main/screens/report/TurnConditions";
import { beginPlanning, endTurn } from "../../main/state/gameActions";
import { timeRanOut } from "../../main/state/timeout";
import {
  chooseTimer,
  clockKey,
  pauseClock,
  planningBudgetMs,
  remainingMs,
  resumeClock,
  startClock,
  timerSlice
} from "../../main/state/timerSlice";
import { emptyDraft } from "../../main/state/session";
import { createAppStore } from "../../main/state/store";
import {
  asksRefused,
  faction,
  move,
  spain,
  spainId,
  testRegistry,
  testStore,
  unit,
  withUnits,
  testGame
} from "../support/support";
import { t } from "../../main/i18n";
import "../../main/i18n/en/summary";
import "../../main/i18n/en/report";
import "../../main/i18n/en/app";

afterEach(cleanup);

function planningStore(minutes: 0 | 1 | 5 | 10, turnNumber = 2) {
  const state = {
    ...initialGameState(spain()),
    turnNumber,
    weather: {
      outcomes: { cantabrian: "rain", mediterranean: "clear", meseta: "snow", south: "mud" } as Record<
        WeatherZoneId,
        WeatherId
      >,
      roll: 15
    }
  };
  const game = {
    assignments: {
      [faction("republic")]: "local-human" as const,
      [faction("north")]: "computer" as const,
      [faction("south")]: "computer" as const
    },
    history: [],
    ready: [],
    scenarioId: spainId,
    gameId: testGame,
    state
  };
  const store = testStore({
    game: { session: { draft: emptyDraft, factionId: faction("republic"), game, phase: "planning" } },
    timer: { minutes }
  });
  return store;
}

function renderWith(store: ReturnType<typeof testStore>, element: React.JSX.Element) {
  return render(
    <Provider store={store}>
      <RegistryContext value={testRegistry()}>{element}</RegistryContext>
    </Provider>
  );
}

describe("the timer's clock", () => {
  it("doubles turn 1 and gives every turn the full time", () => {
    expect(planningBudgetMs(5, 1)).toBe(600_000);
    expect(planningBudgetMs(5, 2)).toBe(300_000);
    expect(planningBudgetMs(1, 9)).toBe(60_000);
    expect(clockText(252_000)).toBe("4:12");
    expect(clockText(9_100)).toBe("0:10");
  });

  it("pauses keeping the time left, and starts once per key", () => {
    const reduce = timerSlice.reducer;
    let state = reduce(undefined, chooseTimer(1));
    state = reduce(state, startClock({ budgetMs: 60_000, key: "a", now: 1000 }));
    expect(reduce(state, startClock({ budgetMs: 60_000, key: "a", now: 5000 }))).toBe(state);
    state = reduce(state, pauseClock({ now: 21_000 }));
    expect(state.clock?.spentMs).toBe(20_000);
    expect(reduce(state, pauseClock({ now: 30_000 }))).toBe(state);
    const clock = state.clock;
    if (clock === undefined) throw new Error("No clock.");
    expect(remainingMs(clock, 99_000)).toBe(40_000);
    state = reduce(state, resumeClock({ now: 100_000 }));
    expect(reduce(state, resumeClock({ now: 1 }))).toBe(state);
    const resumed = state.clock;
    if (resumed === undefined) throw new Error("No clock.");
    expect(remainingMs(resumed, 110_000)).toBe(30_000);
    expect(remainingMs(resumed, 500_000)).toBe(0);
  });
});

describe("the timer chip", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: 1_000_000, toFake: ["Date", "setInterval", "clearInterval"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders nothing with the timer off", () => {
    const store = planningStore(0);
    renderWith(store, <TimerChip scenario={spain()} state={initialGameState(spain())} />);
    expect(screen.queryByRole("timer")).toBeNull();
  });

  it("counts down, warns at a minute and ten seconds, and submits the planned orders when time runs out", () => {
    const store = planningStore(1);
    renderWith(store, <TimerChip scenario={spain()} state={initialGameState(spain())} />);
    expect(screen.getByRole("timer")).toHaveAccessibleName(t("app.timer.left", { time: "1:00" }));
    act(() => {
      vi.advanceTimersByTime(51_000);
    });
    expect(screen.getByRole("timer")).toHaveAccessibleName(t("app.timer.left", { time: "0:09" }));
    expect(screen.getByText(t("app.timer.warnSeconds"))).toHaveAttribute("aria-live", "polite");
    expect(store.getState().timer.clock?.warned).toEqual([10]);
    expect(store.getState().notifications.notifications).toEqual([]);
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    const session = store.getState().game.session;
    expect(session.phase).toBe("resolution");
    if (session.phase === "resolution")
      expect(session.result.outcomes).toContainEqual(
        expect.objectContaining({ factionId: "republic", kind: "time-ran-out" })
      );
  });

  it("pauses behind a cover that keeps the time left", async () => {
    vi.useRealTimers();
    const store = planningStore(5);
    renderWith(store, <TimerChip scenario={spain()} state={initialGameState(spain())} />);
    await userEvent.click(screen.getByRole("button", { name: t("app.timer.pause") }));
    expect(screen.getByRole("dialog", { name: "Paused" })).toHaveTextContent(/5:00 left to plan/);
    await userEvent.click(screen.getByRole("button", { name: "Resume" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("the setup choice and readiness", () => {
  it("offers Off, 1, 5 and 10 minutes for a game on this device", async () => {
    const store = planningStore(0);
    renderWith(store, <TimerChoice />);
    expect(
      screen
        .getAllByRole("radio")
        .map((radio) => [radio.parentElement?.textContent, (radio as HTMLInputElement).disabled])
    ).toEqual([
      ["Off", false],
      ["1 min", false],
      ["5 min", false],
      ["10 min", false]
    ]);
    await userEvent.click(screen.getByRole("radio", { name: "10 min" }));
    expect(store.getState().timer.minutes).toBe(10);
  });
});

describe("weather in the report", () => {
  it("reports the turn's conditions: time, weather and frostbite", () => {
    const state = {
      ...withUnits(spain(), [
        ["r_republic_militia-column_1", "republic", "madrid"],
        ["r_republic_militia-column_2", "republic", "madrid"]
      ]),
      weather: { outcomes: { meseta: "severe-cold" } as Record<WeatherZoneId, WeatherId>, roll: 20 }
    };
    const result: TurnResolutionResult = resolveTurn(
      spain(),
      state,
      [
        {
          factionId: faction("republic"),
          orders: [move("republic", "r_republic_militia-column_1", "madrid", "castilla-la-mancha")],
          timedOut: true
        }
      ],
      1
    );
    render(<TurnConditions result={result} scenario={spain()} />);
    expect(screen.getByText(t("report.timeRanOut", { count: 1, side: "Republican Government" }))).toBeInTheDocument();
    expect(screen.getByLabelText(t("summary.weather"))).toHaveTextContent("Meseta: Severe cold"); // wording-ok: sentence assembled from several catalog lines, scenario names or fragments of one
    expect(
      screen.getByText(/^Militia column No\. 1 lost 5 men to frostbite in Castilla-La Mancha/)
    ).toBeInTheDocument();
    expect(result.finalState.units[unit("r_republic_militia-column_1")]?.strength).toBe(95);
  });

  it("tells the reader who did not send, in their own words", () => {
    const state = withUnits(spain(), [
      ["r_republic_militia-column_1", "republic", "madrid"],
      ["r_republic_militia-column_2", "republic", "madrid"]
    ]);
    const result: TurnResolutionResult = resolveTurn(
      spain(),
      state,
      [
        {
          factionId: faction("republic"),
          orders: [move("republic", "r_republic_militia-column_1", "madrid", "castilla-la-mancha")],
          timedOut: true
        }
      ],
      1
    );
    render(<TurnConditions result={result} scenario={spain()} viewer={faction("republic")} />);
    expect(screen.getByText([t("report.lateSaved"), t("report.lateHeld", { count: 1 })].join(" "))).toBeInTheDocument();
  });
});

describe("time running out in hot-seat play", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("hands over to the next player, who gets a fresh full clock, and reports only the player who ran out", () => {
    vi.useFakeTimers({ now: 0, toFake: ["Date"] });
    const session = planningStore(5).getState().game.session;
    if (session.phase !== "planning") throw new Error("Not planning.");
    const hotSeat = testStore({
      game: {
        session: {
          draft: emptyDraft,
          factionId: faction("republic"),
          game: { ...session.game, assignments: { ...session.game.assignments, [faction("north")]: "local-human" } },
          phase: "planning"
        }
      },
      timer: { minutes: 5 }
    });
    hotSeat.dispatch(startClock({ budgetMs: planningBudgetMs(5, 2), key: clockKey(testGame, 2, "republic"), now: 0 }));
    vi.setSystemTime(300_000);
    hotSeat.dispatch(timeRanOut());
    expect(hotSeat.getState().game.session).toMatchObject({
      factionId: "north",
      fromFactionId: "republic",
      phase: "handoff"
    });
    vi.setSystemTime(500_000);
    hotSeat.dispatch(beginPlanning());
    hotSeat.dispatch(
      startClock({ budgetMs: planningBudgetMs(5, 2), key: clockKey(testGame, 2, "north"), now: 500_000 })
    );
    const clock = hotSeat.getState().timer.clock;
    if (clock === undefined) throw new Error("No clock.");
    expect(remainingMs(clock, 500_000)).toBe(300_000);
    hotSeat.dispatch(endTurn());
    const after = hotSeat.getState().game.session;
    expect(after.phase).toBe("resolution");
    if (after.phase === "resolution")
      expect(after.result.outcomes.filter((outcome) => outcome.kind === "time-ran-out")).toEqual([
        { factionId: "republic", heldUnitCount: expect.any(Number) as number, kind: "time-ran-out" }
      ]);
  });
});

describe("a host that has not ended the turn when the player's clock reaches zero", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("is asked again every two seconds, until it has", () => {
    const sent: string[] = [];
    const base = planningStore(1).getState();
    const store = createAppStore({
      client: {
        ...asksRefused,
        send: (command) => {
          if (command.kind === "game") sent.push(command.command.kind);
          else if (command.kind === "expire") sent.push("expire");
        },
        subscribe: () => () => undefined
      },
      preloadedState: { game: base.game, timer: { minutes: 1 } },
      registry: testRegistry()
    });
    renderWith(store, <TimerChip scenario={spain()} state={initialGameState(spain())} />);
    const pass = (ms: number): void => {
      for (let step = 0; step < ms / 250; step += 1)
        act(() => {
          vi.advanceTimersByTime(250);
        });
    };
    pass(60_250);
    expect(sent).toEqual(["open", "expire"]);
    pass(1000);
    expect(sent).toHaveLength(2);
    pass(4000);
    expect(sent).toEqual(["open", "expire", "expire", "expire"]);
  });
});
