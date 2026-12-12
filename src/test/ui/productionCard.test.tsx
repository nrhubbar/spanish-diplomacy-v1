// @vitest-environment jsdom
// The side's Production card. Every unit in training and every build,
// grouped by place, opened from the Funds detail and from the Orders list; a row opens its place,
// and this turn's orders keep their Remove.
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { preloadLazyScreens } from "../support/lazyScreens";
import { App } from "../../main/app";
import { initialGameState } from "../../main/engine/resolution";
import type { BuildProject, GameState, SubTerritoryId, UnitTypeId } from "../../main/engine/types";
import { RegistryContext } from "../../main/hooks";
import type { PlanningSession } from "../../main/state/planning";
import type { Session } from "../../main/state/session";
import { draftOf, type DraftShape } from "../support/drafts";
import { faction, spain, spainId, territory, testGame, testRegistry, testStore, unit } from "../support/support";
import { t } from "../../main/i18n";
import "../../main/i18n/en/buy";

// The app's lazy screens, loaded before any test looks for one.
beforeAll(preloadLazyScreens);

afterEach(cleanup);

const republic = faction("republic");
const infantry = "infantry-regiment" as UnitTypeId;
const farms: BuildProject = { developmentId: "farms" as never, kind: "development" };

function renderOrders(state: GameState, shape: DraftShape = {}) {
  const game = {
    assignments: {
      [faction("north")]: "computer" as const,
      [republic]: "local-human" as const,
      [faction("south")]: "computer" as const
    },
    history: [],
    ready: [],
    scenarioId: spainId,
    gameId: testGame,
    state: { ...state, turnNumber: 2 }
  };
  const session: Session = { draft: draftOf(shape), factionId: republic, game, phase: "planning" };
  const store = testStore({ game: { session } });
  const user = userEvent.setup();
  render(
    <Provider store={store}>
      <RegistryContext value={testRegistry()}>
        <MemoryRouter initialEntries={["/orders"]}>
          <App />
        </MemoryRouter>
      </RegistryContext>
    </Provider>
  );
  const planned = () =>
    (store.getState().game.session as PlanningSession).draft.plan.entries.map((entry) => entry.order.kind);
  return { planned, user };
}

const host = (): HTMLElement => document.querySelector<HTMLElement>(".card-host")!;

function withWork(): GameState {
  const start = initialGameState(spain());
  const site = start.subTerritories["madrid" as SubTerritoryId]!;
  const training = [
    {
      factionId: republic,
      paid: {},
      paused: false,
      territoryId: territory("catalunya"),
      turnsLeft: 1,
      typeId: infantry,
      unitId: unit("r_republic_infantry-regiment_9")
    }
  ];
  return {
    ...start,
    subTerritories: {
      ...start.subTerritories,
      ["madrid" as SubTerritoryId]: { ...site, queue: [{ factionId: republic, paid: {}, progress: 1, project: farms }] }
    },
    training
  };
}

describe("the Production card", () => {
  it("opens from the Orders list, lists each place's queue, removes this turn's recruits, and a row opens its place", async () => {
    const { planned, user } = renderOrders(withWork(), {
      recruits: [{ factionId: republic, kind: "recruit", territoryId: territory("madrid"), unitTypeId: infantry }]
    });
    await screen.findByRole("application", { name: /map/u });
    await user.click(
      within(screen.getByRole("navigation", { name: "Republican Government" })).getByRole("button", {
        name: /^Orders/u
      })
    );
    await user.click(within(host()).getByRole("button", { name: t("buy.productionTitle") }));
    const card = screen.getByRole("complementary", { name: t("buy.productionTitle") });
    expect([...card.querySelectorAll("section.buy-place h3")].map((heading) => heading.textContent)).toEqual(
      expect.arrayContaining(["Madrid", "Cataluña"])
    );
    const madrid = within(card).getByRole("list", { name: "Madrid" });
    expect(madrid).toHaveTextContent("Infantry regiment × 1");
    expect(madrid).toHaveTextContent(/Madrid · Under way, ready on turn 2/u);
    expect(within(madrid).getAllByRole("progressbar")).toHaveLength(2);
    expect(
      within(within(card).getByRole("list", { name: "Cataluña" })).queryByRole("button", { name: /^Remove/u })
    ).toBeNull();
    await user.click(
      within(madrid).getByRole("button", { name: t("buy.removeNamed", { name: "Infantry regiment × 1" }) })
    );
    expect(planned()).toEqual([]);
    expect(within(card).getByRole("list", { name: "Madrid" })).not.toHaveTextContent("Infantry regiment");
    await user.click(within(card).getByRole("button", { name: /^Open Madrid: Farms/u }));
    expect(screen.getByRole("complementary", { name: "Madrid" })).toBeVisible();
  });

  it("opens from the Funds detail, and says when nothing is coming", async () => {
    const { user } = renderOrders(initialGameState(spain()));
    await screen.findByRole("application", { name: /map/u });
    await user.click(within(screen.getByRole("banner")).getByRole("button", { name: /^Funds /u }));
    const detail = screen.getByRole("region", { name: "Funds detail" });
    await user.click(within(detail).getByRole("button", { name: t("buy.productionTitle") }));
    expect(screen.queryByRole("region", { name: "Funds detail" })).toBeNull();
    const card = screen.getByRole("complementary", { name: t("buy.productionTitle") });
    expect(within(card).getByText(t("buy.productionNone"))).toBeVisible();
  });
});
