// @vitest-environment jsdom
// The guided first turn on screen: offered from Start, replacing the first prompt, skippable, remembered, never on an online game.
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { preloadLazyScreens } from "../support/lazyScreens";
import { App } from "../../main/app";
import { initialGameState } from "../../main/engine/resolution";
import { RegistryContext } from "../../main/hooks";
import { emptyDraft, type Session } from "../../main/state/session";
import { t } from "../../main/i18n";
import { canGuide, tutorialScenarioId } from "../../main/tutorial/eligibility";
import { farmSite } from "../../main/tutorial/facts";
import { findTarget } from "../../main/tutorial/targets";
import { contextOf } from "./board";
import { remembered } from "../../main/tutorial/memory";
import { begin } from "../../main/tutorial/machine";
import { tutorialSet, tutorialWanted } from "../../main/state/tutorialSlice";
import { faction, shippedRegistry, spainId, testGame, testStore } from "../support/support";
import type { ScenarioId } from "../../main/engine/types";

// The app's lazy screens, loaded before any test looks for one.
beforeAll(preloadLazyScreens);

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});
beforeEach(() => {
  window.localStorage.clear();
});

const registry = shippedRegistry();
const tutorialId = tutorialScenarioId as ScenarioId;
const scenario = registry.require(tutorialId).scenario;
const republic = faction("republic");
const assignments = Object.fromEntries(
  scenario.factions.map((each) => [each.id, each.id === republic ? ("local-human" as const) : ("computer" as const)])
);
const gameOf = (gameId: string, turnNumber = 1) => ({
  assignments,
  gameId: gameId as typeof testGame,
  history: [],
  ready: [],
  scenarioId: tutorialId,
  state: { ...initialGameState(scenario), turnNumber }
});

function renderPlanning(gameId: string, wanted: boolean) {
  const session: Session = { draft: emptyDraft, factionId: republic, game: gameOf(gameId), phase: "planning" };
  const store = testStore({ game: { session } }, registry);
  if (wanted) store.dispatch(tutorialWanted());
  render(
    <Provider store={store}>
      <RegistryContext value={registry}>
        <MemoryRouter initialEntries={["/orders"]}>
          <App />
        </MemoryRouter>
      </RegistryContext>
    </Provider>
  );
  return { store, user: userEvent.setup() };
}

const title = (): HTMLElement | null => document.querySelector<HTMLElement>(".guide-line .guide-title");

describe("the guided first turn", () => {
  it("replaces the first prompt with step 1, announced once in a polite live region", async () => {
    renderPlanning("local-1", true);
    await waitFor(() => {
      expect(title()).toHaveTextContent(t("tutorial.open", { place: "Madrid" }));
    });
    expect(document.querySelectorAll(".guide-line")).toHaveLength(1);
    expect(screen.queryByText(t("guide.first.title"))).toBeNull();
    expect(document.querySelector(".guide-count")).toHaveTextContent(t("tutorial.stepShort", { step: 1, total: 6 }));
    const live = document.querySelector("[aria-live=polite]")!;
    expect(live).toHaveTextContent(t("tutorial.step", { step: 1, total: 6 }));
  });

  it("moves to the next step on the player's own tap", async () => {
    const { user } = renderPlanning("local-1", true);
    await waitFor(() => {
      expect(title()).toHaveTextContent(t("tutorial.open", { place: "Madrid" }));
    });
    await user.click(document.querySelector('.map-region[data-territory-id="madrid"]')!);
    await waitFor(() => {
      expect(title()).toHaveTextContent(t("tutorial.tick"));
    });
    expect(document.querySelector(".tutorial-ring")).not.toBeNull();
    expect(document.querySelector("[aria-live=polite]")).toHaveTextContent(t("tutorial.step", { step: 2, total: 6 }));
  });

  it("is put away by Skip, remembered on the device, and does not bring the first prompt back", async () => {
    const { store, user } = renderPlanning("local-1", true);
    await waitFor(() => {
      expect(title()).toHaveTextContent(t("tutorial.open", { place: "Madrid" }));
    });
    await user.click(within(document.querySelector<HTMLElement>(".guide-line")!).getByRole("button", { name: "Skip" }));
    await waitFor(() => {
      expect(document.querySelector(".guide-line")).toBeNull();
    });
    expect(remembered(window.localStorage)).toBe("skipped");
    expect(store.getState().tutorial.run?.ended).toBe("skipped");
    expect(screen.queryByText(t("guide.first.title"))).toBeNull();
  });

  it("is not shown on an online game, and the ask is turned down", async () => {
    const { store } = renderPlanning("g-9a8b7c", true);
    await waitFor(() => {
      expect(store.getState().tutorial.wanted).toBe(false);
    });
    expect(store.getState().tutorial.run).toBeUndefined();
    await screen.findByRole("application", { name: /map/u });
    expect(document.querySelector(".guide-line")).toHaveTextContent(t("guide.first.title"));
    expect(document.querySelector(".tutorial-layer")).toBeNull();
  });

  it("leaves the first prompt as it is when the guide was not asked for", async () => {
    renderPlanning("local-1", false);
    await screen.findByRole("application", { name: /map/u });
    expect(document.querySelector(".guide-line")).toHaveTextContent(t("guide.first.title"));
  });

  it("offers the guide in Menu of a local tutorial game, and begins it over", async () => {
    const { store, user } = renderPlanning("local-1", false);
    await screen.findByRole("application", { name: /map/u });
    await user.click(document.querySelector<HTMLElement>(".top-menu")!);
    await user.click(await screen.findByRole("button", { name: t("home.start.guide") }));
    await waitFor(() => {
      expect(store.getState().tutorial.run?.gameId).toBe("local-1");
    });
    await waitFor(() => {
      expect(title()).toHaveTextContent(t("tutorial.open", { place: "Madrid" }));
    });
  });

  it("begins again on a second ask, keeping the lessons already seen", async () => {
    const { store } = renderPlanning("local-1", true);
    await waitFor(() => {
      expect(store.getState().tutorial.run?.gameId).toBe("local-1");
    });
    const seen = { ...store.getState().tutorial.run!, finished: ["farms" as const] };
    act(() => {
      store.dispatch(tutorialSet({ run: seen, wanted: true }));
    });
    await waitFor(() => {
      expect(store.getState().tutorial.wanted).toBe(false);
    });
    expect(store.getState().tutorial.run?.finished).toEqual(["farms"]);
  });

  it("turns an ask down on a game that cannot have the guide, leaving another game's run alone", async () => {
    const { store } = renderPlanning("g-9a8b7c", false);
    await screen.findByRole("application", { name: /map/u });
    const other = begin("local-9", 1);
    act(() => {
      store.dispatch(tutorialSet({ run: other, wanted: true }));
    });
    await waitFor(() => {
      expect(store.getState().tutorial.wanted).toBe(false);
    });
    expect(store.getState().tutorial.run).toEqual(other);
  });

  it("has no Menu row on an online game", async () => {
    const { user } = renderPlanning("g-9a8b7c", false);
    await screen.findByRole("application", { name: /map/u });
    await user.click(document.querySelector<HTMLElement>(".top-menu")!);
    await screen.findByRole("button", { name: "Rules" });
    expect(screen.queryByRole("button", { name: t("home.start.guide") })).toBeNull();
  });
});

