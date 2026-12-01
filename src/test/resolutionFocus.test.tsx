import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../main/app";
import { initialGameState } from "../main/engine/resolution";
import type { GameState, TurnOutcome } from "../main/engine/types";
import { victoryProgress } from "../main/engine/victory";
import type { TurnReport } from "../main/game/types";
import { RegistryContext } from "../main/hooks";
import { groupBattles } from "../main/presentation/battle";
import { battleKeysAt, eventsBySideAt, revealInPane } from "../main/screens/report/focus";
import type { Session } from "../main/state/session";
import { roadMeeting, spainShowcaseOutcomes } from "./battleFixtures";
import { faction, spain, spainId, territory, testRegistry, testStore, testGame } from "./support";

function session(outcomes: readonly TurnOutcome[], phase: "game-over" | "resolution" = "resolution"): Session {
  const scenario = spain();
  const state: GameState = initialGameState(scenario);
  const result: TurnReport = {
    subTerritoryChanges: [],
    cityChanges: [],
    controlChanges: [{ after: { factionId: faction("south"), kind: "controlled" }, before: { factionId: faction("republic"), kind: "controlled" }, territoryId: territory("aragon") }],
    finalState: state,
    outcomes,
    progress: victoryProgress(scenario, state),
    submittedOrders: [],
    turnNumber: state.turnNumber,
    ...(phase === "game-over" ? { victory: { condition: "territories" as const, factionIds: [faction("south")] } } : {})
  };
  return {
    game: {
      assignments: { [faction("republic")]: "local-human", [faction("north")]: "computer", [faction("south")]: "computer" },
      history: [],
      ready: [], scenarioId: spainId, gameId: testGame,
      state
    },
    phase,
    result
  };
}

async function renderReport(start: Session, path = "/resolution") {
  const user = userEvent.setup();
  const store = testStore({ briefing: { autoOpenedFor: [faction("republic")] }, game: { session: start } });
  render(
    <Provider store={store}>
      <RegistryContext value={testRegistry()}>
        <MemoryRouter initialEntries={[path]}>
          <App />
        </MemoryRouter>
      </RegistryContext>
    </Provider>
  );
  await screen.findByRole("application", { name: /map/ });
  return { store, user };
}

function region(territoryId: string): Element {
  const element = document.querySelector(`.map-region[data-territory-id="${territoryId}"]`);
  if (element === null) throw new Error(`No region ${territoryId}`);
  return element;
}

const highlighted = (): string | null | undefined =>
  document.querySelector('[data-highlight="origin"]')?.getAttribute("data-territory-highlight");

