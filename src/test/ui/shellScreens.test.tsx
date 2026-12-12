// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type JSX, useState } from "react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { preloadLazyScreens } from "../support/lazyScreens";
import { App } from "../../main/app";
import { initialGameState } from "../../main/engine/resolution";
import type {
  BuildingId,
  GameState,
  Scenario,
  SubTerritoryId,
  SystemOutcome,
  UnitTypeId
} from "../../main/engine/types";
import { RegistryContext } from "../../main/hooks";
import { outcomesSeen, turnRecord } from "../../main/game/service";
import { CardHost } from "../../main/screens/shell/CardHost";
import { MenuDialog } from "../../main/screens/shell/MenuDialog";
import { IconTip } from "../../main/components/IconTip";
import { useEscape } from "../../main/screens/shell/useEscape";
import { setReviewOrders } from "../../main/state/displaySlice";
import type { Session } from "../../main/state/session";
import {
  faction,
  spain,
  spainId,
  territory,
  testRegistry,
  testStore,
  unit,
  testEntropy,
  testGame
} from "../support/support";
import { draftOf, type DraftShape, shapeOf } from "../support/drafts";
import { t } from "../../main/i18n";
import "../../main/i18n/en/shell";
import "../../main/i18n/en/orders";
import "../../main/i18n/en/summary";
import "../../main/i18n/en/calendar";
import "../../main/i18n/en/common";
import "../../main/i18n/en/card";
import "../../main/i18n/en/goals";

// The app's lazy screens, loaded before any test looks for one.
beforeAll(preloadLazyScreens);

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const republic = faction("republic");
const sub = (id: string): SubTerritoryId => id as SubTerritoryId;

function planningStore(
  state: GameState,
  shape: DraftShape = { selectedUnitIds: [] },
  history?: Parameters<typeof turnRecord>[2],
  scenario: Scenario = spain()
) {
  const game = {
    assignments: {
      [faction("north")]: "computer" as const,
      [republic]: "local-human" as const,
      [faction("south")]: "computer" as const
    },
    history:
      history === undefined
        ? []
        : [
            {
              outcomes: outcomesSeen(turnRecord(scenario, state, history, testEntropy), republic),
              turnNumber: state.turnNumber
            }
          ],
    ready: [],
    scenarioId: spainId,
    gameId: testGame,
    state: { ...state, turnNumber: 2 }
  };
  const session: Session = { draft: draftOf(shape), factionId: republic, game, phase: "planning" };
  return testStore({ game: { session } });
}

function renderOrders(store: ReturnType<typeof testStore>) {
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
  return { user };
}

const pane = (): HTMLElement => document.querySelector<HTMLElement>(".card-host")!;
/** Menu's own dialog. */
const menu = (): HTMLElement => document.querySelector<HTMLElement>("dialog.menu-dialog[open]")!;
/** The bottom bar, named for the side at the screen. */
const bar = (): HTMLElement => screen.getByRole("navigation", { name: "Republican Government" });
/** The top bar, with the turn chip, World and Menu. */
const top = (): HTMLElement => screen.getByRole("banner");
/** Opens the Orders card from the bottom bar. */
async function openOrders(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.click(within(bar()).getByRole("button", { name: /^Orders/u }));
}
const region = (id: string): Element => {
  const element = document.querySelector(`.map-region[data-territory-id="${id}"]`);
  if (element === null) throw new Error(`No region ${id}`);
  return element;
};
const shapeIn = (store: ReturnType<typeof testStore>) => {
  const session = store.getState().game.session;
  if (session.phase !== "planning") throw new Error("not planning");
  return shapeOf(session);
};

