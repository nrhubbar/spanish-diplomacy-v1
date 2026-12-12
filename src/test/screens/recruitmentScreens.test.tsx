// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { preloadLazyScreens } from "../support/lazyScreens";
import { App } from "../../main/app";
import { initialGameState } from "../../main/engine/resolution";
import type { GameState } from "../../main/engine/types";
import { RegistryContext } from "../../main/hooks";
import { paths } from "../../main/state/routing";
import { emptyDraft } from "../../main/state/session";
import { faction, spain, spainId, testRegistry, testStore, testGame } from "../support/support";
import { shapeOf } from "../support/drafts";
import { t } from "../../main/i18n";
import "../../main/i18n/en/card";
import "../../main/i18n/en/refusals";
import "../../main/i18n/en/buy";

// The app's lazy screens, loaded before any test looks for one.
beforeAll(preloadLazyScreens);

afterEach(cleanup);

const republic = faction("republic");

function renderPlanning(state: GameState) {
  const game = {
    assignments: { [republic]: "local-human" as const },
    history: [],
    ready: [],
    scenarioId: spainId,
    gameId: testGame,
    state
  };
  const store = testStore({ game: { session: { draft: emptyDraft, factionId: republic, game, phase: "planning" } } });
  const user = userEvent.setup();
  render(
    <Provider store={store}>
      <RegistryContext value={testRegistry()}>
        <MemoryRouter initialEntries={[paths.orders]}>
          <App />
        </MemoryRouter>
      </RegistryContext>
    </Provider>
  );
  return { store, user };
}

/** A territory on the planning map, as a tap finds it. */
const region = (id: string): Element => {
  const element = document.querySelector(`.map-region[data-territory-id="${id}"]`);
  if (element === null) throw new Error(`No region ${id}`);
  return element;
};
const card = (): HTMLElement => document.querySelector<HTMLElement>(".card-host")!;
/** The reason a Recruit row gives for its greyed + button. */
const reasonOf = (button: string): string | undefined =>
  within(card()).getByRole("button", { name: button }).closest("li")?.querySelector(".buy-reason")?.textContent;

/** Opens a place's card with a tap: its Recruit section is part of it. */
async function openRecruit(user: ReturnType<typeof userEvent.setup>, territoryId: string): Promise<void> {
  await screen.findByRole("application", { name: /map/u });
  await user.click(region(territoryId));
  expect(card().querySelector('details[data-section="recruit"]')).not.toBeNull();
}

describe("the Recruit list and the Replenish order", () => {
  const start = initialGameState(spain());
  const worn = Object.values(start.units).find(
    (unit) => unit.factionId === republic && unit.territoryId === "catalunya"
  )!;
  const state: GameState = {
    ...start,
    // Turn 2: the Briefing opens by itself only on turn 1.
    turnNumber: 2,
    units: { ...start.units, [worn.id]: { ...worn, strength: Math.round(worn.strength / 2) } }
  };

  it("replenishes the place's worn unit in one tap, and says so", async () => {
    const { store, user } = renderPlanning(state);
    await screen.findByRole("application", { name: /map/u });
    await user.click(region("catalunya"));
    await user.click(within(card()).getByRole("button", { name: /^Tick all \d+$/u }));
    await user.click(within(card()).getByRole("button", { name: "Replenish" }));
    expect(card().querySelector(".card-feedback")).toHaveTextContent("1 unit replenishes.");
    const session = store.getState().game.session;
    expect(session.phase === "planning" ? shapeOf(session).replenishments.map((order) => order.unitId) : []).toEqual([
      worn.id
    ]);
  });

  it("lists the types the side can raise, leaving out the others', and fills the basket", async () => {
    const { store, user } = renderPlanning(state);
    await openRecruit(user, "catalunya");
    expect(screen.getByRole("complementary", { name: "Catalu\u00f1a" })).toBeVisible();
    const foreign = spain().unitTypes.find(
      (type) => type.recruit?.factionIds !== undefined && !type.recruit.factionIds.includes(republic)
    );
    expect(foreign).toBeDefined();
    expect(within(card()).queryByRole("button", { name: `One more ${foreign!.name}` })).toBeNull();
    await user.click(within(card()).getByRole("button", { name: t("buy.moreOf", { name: "Militia column" }) }));
    const session = store.getState().game.session;
    expect(session.phase === "planning" ? shapeOf(session).recruits.length : 0).toBe(1);
  });

  it("says why a site is closed: contested ground", async () => {
    const { user } = renderPlanning(state);
    await screen.findByRole("application", { name: /map/u });
    await user.click(region("pais-vasco"));
    // Pais Vasco is contested from turn 1 (Alava is the North's): the card says so once,
    // and offers no Recruit to grey out with the same reason again.
    expect(within(card()).getByText(t("card.contested"))).toBeVisible();
    expect(card().querySelector('details[data-section="recruit"]')).toBeNull();
  });

  it("says why a type is closed: full slots and a short balance", async () => {
    const poor: GameState = {
      ...state,
      treasuries: { ...state.treasuries, [republic]: { funds: 9, manpower: 30 } as never }
    };
    const again = renderPlanning(poor);
    await openRecruit(again.user, "madrid");
    // 9 Funds: one infantry regiment (6) leaves too little for a second.
    await again.user.click(
      within(card()).getByRole("button", { name: t("buy.moreOf", { name: "Infantry regiment" }) })
    );
    expect(
      within(card()).getByRole("button", { name: t("buy.moreOf", { name: "Infantry regiment" }) })
    ).toHaveAttribute("aria-disabled", "true");
    expect(reasonOf("One more Infantry regiment")).toMatch(/^Needs [\d.]+ more Funds\.$/u);
    cleanup();
    // 12 Funds: three militia columns (4 each) take it all, and the place takes three orders a turn.
    const exact: GameState = {
      ...state,
      treasuries: { ...state.treasuries, [republic]: { funds: 12, manpower: 30 } as never }
    };
    const full = renderPlanning(exact);
    await openRecruit(full.user, "madrid");
    for (let index = 0; index < 3; index += 1)
      await full.user.click(within(card()).getByRole("button", { name: t("buy.moreOf", { name: "Militia column" }) }));
    expect(within(card()).getByRole("status", { name: "3 ordered" })).toBeInTheDocument();
    expect(within(card()).getByRole("button", { name: t("buy.moreOf", { name: "Militia column" }) })).toHaveAttribute(
      "aria-disabled",
      "true"
    );
    expect(reasonOf("One more Militia column")).toBe(t("refusals.recruitFull", { slots: 3 }));
    const session = full.store.getState().game.session;
    expect(session.phase === "planning" ? shapeOf(session).recruits.length : 0).toBe(3);
  });
});