describe("turn report focus (F1, U-23)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  /** The card host, by its title. */
  const shownCard = (): HTMLElement => document.querySelector<HTMLElement>(".card-host")!;
  const cardTitle = (): string | null | undefined => shownCard().querySelector(".card-title")?.textContent;

  it("opens a place's battle card when its territory is tapped, and goes back to the report", async () => {
    const { store, user } = await renderReport(session(spainShowcaseOutcomes()));
    const before = store.getState().game.session;
    expect(cardTitle()).toBe("Turn report");
    await user.click(region("madrid"));
    expect(cardTitle()).toMatch(/Madrid$/u);
    expect(shownCard().querySelector(".battle-card[data-fixed='true']")).not.toBeNull();
    expect(highlighted()).toBe("madrid");
    // Focus is screen state only: nothing reaches the game.
    expect(store.getState().game.session).toBe(before);
    // Back to the report lets go of the place too.
    await user.click(within(shownCard()).getByRole("button", { name: "Turn report" }));
    expect(cardTitle()).toBe("Turn report");
    expect(highlighted()).toBeUndefined();
  });

  it("focuses a marker's territory and marks that marker as chosen (U-10)", async () => {
    const { user } = await renderReport(session(spainShowcaseOutcomes()));
    const marker = document.querySelector<HTMLElement>('.map-marker[data-territory-id="asturias"]');
    if (marker === null) throw new Error("no Asturias marker");
    expect(marker).toHaveAttribute("data-selected", "false");
    await user.click(marker);
    expect(cardTitle()).toMatch(/Asturias$/u);
    expect(highlighted()).toBe("asturias");
    expect(document.querySelector('.map-marker[data-territory-id="asturias"]')).toHaveAttribute("data-selected", "true");
  });

  it("tells what happened at a place without a battle, each side's lines under its heading, or that nothing did", async () => {
    const { user } = await renderReport(session(spainShowcaseOutcomes()));
    await user.click(region("valencia"));
    const note = screen.getByRole("region", { name: "What happened in Valencia" });
    expect(within(note).getAllByRole("heading", { level: 4 }).map((heading) => heading.textContent)).toContain("Republican Government (you)");
    expect(within(note).getByText(/recovered its morale in Valencia/)).toBeVisible();
    await user.click(region("galicia"));
    expect(screen.getByText("Nothing happened in Galicia this turn.")).toBeVisible();
    expect(highlighted()).toBe("galicia");
  });

  it("clears the focus on the same place again or on the sea", async () => {
    const { user } = await renderReport(session(spainShowcaseOutcomes()));
    await user.click(region("murcia"));
    expect(cardTitle()).toMatch(/Murcia$/u);
    await user.click(region("murcia"));
    expect(highlighted()).toBeUndefined();
    expect(cardTitle()).toBe("Turn report");
    await user.click(region("galicia"));
    expect(screen.getByText("Nothing happened in Galicia this turn.")).toBeVisible();
    await user.click(screen.getByRole("application", { name: /map/ }));
    expect(screen.queryByText("Nothing happened in Galicia this turn.")).toBeNull();
  });

  it("focuses by keyboard, keeping keyboard focus on the map", async () => {
    const { user } = await renderReport(session(spainShowcaseOutcomes()));
    const murcia = region("murcia");
    if (!(murcia instanceof SVGElement)) throw new Error("no murcia region");
    murcia.focus();
    await user.keyboard("{Enter}");
    expect(cardTitle()).toMatch(/Murcia$/u);
    expect(document.activeElement).toBe(region("murcia"));
  });

  it("opens the report again on a tap after the player closed it, and leaves the map alone on Map (U-7)", async () => {
    const { user } = await renderReport(session(spainShowcaseOutcomes()));
    expect(screen.getByRole("complementary", { name: "Turn report" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Map" }));
    expect(screen.queryByRole("complementary")).toBeNull();
    await user.click(region("galicia"));
    expect(screen.getByRole("complementary", { name: "Turn report" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Orders" }));
    expect(screen.getByRole("complementary", { name: "Orders" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Orders" }));
    expect(screen.queryByRole("complementary")).toBeNull();
    await user.click(screen.getByRole("button", { name: "More" }));
    expect(screen.getByRole("complementary", { name: "More" })).toBeVisible();
    await user.click(within(screen.getByRole("complementary", { name: "More" })).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("focuses on the game-over screen too", async () => {
    const { user } = await renderReport(session(spainShowcaseOutcomes(), "game-over"), "/game-over");
    expect(screen.getByRole("heading", { level: 1, name: /wins$/ })).toBeInTheDocument();
    await user.click(region("asturias"));
    expect(cardTitle()).toMatch(/Asturias$/u);
  });
});

describe("turn report focus helpers (F1)", () => {
  it("finds a territory's cards, the road meetings at either end included", () => {
    const groups = groupBattles(spainShowcaseOutcomes());
    expect(battleKeysAt(groups, territory("navarra"))).toEqual([`meeting:${["navarra", "pais-vasco"].join(":")}`]);
    expect(battleKeysAt(groups, territory("pais-vasco"))).toEqual(battleKeysAt(groups, territory("navarra")));
    expect(battleKeysAt(groups, territory("galicia"))).toEqual([]);
    expect(battleKeysAt(groupBattles([roadMeeting]), territory("madrid"))).toEqual([]);
  });

  it("lists nothing for a quiet place and ignores armies that only held", () => {
    const result = session([{ factionId: faction("republic"), kind: "no-move" }]);
    if (result.phase !== "resolution") throw new Error("not a resolution");
    expect(eventsBySideAt(spain(), result.result, territory("galicia"), faction("republic"))).toEqual([]);
  });

  it("scrolls without animation when the player asks for reduced motion", () => {
    const element = document.createElement("div");
    const scroll = vi.spyOn(element, "scrollIntoView");
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce") }));
    revealInPane(element);
    expect(scroll).toHaveBeenCalledWith({ behavior: "auto", block: "start" });
    vi.unstubAllGlobals();
    revealInPane(element);
    expect(scroll).toHaveBeenLastCalledWith({ behavior: "smooth", block: "start" });
  });
});