describe("the pointers find the real screen", () => {
  it("rings World's button, then its Diplomacy tab once World is open", async () => {
    const { user } = renderPlanning("local-1", false);
    await screen.findByRole("application", { name: /map/u });
    expect(findTarget("world-diplomacy", undefined)).toBe(document.querySelector(".top-world"));
    await user.click(document.querySelector<HTMLElement>(".top-world")!);
    await waitFor(() => {
      expect(findTarget("world-manifest", undefined)).toBe(document.querySelector('.world-tab[data-tab="manifest"]'));
    });
    expect(findTarget("world-diplomacy", undefined)).toBe(document.querySelector('.world-tab[data-tab="diplomacy"]'));
  });

  it("rings the aircraft's own row, and the Build fold of the farm place, once their cards are open", async () => {
    const { user } = renderPlanning("local-1", false);
    await screen.findByRole("application", { name: /map/u });
    await user.click(document.querySelector('.map-region[data-territory-id="madrid"]')!);
    await waitFor(() => {
      expect(findTarget("air-support", undefined, document, "rep-breguet-bombers")).not.toBeNull();
    });
    const site = farmSite(contextOf(gameOf("local-1").state));
    await user.click(document.querySelector(`.map-region[data-territory-id="${site!.territoryId}"]`)!);
    await waitFor(() => {
      expect(findTarget("develop", undefined, document, "Farms")?.tagName).toBe("SUMMARY");
    });
  });
});

describe("the last line", () => {
  function renderOver(won: boolean) {
    const state = initialGameState(scenario);
    const game = { ...gameOf("local-1"), state };
    const session: Session = {
      game,
      phase: "game-over",
      result: {
        cityChanges: [],
        controlChanges: [],
        finalState: state,
        outcomes: [],
        progress: [],
        subTerritoryChanges: [],
        submittedOrders: [],
        turnNumber: 1,
        victory: { ended: "goal", factionIds: [won ? republic : faction("north")] }
      }
    };
    const store = testStore({ briefing: { autoOpenedFor: [republic] }, game: { session } }, registry);
    store.dispatch(tutorialSet({ run: { ...begin("local-1", 1), lessons: ["first-orders"] }, wanted: false }));
    render(
      <Provider store={store}>
        <RegistryContext value={registry}>
          <MemoryRouter initialEntries={["/game-over"]}>
            <App />
          </MemoryRouter>
        </RegistryContext>
      </Provider>
    );
    return { store, user: userEvent.setup() };
  }

  it("says the win, and Done finishes the guide and remembers it", async () => {
    const { store, user } = renderOver(true);
    await waitFor(() => {
      expect(title()).toHaveTextContent(t("tutorial.won"));
    });
    await user.click(
      within(document.querySelector<HTMLElement>(".guide-line")!).getByRole("button", { name: t("tutorial.done") })
    );
    await waitFor(() => {
      expect(store.getState().tutorial.run?.ended).toBe("finished");
    });
    expect(remembered(window.localStorage)).toBe("finished");
  });

  it("says nothing of a win to the side that lost", async () => {
    renderOver(false);
    await screen.findByRole("application", { name: /map/u });
    expect(document.querySelector(".guide-line")).toBeNull();
  });
});

describe("who can have the guide", () => {
  it("needs a local game of the tutorial scenario with one person at the device", () => {
    const game = gameOf("local-3");
    expect(canGuide(scenario, game)).toBe(true);
    expect(canGuide(scenario, gameOf("g-1"))).toBe(false);
    expect(canGuide({ id: "other" as typeof scenario.id }, game)).toBe(false);
    expect(canGuide({ id: spainId }, game)).toBe(false);
    expect(
      canGuide(scenario, { ...game, assignments: { ...assignments, [faction("north")]: "local-human" as const } })
    ).toBe(false);
  });
});