describe("the bottom bar and the card host", () => {
  it("opens Orders, Report and Menu, with the Orders count, and closes on Map", async () => {
    const store = planningStore(initialGameState(spain()), {
      recruits: [
        {
          factionId: republic,
          kind: "recruit",
          territoryId: territory("valencia"),
          unitTypeId: "militia-column" as UnitTypeId
        }
      ],
      selectedUnitIds: []
    });
    const { user } = renderOrders(store);
    await screen.findByRole("application", { name: /map/u });
    // At rest: the map alone, Map pressed, and the Orders count (one Recruit order given).
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(
      within(bar())
        .getAllByRole("button")
        .map((button) => button.textContent)
    ).toEqual(["Map", "Orders 1", "Report", "End"]);
    expect(within(bar()).getByRole("button", { name: t("shell.bar.map") })).toHaveAttribute("aria-pressed", "true");

    await openOrders(user);
    expect(screen.getByRole("complementary", { name: "Orders" })).toBeVisible();
    expect(within(bar()).getByRole("button", { name: /^Orders/u })).toHaveAttribute("aria-pressed", "true");
    expect(within(bar()).getByRole("button", { name: t("shell.bar.map") })).toHaveAttribute("aria-pressed", "false");
    // Pressing the shown card's button again closes it.
    await openOrders(user);
    expect(screen.queryByRole("complementary")).toBeNull();

    // Menu (top bar's right) opens its own dialog, not the card host.
    await user.click(within(top()).getByRole("button", { name: "Menu" }));
    const more = screen.getByRole("dialog", { name: "Menu" });
    expect(
      within(more.querySelector<HTMLElement>(".card-body")!)
        .getAllByRole("button")
        .map((button) => button.textContent)
    ).toEqual(["Settings", "Exit"]);
    expect(within(top()).getByRole("button", { name: "Menu" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.queryByRole("complementary")).toBeNull();
    await user.click(within(more).getByRole("button", { name: "Close" }));

    // Turn 1 of this record has no report yet; the scores show all the same.
    await user.click(within(bar()).getByRole("button", { name: "Report" }));
    expect(within(pane()).getByText(t("summary.firstTurn"))).toBeVisible();
    expect(within(pane()).getAllByRole("listitem").length).toBe(3);
    // Close and Map both give the screen back to the map.
    await user.click(within(pane()).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("complementary")).toBeNull();
    await user.click(within(bar()).getByRole("button", { name: "Report" }));
    await user.click(within(bar()).getByRole("button", { name: t("shell.bar.map") }));
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("lists Settings and Exit in Menu, and goes from Settings back to Menu", async () => {
    const scenario = spain();
    const bare: Scenario = { ...scenario, rules: { ...scenario.rules, economy: "none", recruitment: "none" } };
    const store = planningStore(initialGameState(scenario));
    const user = userEvent.setup();
    const registry = testRegistry();
    const plain = {
      ...registry,
      require: (id: Parameters<typeof registry.require>[0]) => ({ ...registry.require(id), scenario: bare })
    };
    render(
      <Provider store={store}>
        <RegistryContext value={plain}>
          <MemoryRouter initialEntries={["/orders"]}>
            <App />
          </MemoryRouter>
        </RegistryContext>
      </Provider>
    );
    await screen.findByRole("application", { name: /map/u });
    await user.click(within(top()).getByRole("button", { name: "Menu" }));
    expect(
      within(menu().querySelector<HTMLElement>(".card-body")!)
        .getAllByRole("button")
        .map((button) => button.textContent)
    ).toEqual(["Settings", "Exit"]);
    await user.click(within(menu()).getByRole("button", { name: t("shell.more.settings") }));
    expect(screen.getByRole("dialog", { name: t("shell.more.settings") })).toBeVisible();
    await user.click(within(menu()).getByRole("button", { name: "Menu" }));
    expect(screen.getByRole("dialog", { name: "Menu" })).toBeVisible();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens Settings as a card of Menu, with the map switches, and asks before leaving the game", async () => {
    const store = planningStore(initialGameState(spain()));
    const { user } = renderOrders(store);
    await screen.findByRole("application", { name: /map/u });
    const open = async (row: string): Promise<HTMLElement> => {
      await user.click(within(menu()).getByRole("button", { name: row }));
      return screen.getByRole("dialog", { name: row });
    };
    await user.click(within(top()).getByRole("button", { name: "Menu" }));
    const settings = await open("Settings");
    // Spain has rail; every map layer is one switch, Units first.
    expect(
      within(settings)
        .getAllByRole("switch")
        .map((input) => input.parentElement?.textContent)
    ).toEqual(["Units", "Districts", "Rail", "Roads", "Orders", "Battles"]);
    await user.click(within(settings).getByRole("switch", { name: t("shell.layer.units") }));
    expect(store.getState().mapLayers.chosen).not.toContain("units");
    expect(document.querySelector(".map-marker")).toBeNull();
    await user.click(within(settings).getByRole("switch", { name: t("shell.layer.units") }));
    expect(store.getState().mapLayers.chosen).toContain("units");
    await user.click(within(settings).getByRole("switch", { name: t("shell.layer.roads") }));
    expect(store.getState().mapLayers.chosen).toContain("roads");
    expect(document.querySelector(".road-layer")).not.toBeNull();
    // End turn reviews the orders first unless the player turns it off.
    const review = within(settings).getByRole("checkbox", { name: t("shell.settings.reviewOrders") });
    expect(review).toBeChecked();
    expect(within(settings).getByText(t("shell.settings.reviewOn"))).toBeVisible();
    await user.click(review);
    expect(store.getState().display.reviewOrders).toBe(false);
    expect(within(settings).getByText(t("shell.settings.reviewOff"))).toBeVisible();
    expect(within(settings).getByRole("radio", { name: t("shell.settings.standard") })).toBeChecked();
    await user.click(within(settings).getByRole("radio", { name: t("shell.settings.large") }));
    expect(store.getState().display.size).toBe("large");
    expect(within(settings).getAllByRole("slider").length).toBeGreaterThan(0);
    await user.click(within(settings).getByRole("button", { name: "Credits" }));
    expect(screen.getByRole("heading", { name: "Settings" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByRole("application", { name: /map/u })).toBeVisible();
    await user.click(within(top()).getByRole("button", { name: "Menu" }));
    await user.click(screen.getByRole("button", { name: t("shell.more.exit") }));
    expect(screen.getByRole("button", { name: t("shell.more.stay") })).toHaveFocus();
    await user.click(screen.getByRole("button", { name: t("shell.more.stay") }));
    await user.click(screen.getByRole("button", { name: t("shell.more.exit") }));
    await user.click(screen.getByRole("button", { name: "Leave" }));
    expect(store.getState().game.session.phase).toBe("idle");
  });

  it("opens Menu over the place card, takes the focus in, and gives it back to Menu on Escape", async () => {
    const store = planningStore(initialGameState(spain()));
    const { user } = renderOrders(store);
    await screen.findByRole("application", { name: /map/u });
    await user.click(region("madrid"));
    const place = screen.getByRole("complementary", { name: "Madrid" });
    const menuButton = within(top()).getByRole("button", { name: "Menu" });
    await user.click(menuButton);
    const dialog = screen.getByRole("dialog", { name: "Menu" });
    expect(dialog).toHaveAttribute("open");
    expect(within(dialog).getByRole("heading", { name: "Menu" })).toHaveFocus();
    await user.click(within(dialog).getByRole("button", { name: "Settings" }));
    expect(
      within(screen.getByRole("dialog", { name: "Settings" })).getByRole("heading", { name: "Settings" })
    ).toHaveFocus();
    // Escape belongs to the dialog: the place card underneath stays as it was.
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(menuButton).toHaveFocus();
    expect(screen.getByRole("complementary", { name: "Madrid" })).toBe(place);
    // Opened again, Menu starts at its list.
    await user.click(menuButton);
    expect(screen.getByRole("dialog", { name: "Menu" })).toBeVisible();
  });
});

describe("End turn", () => {
  it("opens the Orders card with no dialog, and Send orders ends the turn", async () => {
    const store = planningStore(initialGameState(spain()));
    const { user } = renderOrders(store);
    await screen.findByRole("application", { name: /map/u });
    await user.click(within(bar()).getByRole("button", { name: t("shell.bar.endTurn") }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "Orders" })).toBeVisible();
    expect(within(bar()).getByRole("button", { name: t("shell.bar.endTurn") })).toHaveAttribute("aria-pressed", "true");
    expect(within(pane()).getByText(/^No orders yet\./u)).toBeVisible();
    expect(store.getState().game.session.phase).toBe("planning");
    await user.click(within(pane()).getByRole("button", { name: t("orders.sendOrders") }));
    expect(store.getState().game.session.phase).not.toBe("planning");
  });

  it("sends the orders at once when Review orders before sending is off", async () => {
    const store = planningStore(initialGameState(spain()));
    store.dispatch(setReviewOrders(false));
    const { user } = renderOrders(store);
    await screen.findByRole("application", { name: /map/u });
    const end = within(bar()).getByRole("button", { name: t("shell.bar.endTurn") });
    expect(end).not.toHaveAttribute("aria-pressed");
    await user.click(end);
    expect(screen.queryByRole("complementary", { name: "Orders" })).toBeNull();
    expect(store.getState().game.session.phase).not.toBe("planning");
  });

  it("goes back to the map on Escape, the turn still being planned", async () => {
    const store = planningStore(initialGameState(spain()));
    const { user } = renderOrders(store);
    await screen.findByRole("application", { name: /map/u });
    await user.click(within(bar()).getByRole("button", { name: t("shell.bar.endTurn") }));
    expect(screen.getByRole("complementary", { name: "Orders" })).toBeVisible();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(store.getState().game.session.phase).toBe("planning");
  });
});

describe("the report card", () => {
  it("shows last turn's report by faction, the player's own first", async () => {
    const scenario = spain();
    const state = initialGameState(scenario);
    const theirs: SystemOutcome = {
      demoralized: false,
      factionId: faction("south"),
      fatigue: 1,
      kind: "fatigue",
      unitId: unit("south-granada-6")
    };
    const ours: SystemOutcome = {
      factionId: republic,
      kind: "build-completed",
      project: { buildingId: "fortifications" as BuildingId, kind: "building" },
      subTerritoryId: sub("barcelona")
    };
    const store = planningStore(state, undefined, [theirs, ours]);
    const { user } = renderOrders(store);
    await screen.findByRole("application", { name: /map/u });
    await user.click(within(bar()).getByRole("button", { name: "Report" }));
    const last = screen.getByRole("complementary", { name: "Report" });
    // The score is folded shut.
    const score = last.querySelector<HTMLDetailsElement>('details.fold[data-section="score"]')!;
    expect(score.querySelector("summary")).toHaveTextContent("Score");
    expect(score.open).toBe(false);
    const sections = [...last.querySelectorAll(".faction-report")].map(
      (section) => section.querySelector("h4")?.textContent
    );
    expect(sections[0]).toMatch(/^Republican Government \(you\)1 event$/u);
    expect(sections).toHaveLength(2);
  });
});

describe("a tap or a right-click opens the place card", () => {
  it("opens the place's card, with no menu or wheel, a long press does nothing more, and a click off every place closes it", async () => {
    const store = planningStore(initialGameState(spain()));
    renderOrders(store);
    await screen.findByRole("application", { name: /map/u });
    // At rest the card host is empty: the map fills the screen.
    expect(screen.queryByRole("complementary")).toBeNull();
    fireEvent.contextMenu(region("castilla-y-leon"), { clientX: 300, clientY: 200 });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(shapeIn(store).selectedTerritoryId).toBe("castilla-y-leon");
    expect(screen.getByRole("complementary", { name: "Castilla y Le\u00f3n" })).toBeVisible(); // wording-ok: name from the scenario or the app, not catalog wording
    vi.useFakeTimers();
    fireEvent.pointerDown(region("extremadura"), { clientX: 120, clientY: 300, pointerId: 1, pointerType: "touch" });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(shapeIn(store).selectedTerritoryId).toBe("castilla-y-leon");
    // A right-click off every territory, like a tap on the sea, closes the card.
    fireEvent.contextMenu(document.querySelector(".map-surface")!);
    expect(shapeIn(store).selectedTerritoryId).toBeUndefined();
    expect(screen.queryByRole("complementary")).toBeNull();
  });
});

describe("closing the card", () => {
  it("stays closed when closing it drops an open Move and clears its message", async () => {
    const state = initialGameState(spain());
    const own = Object.values(state.units)
      .filter((entry) => entry.factionId === republic && entry.territoryId === territory("madrid"))
      .map((entry) => entry.id);
    const store = planningStore(state, {
      feedback: { code: "stay-planned", order: "entrench", units: 1 },
      selectedTerritoryId: territory("madrid"),
      selectedUnitIds: own,
      stage: { orderKind: "move", step: "choose-destination" }
    });
    const { user } = renderOrders(store);
    await screen.findByRole("application", { name: /map/u });
    expect(document.querySelector(".card-host")).not.toBeNull();
    await user.click(within(bar()).getByRole("button", { name: t("shell.bar.map") }));
    const session = store.getState().game.session;
    expect(
      session.phase === "planning"
        ? [shapeOf(session).stage, session.draft.feedback, session.draft.cursor.subject]
        : "?"
    ).toEqual([undefined, undefined, undefined]);
    expect(document.querySelector(".card-host")).toBeNull();
  });
});

describe("the card host", () => {
  it("marks a full card (the turn report's phone box) and leaves others unmarked", () => {
    const { rerender } = render(
      <CardHost card={{ body: <p>Body</p>, full: true, tall: true, title: "Report" }} onClose={vi.fn()} />
    );
    expect(screen.getByRole("complementary", { name: "Report" })).toHaveAttribute("data-full", "true");
    rerender(<CardHost card={{ body: <p>Body</p>, tall: true, title: "Report" }} onClose={vi.fn()} />);
    expect(screen.getByRole("complementary", { name: "Report" })).toHaveAttribute("data-full", "false");
  });

  it("shows a card's title, back link, body and footer, and closes", async () => {
    const onBack = vi.fn();
    const onClose = vi.fn();
    render(
      <CardHost
        card={{
          back: { label: "Madrid", onBack },
          body: <p>Body</p>,
          bodyFocusable: true,
          footer: <button type="button">Go</button>,
          tall: true,
          title: "Card"
        }}
        onClose={onClose}
      />
    );
    const host = screen.getByRole("complementary", { name: "Card" });
    expect(host).toHaveAttribute("data-tall", "true");
    expect(host.querySelector(".card-body")).toHaveAttribute("tabindex", "0");
    expect(within(host).getByRole("button", { name: "Go" })).toBeVisible();
    await userEvent.click(within(host).getByRole("button", { name: "Madrid" }));
    expect(onBack).toHaveBeenCalledTimes(1);
    await userEvent.click(within(host).getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shrinks to one bar while it has a focus line, mounting no body, and is empty with no card", () => {
    const { rerender } = render(
      <CardHost
        card={{
          back: { label: "Madrid", onBack: vi.fn() },
          body: <p>Body</p>,
          focus: <span>Choose a place.</span>,
          title: "Card"
        }}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByRole("status")).toHaveTextContent("Choose a place."); // wording-ok: amounts, dates, counts and labels formatted from scenario data and plurals
    expect(screen.queryByText("Body")).toBeNull();
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Madrid" })).toBeNull();
    expect(screen.getByRole("complementary", { name: "Card" })).toHaveAttribute("data-focus", "true");
    rerender(<CardHost card={undefined} onClose={vi.fn()} />);
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("gives a new card the focus its opener held, and leaves focus where it still is", () => {
    const { rerender } = render(
      <CardHost card={{ body: <button type="button">Move</button>, title: "Madrid" }} onClose={vi.fn()} />
    );
    screen.getByRole("button", { name: "Move" }).focus();
    // The next card replaces the button that opened it: focus goes to its title.
    rerender(
      <CardHost card={{ body: <button type="button">Castilla</button>, title: "Move from Madrid" }} onClose={vi.fn()} />
    );
    expect(screen.getByRole("heading", { name: t("card.targetsMove", { place: "Madrid" }) })).toHaveFocus();
    // Focus on a control that stays (Close) stays there.
    screen.getByRole("button", { name: "Close" }).focus();
    rerender(
      <CardHost card={{ body: <button type="button">Castilla</button>, title: "Attack Castilla" }} onClose={vi.fn()} />
    );
    expect(screen.getByRole("button", { name: "Close" })).toHaveFocus();
  });
});

/** Menu's dialog, open until its Close or Escape, over a screen whose Escape would leave. */
function MenuOverScreen({ leave }: { readonly leave: () => void }): JSX.Element {
  const [open, setOpen] = useState(true);
  useEscape(true, leave);
  return (
    <MenuDialog
      onClose={() => {
        setOpen(false);
      }}
      open={open}
      page={{ body: <p>Rows</p>, title: "Menu" }}
    />
  );
}

describe("Escape", () => {
  it("keeps Escape inside Menu's dialog: it closes Menu, and the window never hears it", async () => {
    // In a browser React removes the dialog's content between the listeners, before the window's
    // Escape (useEscape) could see the key came from inside; so the key must not reach the window.
    const leave = vi.fn();
    const heard = vi.fn();
    const listen = (event: KeyboardEvent): void => {
      if (event.key === "Escape") heard();
    };
    window.addEventListener("keydown", listen);
    try {
      render(
        <Provider store={testStore()}>
          <MenuOverScreen leave={leave} />
        </Provider>
      );
      screen.getByRole("heading", { name: "Menu" }).focus();
      await userEvent.keyboard("{Escape}");
      expect(screen.queryByRole("heading", { name: "Menu" })).toBeNull();
      expect(heard).not.toHaveBeenCalled();
      expect(leave).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener("keydown", listen);
    }
  });

  it("calls back only while active, and not from inside a dialog", async () => {
    const leave = vi.fn();
    render(
      <>
        <div aria-modal="true" role="dialog">
          <button type="button">OK</button>
        </div>
        <div data-own-escape="true">
          <button type="button">Menu item</button>
        </div>
      </>
    );
    const { rerender } = renderHook(
      ({ active }) => {
        useEscape(active, leave);
      },
      { initialProps: { active: false } }
    );
    await userEvent.keyboard("{Escape}");
    expect(leave).not.toHaveBeenCalled();
    rerender({ active: true });
    await userEvent.keyboard("a{Escape}");
    expect(leave).toHaveBeenCalledTimes(1);
    screen.getByRole("button", { name: "OK" }).focus();
    await userEvent.keyboard("{Escape}");
    expect(leave).toHaveBeenCalledTimes(1);
    // The game menu closes itself on Escape.
    screen.getByRole("button", { name: "Menu item" }).focus();
    await userEvent.keyboard("{Escape}");
    expect(leave).toHaveBeenCalledTimes(1);
  });

  it("leaves an Escape that something already used (an open tooltip) alone", async () => {
    const leave = vi.fn();
    render(
      <IconTip name="Men" note="Soldiers.">
        M
      </IconTip>
    );
    renderHook(() => {
      useEscape(true, leave);
    });
    const icon = screen.getByRole("button", { name: t("common.iconTip", { name: "Men" }) });
    await userEvent.click(icon);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(leave).not.toHaveBeenCalled();
    // With no note open, the same key still leaves.
    await userEvent.keyboard("{Escape}");
    expect(leave).toHaveBeenCalledTimes(1);
  });
});

describe("the top bar's turn chip, World and Funds", () => {
  it("opens the turn's card with the casualties and the goal, and World with every side's standing", async () => {
    const state = {
      ...initialGameState(spain()),
      casualties: { [republic]: 1200, [faction("north")]: 0, [faction("south")]: 800 }
    };
    const store = planningStore(state);
    const { user } = renderOrders(store);
    await screen.findByRole("application", { name: /map/u });
    const chip = within(top()).getByRole("button", { name: "REP 2 \u00b7 Early August 1936" }); // wording-ok: amounts, dates, counts and labels formatted from scenario data and plurals
    expect(chip).toHaveTextContent(/^REP 2 \u00b7 Early August 1936$/u);
    await user.click(chip);
    expect(chip).toHaveAttribute("aria-pressed", "true");
    const turn = screen.getByRole("complementary", {
      name: `${t("calendar.turn", { turn: 2 })} · ${t("calendar.early", { month: t("calendar.month.8"), year: "1936" })}`
    });
    expect(within(turn).getByText(t("shell.turn.men", { men: "2,000" }))).toBeVisible();
    // Only the sides that have lost men, then the total.
    expect(
      within(turn)
        .getAllByRole("row")
        .map((row) => row.textContent)
    ).toEqual(["Republican Government1,200", "Southern Insurgent Command800", `${t("shell.turn.allSides")}2,000`]); // wording-ok: amounts, dates, counts and labels formatted from scenario data and plurals
    expect(within(turn).getByRole("heading", { name: t("shell.turn.goal") })).toBeVisible();
    // Spain's goal, condition by condition, each with whether it holds; no share meters.
    expect([...turn.querySelectorAll(".goal-list li")].map((item) => item.textContent)).toEqual([
      t("goals.now", { held: "6", text: `○${t("goals.notHeld")}: ${t("goals.holdsCount", { count: 10 })}` }),
      "\u2713Done: hold Madrid" // wording-ok: amounts, dates, counts and labels formatted from scenario data and plurals
    ]);
    expect(turn.querySelectorAll("meter")).toHaveLength(0);
    await user.click(within(top()).getByRole("button", { name: t("shell.top.world") }));
    const sides = screen.getByRole("complementary", { name: t("shell.top.world") });
    // Shipped Spain has a Manifest block, so World opens on Manifest; Standing is one tap away.
    expect(within(sides).getByRole("tab", { name: "Manifest" })).toHaveAttribute("aria-selected", "true");
    await user.click(within(sides).getByRole("tab", { name: t("shell.world.standing") }));
    expect(within(sides).getAllByRole("listitem")).toHaveLength(3);
    expect(within(top()).getByRole("button", { name: t("shell.top.world") })).toHaveAttribute("aria-pressed", "true");
    await user.click(within(top()).getByRole("button", { name: t("shell.top.world") }));
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("says no one has fallen before any battle", async () => {
    const store = planningStore(initialGameState(spain()));
    const { user } = renderOrders(store);
    await screen.findByRole("application", { name: /map/u });
    await user.click(within(top()).getByRole("button", { name: /^REP 2 /u }));
    expect(within(pane()).getByText(t("shell.turn.noCasualties"))).toBeVisible();
    expect(within(pane()).queryByRole("table")).toBeNull();
  });

  it("opens a place from a territory row of the Funds detail, and closes the detail", async () => {
    const store = planningStore(initialGameState(spain()));
    const { user } = renderOrders(store);
    await screen.findByRole("application", { name: /map/u });
    await user.click(within(top()).getByRole("button", { name: /^Funds /u }));
    const detail = screen.getByRole("region", { name: "Funds detail" });
    expect(detail).not.toHaveTextContent(/ now /u);
    await user.click(within(detail).getByRole("button", { name: "Madrid" }));
    expect(screen.queryByRole("region", { name: "Funds detail" })).toBeNull();
    expect(screen.getByRole("complementary", { name: "Madrid" })).toBeVisible();
    expect(shapeIn(store).selectedTerritoryId).toBe("madrid");
  });
});

describe("a tapped stack opens on the map into its units", () => {
  it("shows each unit with its NATO marker, glows the selected ones, and ticks them as the card does", async () => {
    const store = planningStore(initialGameState(spain()));
    const { user } = renderOrders(store);
    await screen.findByRole("application", { name: /map/u });
    expect(screen.queryByRole("group", { name: /^Units in/u })).toBeNull();
    await user.click(region("madrid"));
    const stack = screen.getByRole("group", { name: t("shell.map.stack", { place: "Madrid" }) });
    const own = within(stack).getAllByRole("button");
    expect(own.length).toBeGreaterThan(1);
    expect(stack.querySelectorAll(".nato-marker").length).toBeGreaterThanOrEqual(own.length);
    // Nothing is ticked on opening; a tap ticks and glows a unit.
    const selected = (): readonly string[] => {
      const session = store.getState().game.session;
      return session.phase === "planning" ? shapeOf(session).selectedUnitIds : [];
    };
    const glowing = (): readonly string[] =>
      [...document.querySelectorAll<HTMLElement>('.unit-stack [data-selected="true"]')]
        .map((element) => element.dataset["unitId"] ?? "")
        .sort();
    expect(glowing()).toEqual([...selected()].sort());
    expect(selected()).toEqual([]);
    const first = own.find((button) => button.getAttribute("aria-pressed") === "false")!;
    const unitId = first.dataset["unitId"]!;
    const button = (): HTMLElement => document.querySelector<HTMLElement>(`.unit-stack [data-unit-id="${unitId}"]`)!;
    await user.click(first);
    expect(button()).toHaveAttribute("aria-pressed", "true");
    expect(selected()).toContain(unitId);
    expect(glowing()).toEqual([...selected()].sort());
    await user.click(button());
    expect(selected()).not.toContain(unitId);
    // The card stays on the place: the tap ticked a unit, not another place.
    expect(screen.getByRole("complementary", { name: "Madrid" })).toBeVisible();
    // Enter on the unit, as a keyboard user would, ticks it again.
    button().focus();
    await user.keyboard("{Enter}");
    expect(button()).toHaveAttribute("aria-pressed", "true");
    expect(selected()).toContain(unitId);
  });

  it("shows another side's units as pictures, which open their place like the marker", async () => {
    const store = planningStore(initialGameState(spain()));
    const { user } = renderOrders(store);
    await screen.findByRole("application", { name: /map/u });
    await user.click(region("castilla-y-leon"));
    const stack = screen.getByRole("group", { name: t("shell.map.stack", { place: "Castilla y León" }) });
    expect(within(stack).queryAllByRole("button")).toEqual([]);
    const pictures = within(stack).getAllByRole("img");
    expect(pictures.length).toBeGreaterThan(0);
    await user.click(pictures[0]!);
    expect(shapeIn(store).selectedTerritoryId).toBe("castilla-y-leon");
  });
});
