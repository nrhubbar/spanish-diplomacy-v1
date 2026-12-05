// The guided first turn on screen: offered from Start, replacing the first prompt, skippable, remembered, never on an online game.
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { App } from "../../main/app";
import { initialGameState } from "../../main/engine/resolution";
import { RegistryContext } from "../../main/hooks";
import { forgetPutAwayPrompts } from "../../main/screens/OrdersScreen";
import { emptyDraft, type Session } from "../../main/state/session";
import { canGuide } from "../../main/tutorial/eligibility";
import { remembered } from "../../main/tutorial/memory";
import { tutorialWanted } from "../../main/tutorial/slice";
import { faction, shippedRegistry, spainId, testGame, testStore } from "../support";

afterEach(() => { cleanup(); window.localStorage.clear(); });
beforeEach(() => { forgetPutAwayPrompts(); window.localStorage.clear(); });

const registry = shippedRegistry();
const scenario = registry.require(spainId).scenario;
const republic = faction("republic");
const assignments = Object.fromEntries(scenario.factions.map((each) => [each.id, each.id === republic ? "local-human" as const : "computer" as const]));
const gameOf = (gameId: string, turnNumber = 1) => ({ assignments, gameId: gameId as typeof testGame, history: [], ready: [], scenarioId: spainId, state: { ...initialGameState(scenario), turnNumber } });

function renderPlanning(gameId: string, wanted: boolean) {
  const session: Session = { draft: emptyDraft, factionId: republic, game: gameOf(gameId), phase: "planning" };
  const store = testStore({ game: { session } }, registry);
  if (wanted) store.dispatch(tutorialWanted());
  render(
    <Provider store={store}>
      <RegistryContext value={registry}>
        <MemoryRouter initialEntries={["/orders"]}><App /></MemoryRouter>
      </RegistryContext>
    </Provider>
  );
  return { store, user: userEvent.setup() };
}

const title = (): HTMLElement | null => document.querySelector<HTMLElement>(".guide-line .guide-title");

describe("the guided first turn", () => {
  it("replaces the first prompt with step 1, announced once in a polite live region", async () => {
    renderPlanning("local-1", true);
    await waitFor(() => { expect(title()).toHaveTextContent("Tap Madrid."); });
    expect(document.querySelectorAll(".guide-line")).toHaveLength(1);
    expect(screen.queryByText("Your move")).toBeNull();
    expect(document.querySelector(".guide-count")).toHaveTextContent("1/6");
    const live = document.querySelector("[aria-live=polite]")!;
    expect(live).toHaveTextContent("Step 1 of 6. Tap Madrid.");
  });

  it("moves to the next step on the player's own tap", async () => {
    const { user } = renderPlanning("local-1", true);
    await waitFor(() => { expect(title()).toHaveTextContent("Tap Madrid."); });
    await user.click(document.querySelector(".map-region[data-territory-id=\"madrid\"]")!);
    await waitFor(() => { expect(title()).toHaveTextContent("Tick your units."); });
    expect(document.querySelector(".tutorial-ring")).not.toBeNull();
    expect(document.querySelector("[aria-live=polite]")).toHaveTextContent("Step 2 of 6. Tick your units.");
  });

  it("is put away by Skip, remembered on the device, and does not bring the first prompt back", async () => {
    const { store, user } = renderPlanning("local-1", true);
    await waitFor(() => { expect(title()).toHaveTextContent("Tap Madrid."); });
    await user.click(within(document.querySelector<HTMLElement>(".guide-line")!).getByRole("button", { name: "Skip" }));
    await waitFor(() => { expect(document.querySelector(".guide-line")).toBeNull(); });
    expect(remembered(window.localStorage)).toBe("skipped");
    expect(store.getState().tutorial.run?.ended).toBe("skipped");
    expect(screen.queryByText("Your move")).toBeNull();
  });

  it("is not shown on an online game, and the ask is turned down", async () => {
    const { store } = renderPlanning("g-9a8b7c", true);
    await waitFor(() => { expect(store.getState().tutorial.wanted).toBe(false); });
    expect(store.getState().tutorial.run).toBeUndefined();
    await screen.findByRole("application", { name: /map/u });
    expect(document.querySelector(".guide-line")).toHaveTextContent("Your move");
    expect(document.querySelector(".tutorial-layer")).toBeNull();
  });

  it("leaves the first prompt as it is when the guide was not asked for", async () => {
    renderPlanning("local-1", false);
    await screen.findByRole("application", { name: /map/u });
    expect(document.querySelector(".guide-line")).toHaveTextContent(/Your move/u);
  });

  it("offers Show me how in Menu of a local Spain game, and begins it over", async () => {
    const { store, user } = renderPlanning("local-1", false);
    await screen.findByRole("application", { name: /map/u });
    await user.click(document.querySelector<HTMLElement>(".top-menu")!);
    await user.click(await screen.findByRole("button", { name: "Show me how" }));
    await waitFor(() => { expect(store.getState().tutorial.run?.gameId).toBe("local-1"); });
    await waitFor(() => { expect(title()).toHaveTextContent("Tap Madrid."); });
  });

  it("has no Menu row on an online game", async () => {
    const { user } = renderPlanning("g-9a8b7c", false);
    await screen.findByRole("application", { name: /map/u });
    await user.click(document.querySelector<HTMLElement>(".top-menu")!);
    await screen.findByRole("button", { name: "Rules" });
    expect(screen.queryByRole("button", { name: "Show me how" })).toBeNull();
  });
});

describe("who can have the guide", () => {
  it("needs a local game of the Spain scenario with one person at the device", () => {
    const game = gameOf("local-3");
    expect(canGuide(scenario, game)).toBe(true);
    expect(canGuide(scenario, gameOf("g-1"))).toBe(false);
    expect(canGuide({ id: "other" as typeof scenario.id }, game)).toBe(false);
    expect(canGuide(scenario, { ...game, assignments: { ...assignments, [faction("north")]: "local-human" as const } })).toBe(false);
  });
});
