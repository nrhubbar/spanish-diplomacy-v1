// @vitest-environment jsdom
// The first prompt on screen: a ring and one line on turn 1, gone on turn 2 and after any other move.
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { preloadLazyScreens } from "../support/lazyScreens";
import { App } from "../../main/app";
import { initialGameState } from "../../main/engine/resolution";
import { RegistryContext } from "../../main/hooks";
import { emptyDraft, type Session } from "../../main/state/session";
import { faction, shippedRegistry, spainId, testGame, testStore } from "../support/support";

// The app's lazy screens, loaded before any test looks for one.
beforeAll(preloadLazyScreens);

afterEach(cleanup);

function renderTurn(turnNumber: number) {
  const registry = shippedRegistry();
  const scenario = registry.require(spainId).scenario;
  const republic = faction("republic");
  const assignments = Object.fromEntries(
    scenario.factions.map((each) => [each.id, each.id === republic ? ("local-human" as const) : ("computer" as const)])
  );
  const game = {
    assignments,
    gameId: testGame,
    history: [],
    ready: [],
    scenarioId: spainId,
    state: { ...initialGameState(scenario), turnNumber }
  };
  const session: Session = { draft: emptyDraft, factionId: republic, game, phase: "planning" };
  const user = userEvent.setup();
  render(
    <Provider store={testStore({ game: { session } }, registry)}>
      <RegistryContext value={registry}>
        <MemoryRouter initialEntries={["/orders"]}>
          <App />
        </MemoryRouter>
      </RegistryContext>
    </Provider>
  );
  return user;
}

const line = (): HTMLElement | null => document.querySelector<HTMLElement>(".guide-line");
const ready = async (): Promise<void> => {
  await screen.findByRole("application", { name: /map/u });
};

describe("the first prompt", () => {
  it("shows on turn 1 as a status with the place's name, and the ring is decoration", async () => {
    renderTurn(1);
    await ready();
    const status = line()!;
    expect(status).toHaveAttribute("role", "status");
    expect(within(status).getByText("Your move")).toBeInTheDocument();
    expect(status).toHaveTextContent(/Madrid has \d+ units waiting\. Tap it\./u);
    expect(document.querySelector(".guide-ring")).toHaveAttribute("aria-hidden", "true");
  });

  it("does not show on turn 2", async () => {
    renderTurn(2);
    await ready();
    expect(line()).toBeNull();
  });

  it("opens the place's card on a tap and is put away", async () => {
    const user = renderTurn(1);
    await ready();
    await user.click(document.querySelector('.map-region[data-territory-id="madrid"]')!);
    await screen.findByRole("complementary");
    expect(line()).toBeNull();
  });

  it("is put away by its own Close, and stays away", async () => {
    const user = renderTurn(1);
    await ready();
    await user.click(within(line()!).getByRole("button", { name: "Close" }));
    expect(line()).toBeNull();
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("is put away by opening any card", async () => {
    const user = renderTurn(1);
    await ready();
    await user.click(screen.getByRole("button", { name: /orders/iu }));
    await screen.findByRole("complementary");
    expect(line()).toBeNull();
  });
});
