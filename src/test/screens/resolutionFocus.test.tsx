// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { preloadLazyScreens } from "../support/lazyScreens";
import { App } from "../../main/app";
import { initialGameState } from "../../main/engine/resolution";
import type { GameState, TurnOutcome } from "../../main/engine/types";
import { victoryProgress } from "../../main/engine/victory";
import type { TurnReport } from "../../main/game/types";
import { RegistryContext } from "../../main/hooks";
import { groupBattles } from "../../main/presentation/battle/battles";
import { battleKeysAt, eventsBySideAt, revealInPane } from "../../main/presentation/screens/report/focus";
import type { Session } from "../../main/state/session";
import { roadMeeting, spainShowcaseOutcomes } from "../support/battleFixtures";
import { faction, spain, spainId, territory, testRegistry, testStore, testGame } from "../support/support";
import { t } from "../../main/i18n";
import "../../main/i18n/en/summary";
import "../../main/i18n/en/shell";

// The app's lazy screens, loaded before any test looks for one.
beforeAll(preloadLazyScreens);

function session(outcomes: readonly TurnOutcome[], phase: "game-over" | "resolution" = "resolution"): Session {
  const scenario = spain();
  const state: GameState = initialGameState(scenario);
  const result: TurnReport = {
    subTerritoryChanges: [],
    cityChanges: [],
    controlChanges: [
      {
        after: { factionId: faction("south"), kind: "controlled" },
        before: { factionId: faction("republic"), kind: "controlled" },
        territoryId: territory("aragon")
      }
    ],
    finalState: state,
    outcomes,
    progress: victoryProgress(scenario, state),
    submittedOrders: [],
    turnNumber: state.turnNumber,
    ...(phase === "game-over" ? { victory: { ended: "goal" as const, factionIds: [faction("south")] } } : {})
  };
  return {
    game: {
      assignments: {
        [faction("republic")]: "local-human",
        [faction("north")]: "computer",
        [faction("south")]: "computer"
      },
      history: [],
      ready: [],
      scenarioId: spainId,
      gameId: testGame,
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
  /** The battles folded open in the report, by the places each is about. */
  const openBattles = (): readonly (string | undefined)[] =>
    [...shownCard().querySelectorAll<HTMLDetailsElement>("details.battle-card")]
      .filter((card) => card.open)
      .map((card) => card.dataset["places"]);

  it("folds open a place's battle in the report when its territory is tapped, with no back step", async () => {
    const { store, user } = await renderReport(session(spainShowcaseOutcomes()));
    const before = store.getState().game.session;
    expect(cardTitle()).toBe("Turn report");
    expect(openBattles()).toEqual([]);
    await user.click(region("madrid"));
    expect(cardTitle()).toBe("Turn report");
    expect(openBattles()).toEqual(["madrid"]);
    expect(within(shownCard()).queryByRole("button", { name: t("summary.turnReport") })).toBeNull();
    expect(highlighted()).toBe("madrid");
    // Focus is screen state only: nothing reaches the game.
    expect(store.getState().game.session).toBe(before);
    // The same place again lets go of it and folds its battle shut.
    await user.click(region("madrid"));
    expect(openBattles()).toEqual([]);
    expect(highlighted()).toBeUndefined();
  });

  it("folds only the focused place's battle shut on a second tap, leaving the battles the player opened", async () => {
    const { user } = await renderReport(session(spainShowcaseOutcomes()));
    const murcia = shownCard().querySelector<HTMLElement>('details.battle-card[data-places="murcia"] summary')!;
    await user.click(murcia);
    await user.click(region("madrid"));
    expect([...openBattles()].sort()).toEqual(["madrid", "murcia"]);
    await user.click(region("madrid"));
    expect(openBattles()).toEqual(["murcia"]);
  });

  it("focuses a marker's territory and marks that marker as chosen (U-10)", async () => {
    const { user } = await renderReport(session(spainShowcaseOutcomes()));
    const marker = document.querySelector<HTMLElement>('.map-marker[data-territory-id="asturias"]');
    if (marker === null) throw new Error("no Asturias marker");
    expect(marker).toHaveAttribute("data-selected", "false");
    await user.click(marker);
    expect(openBattles()).toEqual(["asturias"]);
    expect(highlighted()).toBe("asturias");
    expect(document.querySelector('.map-marker[data-territory-id="asturias"]')).toHaveAttribute(
      "data-selected",
      "true"
    );
  });

  it("tells what happened at a place without a battle, each side's lines under its heading, or that nothing did", async () => {
    const { user } = await renderReport(session(spainShowcaseOutcomes()));
    await user.click(region("valencia"));
    const note = screen.getByRole("region", { name: "What happened in Valencia" });
    expect(
      within(note)
        .getAllByRole("heading", { level: 4 })
        .map((heading) => heading.textContent)
    ).toContain("Republican Government (you)");
    expect(within(note).getByText(/recovered its morale in Valencia/)).toBeVisible();
    await user.click(region("galicia"));
    expect(screen.getByText("Nothing happened in Galicia this turn.")).toBeVisible();
    expect(highlighted()).toBe("galicia");
  });

  it("clears the focus on the same place again or on the sea", async () => {
    const { user } = await renderReport(session(spainShowcaseOutcomes()));
    await user.click(region("murcia"));
    expect(openBattles()).toEqual(["murcia"]);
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
    expect(openBattles()).toEqual(["murcia"]);
    expect(document.activeElement).toBe(region("murcia"));
  });

  it("opens the report again on a tap after the player closed it, and leaves the map alone on Map (U-7)", async () => {
    const { user } = await renderReport(session(spainShowcaseOutcomes()));
    expect(screen.getByRole("complementary", { name: t("summary.turnReport") })).toBeVisible();
    await user.click(screen.getByRole("button", { name: t("shell.bar.map") }));
    expect(screen.queryByRole("complementary")).toBeNull();
    await user.click(region("galicia"));
    expect(screen.getByRole("complementary", { name: t("summary.turnReport") })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Orders" }));
    expect(screen.getByRole("complementary", { name: "Orders" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Orders" }));
    expect(screen.queryByRole("complementary")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Menu" }));
    expect(screen.getByRole("dialog", { name: "Menu" })).toBeVisible();
    expect(screen.queryByRole("complementary")).toBeNull();
    await user.click(within(screen.getByRole("dialog", { name: "Menu" })).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Menu" })).toHaveFocus();
    // The turn chip's card and World open from the top bar, and close on a second tap.
    await user.click(screen.getByRole("button", { name: /^[A-Z]+ \d+ \u00b7 /u }));
    const turn = screen.getByRole("complementary", { name: /^Turn \d+ \u00b7 /u });
    expect(within(turn).getByRole("heading", { name: t("shell.turn.casualties") })).toBeVisible();
    await user.click(screen.getByRole("button", { name: t("shell.top.world") }));
    const world = screen.getByRole("complementary", { name: t("shell.top.world") });
    expect(within(world).getByRole("tab", { name: "Manifest" })).toHaveAttribute("aria-selected", "true");
    await user.click(within(world).getByRole("tab", { name: t("shell.world.standing") }));
    expect(within(world).getByRole("heading", { name: "Score" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: t("shell.top.world") }));
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("focuses a place from a row of the Funds detail, even the place already focused (Revision 2)", async () => {
    const { user } = await renderReport(session(spainShowcaseOutcomes()));
    await user.click(region("madrid"));
    expect(highlighted()).toBe("madrid");
    await user.click(screen.getByRole("button", { name: /^Funds /u }));
    await user.click(
      within(screen.getByRole("region", { name: "Funds detail" })).getByRole("button", { name: "Madrid" })
    );
    expect(screen.queryByRole("region", { name: "Funds detail" })).toBeNull();
    expect(highlighted()).toBe("madrid");
    // The report shows what happened there (its battle card, when it had one).
    expect(screen.getByRole("complementary")).toBeVisible();
  });

  it("focuses on the game-over screen too", async () => {
    const { user } = await renderReport(session(spainShowcaseOutcomes(), "game-over"), "/game-over");
    expect(screen.getByRole("heading", { level: 1, name: /wins$/ })).toBeInTheDocument();
    await user.click(region("asturias"));
    expect(openBattles()).toEqual(["asturias"]);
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
