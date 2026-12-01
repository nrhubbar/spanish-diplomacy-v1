import { act, cleanup, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../../main/app";
import { initialGameState } from "../../main/engine/resolution";
import type { BuildingId, GameState, Scenario, SubTerritoryId, SystemOutcome, UnitTypeId } from "../../main/engine/types";
import { RegistryContext } from "../../main/hooks";
import { outcomesSeen, turnRecord } from "../../main/game/service";
import { CardHost } from "../../main/screens/shell/CardHost";
import { useEscape } from "../../main/screens/shell/useEscape";
import type { Session } from "../../main/state/session";
import { faction, spain, spainId, territory, testRegistry, testStore, unit, testGame } from "../support";
import { draftOf, type DraftShape, shapeOf } from "../drafts";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const republic = faction("republic");
const sub = (id: string): SubTerritoryId => id as SubTerritoryId;

function planningStore(state: GameState, shape: DraftShape = { selectedUnitIds: [] }, history?: Parameters<typeof turnRecord>[2], scenario: Scenario = spain()) {
  const game = {
    assignments: { [faction("north")]: "computer" as const, [republic]: "local-human" as const, [faction("south")]: "computer" as const },
    history: history === undefined ? [] : [{ outcomes: outcomesSeen(turnRecord(scenario, state, history), republic), turnNumber: state.turnNumber }],
    ready: [], scenarioId: spainId, gameId: testGame,
    // Turn 2: the Briefing opens by itself only on turn 1.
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
/** U-6: the bottom bar, named for the side at the screen. */
const bar = (): HTMLElement => screen.getByRole("navigation", { name: "Republican Government" });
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

describe("U-6, U-7: the bottom bar and the card host", () => {
  it("opens Orders, Report and More, with the Orders count, and closes on Map", async () => {
    const store = planningStore(initialGameState(spain()), { recruits: [{ factionId: republic, kind: "recruit", territoryId: territory("valencia"), unitTypeId: "militia-column" as UnitTypeId }], selectedUnitIds: [] });
    const { user } = renderOrders(store);
    await screen.findByRole("application", { name: /map/u });
    // At rest: the map alone, Map pressed, and the Orders count (one Recruit order given).
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(within(bar()).getAllByRole("button").map((button) => button.textContent)).toEqual(["Map", "Orders 1", "Report", "More", "End turn"]);
    expect(within(bar()).getByRole("button", { name: "Map" })).toHaveAttribute("aria-pressed", "true");

    await openOrders(user);
    expect(screen.getByRole("complementary", { name: "Orders" })).toBeVisible();
    expect(within(bar()).getByRole("button", { name: /^Orders/u })).toHaveAttribute("aria-pressed", "true");
    expect(within(bar()).getByRole("button", { name: "Map" })).toHaveAttribute("aria-pressed", "false");
    // Pressing the shown card's button again closes it.
    await openOrders(user);
    expect(screen.queryByRole("complementary")).toBeNull();

    await user.click(within(bar()).getByRole("button", { name: "More" }));
    const more = screen.getByRole("complementary", { name: "More" });
    expect(within(more.querySelector<HTMLElement>(".card-body")!).getAllByRole("button").map((button) => button.textContent)).toEqual(["Rules", "Legend", "Map layers", "Settings", "Briefing", "Exit game"]);
    expect(within(bar()).getByRole("button", { name: "More" })).toHaveAttribute("aria-pressed", "true");

    // Turn 1 of this record has no report yet; the scores show all the same.
    await user.click(within(bar()).getByRole("button", { name: "Report" }));
    expect(within(pane()).getByText("This is the first turn: there is no report yet.")).toBeVisible();
    expect(within(pane()).getAllByRole("listitem").length).toBe(3);
    // Close and Map both give the screen back to the map.
    await user.click(within(pane()).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("complementary")).toBeNull();
    await user.click(within(bar()).getByRole("button", { name: "Report" }));
    await user.click(within(bar()).getByRole("button", { name: "Map" }));
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("lists the Briefing, Settings and Exit game in More, and goes from the Briefing back to More", async () => {
    const scenario = spain();
    const bare: Scenario = { ...scenario, rules: { ...scenario.rules, economy: "none", recruitment: "none" } };
    const store = planningStore(initialGameState(scenario));
    const user = userEvent.setup();
    const registry = testRegistry();
    const plain = { ...registry, require: (id: Parameters<typeof registry.require>[0]) => ({ ...registry.require(id), scenario: bare }) };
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
    await user.click(within(bar()).getByRole("button", { name: "More" }));
    expect(within(pane().querySelector<HTMLElement>(".card-body")!).getAllByRole("button").map((button) => button.textContent)).toEqual(["Rules", "Legend", "Map layers", "Settings", "Briefing", "Exit game"]);
    await user.click(within(pane()).getByRole("button", { name: "Briefing" }));
    expect(screen.getByRole("complementary", { name: "Briefing" })).toBeVisible();
    await user.click(within(pane()).getByRole("button", { name: "More" }));
    expect(screen.getByRole("complementary", { name: "More" })).toBeVisible();
    await user.click(within(bar()).getByRole("button", { name: "More" }));
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("opens Rules, Legend, Map layers and Settings as cards of More, and asks before leaving the game", async () => {
    const store = planningStore(initialGameState(spain()));
    const { user } = renderOrders(store);
    await screen.findByRole("application", { name: /map/u });
    const open = async (row: string): Promise<HTMLElement> => {
      await user.click(within(pane()).getByRole("button", { name: row }));
      return screen.getByRole("complementary", { name: row });
    };
    await user.click(within(bar()).getByRole("button", { name: "More" }));
    // U-27: six lines, with the scenario's own numbers.
    const rules = await open("Rules");
    expect(within(rules).getAllByRole("listitem")).toHaveLength(6);
    await user.click(within(rules).getByRole("button", { name: "More" }));
    const legend = await open("Legend");
    expect(within(legend).getByText(/^Units: how many, attack-defence$/u)).toBeVisible();
    await user.click(within(legend).getByRole("button", { name: "More" }));
    const layers = await open("Map layers");
    // Spain has rail; every layer is one switch.
    expect(within(layers).getAllByRole("switch").map((input) => input.parentElement?.textContent)).toEqual(["Districts", "Rail", "Roads", "Order lines", "Battles"]);
    await user.click(within(layers).getByRole("switch", { name: "Roads" }));
    expect(store.getState().mapLayers.chosen).toContain("roads");
    expect(document.querySelector(".road-layer")).not.toBeNull();
    await user.click(within(layers).getByRole("button", { name: "More" }));
    const settings = await open("Settings");
    expect(within(settings).getByRole("radio", { name: "Standard" })).toBeChecked();
    await user.click(within(settings).getByRole("radio", { name: "Large" }));
    expect(store.getState().display.size).toBe("large");
    expect(within(settings).getAllByRole("slider").length).toBeGreaterThan(0);
    await user.click(within(settings).getByRole("button", { name: "Sources and credits" }));
    expect(screen.getByRole("heading", { name: "Settings" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByRole("application", { name: /map/u })).toBeVisible();
    await user.click(within(bar()).getByRole("button", { name: "More" }));
    await user.click(screen.getByRole("button", { name: "Exit game" }));
    expect(screen.getByRole("button", { name: "Stay" })).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Stay" }));
    await user.click(screen.getByRole("button", { name: "Exit game" }));
    await user.click(screen.getByRole("button", { name: "Leave" }));
    expect(store.getState().game.session.phase).toBe("idle");
  });
});

describe("U-17, U-18: End turn", () => {
  it("opens the Orders card with no dialog, and Send orders ends the turn", async () => {
    const store = planningStore(initialGameState(spain()));
    const { user } = renderOrders(store);
    await screen.findByRole("application", { name: /map/u });
    await user.click(within(bar()).getByRole("button", { name: "End turn" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "Orders" })).toBeVisible();
    expect(within(bar()).getByRole("button", { name: "End turn" })).toHaveAttribute("aria-pressed", "true");
    expect(within(pane()).getByText(/^No orders yet\./u)).toBeVisible();
    expect(store.getState().game.session.phase).toBe("planning");
    await user.click(within(pane()).getByRole("button", { name: "Send orders" }));
    expect(store.getState().game.session.phase).not.toBe("planning");
  });

  it("goes back to the map on Escape, the turn still being planned", async () => {
    const store = planningStore(initialGameState(spain()));
    const { user } = renderOrders(store);
    await screen.findByRole("application", { name: /map/u });
    await user.click(within(bar()).getByRole("button", { name: "End turn" }));
    expect(screen.getByRole("complementary", { name: "Orders" })).toBeVisible();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(store.getState().game.session.phase).toBe("planning");
  });
});

describe("U3: the report card", () => {
  it("shows last turn's report by faction, the player's own first", async () => {
    const scenario = spain();
    const state = initialGameState(scenario);
    const theirs: SystemOutcome = { demoralized: false, factionId: faction("south"), fatigue: 1, kind: "fatigue", unitId: unit("south-granada-6") };
    const ours: SystemOutcome = { factionId: republic, kind: "build-completed", project: { buildingId: "fortifications" as BuildingId, kind: "building" }, subTerritoryId: sub("barcelona") };
    const store = planningStore(state, undefined, [theirs, ours]);
    const { user } = renderOrders(store);
    await screen.findByRole("application", { name: /map/u });
    await user.click(within(bar()).getByRole("button", { name: "Report" }));
    const last = screen.getByRole("complementary", { name: "Report" });
    expect(within(last).getByRole("heading", { name: "Score" })).toBeVisible();
    const sections = [...last.querySelectorAll(".faction-report")].map((section) => section.querySelector("h4")?.textContent);
    expect(sections[0]).toMatch(/^Republican Government \(you\)1 event$/u);
    expect(sections).toHaveLength(2);
  });
});

describe("U-8, U-10: a tap or a right-click opens the place card", () => {
  it("opens the place's card, with no menu or wheel, a long press does nothing more, and a click off every place closes it", async () => {
    const store = planningStore(initialGameState(spain()));
    renderOrders(store);
    await screen.findByRole("application", { name: /map/u });
    // At rest the card host is empty: the map fills the screen (U-7).
    expect(screen.queryByRole("complementary")).toBeNull();
    fireEvent.contextMenu(region("castilla-y-leon"), { clientX: 300, clientY: 200 });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(shapeIn(store).selectedTerritoryId).toBe("castilla-y-leon");
    expect(screen.getByRole("complementary", { name: "Castilla y Le\u00f3n" })).toBeVisible();
    vi.useFakeTimers();
    fireEvent.pointerDown(region("extremadura"), { clientX: 120, clientY: 300, pointerId: 1, pointerType: "touch" });
    act(() => { vi.advanceTimersByTime(1000); });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(shapeIn(store).selectedTerritoryId).toBe("castilla-y-leon");
    // A right-click off every territory, like a tap on the sea, closes the card (U-10).
    fireEvent.contextMenu(document.querySelector(".map-surface")!);
    expect(shapeIn(store).selectedTerritoryId).toBeUndefined();
    expect(screen.queryByRole("complementary")).toBeNull();
  });
});

describe("closing the card (U-7)", () => {
  it("stays closed when closing it drops an open Move and clears its message", async () => {
    const state = initialGameState(spain());
    const own = Object.values(state.units).filter((entry) => entry.factionId === republic && entry.territoryId === territory("madrid")).map((entry) => entry.id);
    const store = planningStore(state, { feedback: { code: "stay-planned", order: "entrench", units: 1 }, selectedTerritoryId: territory("madrid"), selectedUnitIds: own, stage: { orderKind: "move", step: "choose-destination" } });
    const { user } = renderOrders(store);
    await screen.findByRole("application", { name: /map/u });
    expect(document.querySelector(".card-host")).not.toBeNull();
    await user.click(within(bar()).getByRole("button", { name: "Map" }));
    const session = store.getState().game.session;
    expect(session.phase === "planning" ? [shapeOf(session).stage, session.draft.feedback, session.draft.cursor.subject] : "?").toEqual([undefined, undefined, undefined]);
    expect(document.querySelector(".card-host")).toBeNull();
  });
});

describe("the card host (U-7)", () => {
  it("shows a card's title, back link, body and footer, and closes", async () => {
    const onBack = vi.fn();
    const onClose = vi.fn();
    render(<CardHost card={{ back: { label: "Madrid", onBack }, body: <p>Body</p>, bodyFocusable: true, footer: <button type="button">Go</button>, tall: true, title: "Card" }} onClose={onClose} />);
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
    const { rerender } = render(<CardHost card={{ back: { label: "Madrid", onBack: vi.fn() }, body: <p>Body</p>, focus: <span>Choose a place.</span>, title: "Card" }} onClose={vi.fn()} />);
    expect(screen.getByRole("status")).toHaveTextContent("Choose a place.");
    expect(screen.queryByText("Body")).toBeNull();
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Madrid" })).toBeNull();
    expect(screen.getByRole("complementary", { name: "Card" })).toHaveAttribute("data-focus", "true");
    rerender(<CardHost card={undefined} onClose={vi.fn()} />);
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("gives a new card the focus its opener held, and leaves focus where it still is (B3)", () => {
    const { rerender } = render(<CardHost card={{ body: <button type="button">Move</button>, title: "Madrid" }} onClose={vi.fn()} />);
    screen.getByRole("button", { name: "Move" }).focus();
    // The next card replaces the button that opened it: focus goes to its title.
    rerender(<CardHost card={{ body: <button type="button">Castilla</button>, title: "Move from Madrid" }} onClose={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "Move from Madrid" })).toHaveFocus();
    // Focus on a control that stays (Close) stays there.
    screen.getByRole("button", { name: "Close" }).focus();
    rerender(<CardHost card={{ body: <button type="button">Castilla</button>, title: "Attack Castilla" }} onClose={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Close" })).toHaveFocus();
  });
});

describe("Escape (N6, U-7)", () => {
  it("calls back only while active, and not from inside a dialog", async () => {
    const leave = vi.fn();
    render(<><div aria-modal="true" role="dialog"><button type="button">OK</button></div><div data-own-escape="true"><button type="button">Menu item</button></div></>);
    const { rerender } = renderHook(({ active }) => { useEscape(active, leave); }, { initialProps: { active: false } });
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
});
