// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { JSX } from "react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { compile } from "sass";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { preloadLazyScreens } from "../support/lazyScreens";
import { noticeText } from "../../main/notifications/notices";
import { t } from "../../main/i18n";
import "../../main/i18n/en/feedback";
import "../../main/i18n/en/home";
import { App } from "../../main/app";
import { ErrorBoundary } from "../../main/components/ErrorBoundary";
import { RegistryContext } from "../../main/hooks";
import { endTurn, openSetup, startGame } from "../../main/state/gameActions";
import { addInfoNotification } from "../../main/state/notificationSlice";
import { seedNextGame, testRegistry, testStore } from "../support/support";
import "../../main/i18n/en/app";
import "../../main/i18n/en/summary";
import "../../main/i18n/en/card";
import "../../main/i18n/en/orders";

// The app's lazy screens, loaded before any test looks for one.
beforeAll(preloadLazyScreens);

// These flows play on a wide screen: the card is docked right and keeps its body while a
// destination is chosen (`dockedQuery`). The phone's bar is tested in `shellScreens.test.tsx`.
beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    addEventListener: vi.fn(),
    matches: true,
    media: query,
    removeEventListener: vi.fn()
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

function renderApp(path = "/", store = testStore()) {
  const user = userEvent.setup();
  render(
    <Provider store={store}>
      <RegistryContext value={testRegistry()}>
        <MemoryRouter initialEntries={[path]}>
          <App />
        </MemoryRouter>
      </RegistryContext>
    </Provider>
  );
  return { store, user };
}

const region = (territoryId: string): Element => {
  const element = document.querySelector(`.map-region[data-territory-id="${territoryId}"]`);
  if (element === null) throw new Error(`No region ${territoryId}`);
  return element;
};

/** The planning pane, whichever view it shows (its name is the view's title). */
const thePane = (): HTMLElement => {
  const element = document.querySelector<HTMLElement>(".card-host");
  if (element === null) throw new Error("No pane");
  return element;
};

/** End turn opens the Orders card, whose Send orders ends the turn. */
async function endTheTurn(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("button", { name: "End" }));
  await user.click(within(thePane()).getByRole("button", { name: "Send" }));
}

async function startDefaultGame(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Local" }));
  await user.click(screen.getByRole("button", { name: /^Start/u }));
  await screen.findByRole("application", { name: /map/ });
}

describe("application flow", () => {
  afterEach(cleanup);

  it("plays a full turn: open a place, move, end the turn, and continue", async () => {
    const { user } = renderApp();
    expect(screen.getByRole("heading", { name: "Spirit of Hegemony" })).toBeVisible(); // wording-ok: name from the scenario or the app, not catalog wording
    await user.click(screen.getByRole("button", { name: "Local" }));
    expect(screen.getByRole("heading", { name: t("app.setup.title") })).toBeVisible();
    expect(screen.queryByRole("option", { name: /Online Player/ })).toBeNull();
    expect(screen.queryByText(/online/iu)).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Start/u }));
    await screen.findByRole("application", { name: /map/ });
    expect(
      screen.getByRole("heading", { level: 1, name: t("orders.screenLabel", { side: "Republican Government" }) })
    ).toBeInTheDocument();
    expect(screen.getByRole("banner", { name: /^Republican Government, Turn 1 . Late July 1936$/ })).toBeVisible();

    await user.click(region("madrid"));
    const pane = screen.getByRole("complementary", { name: "Madrid" });
    // One Units section, open with nothing ticked; Tick all, then Move or attack under the units.
    await user.click(within(pane).getByRole("button", { name: /^Tick all \d+$/u }));
    await user.click(within(pane).getByRole("button", { name: t("card.rowMove") }));
    expect(within(pane).getByRole("list", { name: t("card.targetsMove", { place: "Madrid" }) })).toBeVisible();
    expect(document.querySelectorAll(".pin-layer .target-pin").length).toBeGreaterThan(0);
    // A tap off the targets changes nothing; a tap on one opens its forecast.
    await user.click(region("galicia"));
    expect(within(pane).getByRole("list", { name: t("card.targetsMove", { place: "Madrid" }) })).toBeVisible();
    // A tap on a target gives the order at once.
    await user.click(region("castilla-la-mancha"));
    // The Orders button counts the orders given.
    expect(screen.getByRole("button", { name: /^Orders [1-9]\d*$/u })).toBeVisible();
    expect(document.querySelectorAll('[data-route-kind="planned"]')).toHaveLength(1);
    await endTheTurn(user);
    // The route follows the session in an effect, so the results screen can take a moment.
    expect(await screen.findByRole("heading", { level: 1, name: "Turn resolution" })).toBeVisible();
    const report = await screen.findByRole("complementary", { name: "Turn report" });
    expect(within(report).getByRole("heading", { name: "What happened" })).toBeVisible();
    expect(report.querySelector('details.fold[data-section="score"] summary')).toHaveTextContent("Score");
    expect(report.querySelectorAll(".score-list meter").length).toBeGreaterThan(0);
    await user.click(screen.getByRole("button", { name: "Plan" }));
    await screen.findByRole("application", { name: /map/ });
    expect(screen.getByRole("banner", { name: /Turn 2 . Early August 1936/ })).toBeVisible();
  });

  it("hands the device between local players without revealing orders, then shows the results", async () => {
    const { user } = renderApp();
    await user.click(screen.getByRole("button", { name: "Local" }));
    await user.selectOptions(screen.getByLabelText("Player", { selector: "#actor-north" }), "local-human");
    await user.click(screen.getByRole("button", { name: /^Start/u }));
    expect(
      screen.getByRole("heading", { name: t("app.handoff.title", { side: "Republican Government" }) })
    ).toBeVisible();
    await user.click(
      screen.getByRole("button", { name: t("app.handoff.continue", { side: "Republican Government" }) })
    );
    await endTheTurn(user);
    expect(
      screen.getByRole("heading", { name: t("app.handoff.title", { side: "Northern Insurgent Command" }) })
    ).toBeVisible();
    expect(screen.getByText(/Republican Government has submitted its orders/)).toBeVisible();
    expect(screen.queryByText(/Madrid/)).not.toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: t("app.handoff.continue", { side: "Northern Insurgent Command" }) })
    );
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: t("orders.screenLabel", { side: "Northern Insurgent Command" })
      })
    ).toBeInTheDocument();
    await endTheTurn(user);
    // Awaited by design, as in the first test: the session guard redirects with <Navigate> (an
    // effect, so one render is empty) and the results screen is lazy, so it may suspend once.
    expect(await screen.findByRole("heading", { level: 1, name: "Turn resolution" })).toBeInTheDocument();
    expect(await screen.findByRole("complementary", { name: "Turn report" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Plan" })).toBeVisible();
  });

  it("plays an all-computer game straight to the turn report", async () => {
    const { user } = renderApp();
    await user.click(screen.getByRole("button", { name: "Local" }));
    await user.selectOptions(screen.getByLabelText("Player", { selector: "#actor-republic" }), "computer");
    // A fixed game seed (the setup draws it from Math.random), so the game cannot end on turn 2.
    const random = vi.spyOn(Math, "random").mockReturnValue(0.5);
    await user.click(screen.getByRole("button", { name: /^Start/u }));
    random.mockRestore();
    expect(await screen.findByRole("heading", { level: 1, name: "Turn resolution" })).toBeVisible();
    // The header renders at once; the pane with the report waits for the map assets, which each
    // new store loads asynchronously. Wait for the report, not just the heading.
    await screen.findByRole("complementary", { name: "Turn report" });
    await user.click(screen.getByRole("button", { name: "Plan" }));
    expect(await screen.findByRole("banner", { name: /^Turn 2/ })).toBeVisible();
    expect(screen.getByRole("heading", { level: 1, name: "Turn resolution" })).toBeInTheDocument();
    expect(await screen.findByRole("complementary", { name: "Turn report" })).toBeVisible();
  });

  it("plays the fixture scenario to a victory and starts again", async () => {
    const { user } = renderApp();
    await user.click(screen.getByRole("button", { name: "Local" }));
    await user.selectOptions(screen.getByLabelText("Scenario"), "tiny-front");
    // A second local player who holds keeps the outcome independent of computer play and dice.
    await user.selectOptions(screen.getByLabelText("Player", { selector: "#actor-blue" }), "local-human");
    await user.click(screen.getByRole("button", { name: /^Start/u }));
    await user.click(screen.getByRole("button", { name: t("app.handoff.continue", { side: "Red League" }) }));
    await screen.findByRole("application", { name: /map/ });
    await user.click(region("westfold"));
    await user.click(screen.getByRole("button", { name: /^Tick all \d+$/u }));
    await user.click(screen.getByRole("button", { name: t("card.rowMove") }));
    await user.click(region("lowlands"));
    await endTheTurn(user);
    await user.click(await screen.findByRole("button", { name: t("app.handoff.continue", { side: "Blue Union" }) }));
    await endTheTurn(user);
    expect(
      await screen.findByRole("heading", { level: 1, name: t("summary.wins", { winners: "Red League" }) })
    ).toBeVisible();
    expect(screen.getByText(t("summary.wonGoal", { count: 1, winners: "Red League" }))).toBeVisible();
    expect(screen.queryByRole("button", { name: "Plan" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "New" }));
    // The route follows the session a moment later; wait for it rather than racing it.
    expect(await screen.findByRole("heading", { name: t("app.setup.title") })).toBeVisible();
  });

  it("guards routes, opens settings, and returns", async () => {
    const { user } = renderApp("/orders");
    expect(screen.getByRole("heading", { name: "Spirit of Hegemony" })).toBeVisible(); // wording-ok: name from the scenario or the app, not catalog wording
    await user.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.getByRole("heading", { name: "Settings" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Credits" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("heading", { name: "Spirit of Hegemony" })).toBeVisible(); // wording-ok: name from the scenario or the app, not catalog wording
    await user.click(screen.getByRole("button", { name: "Credits" }));
    await user.click(await screen.findByRole("heading", { name: t("home.credits.maps") }));
    expect(await screen.findByText(/geoBoundaries/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("heading", { name: "Spirit of Hegemony" })).toBeVisible(); // wording-ok: name from the scenario or the app, not catalog wording
    cleanup();
    renderApp("/no-such-page");
    expect(screen.getByRole("heading", { name: "Spirit of Hegemony" })).toBeVisible(); // wording-ok: name from the scenario or the app, not catalog wording
  });

  it("redirects the retired reveal path to wherever the session belongs", async () => {
    renderApp("/reveal");
    expect(screen.getByRole("heading", { name: "Spirit of Hegemony" })).toBeVisible(); // wording-ok: name from the scenario or the app, not catalog wording
    cleanup();

    const store = testStore();
    store.dispatch(openSetup());
    seedNextGame("11");
    store.dispatch(startGame());
    renderApp("/reveal", store);
    // The redirect lands on the planning screen, the map alone.
    expect(await screen.findByRole("navigation", { name: "Republican Government" })).toBeVisible();
    cleanup();

    store.dispatch(endTurn());
    renderApp("/reveal", store);
    expect(await screen.findByRole("complementary", { name: "Turn report" })).toBeVisible();
  });

  it("confirms before leaving a game and warns before unloading", async () => {
    const { user } = renderApp();
    await startDefaultGame(user);
    const unload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
    // Exit game lives under Menu (top right), beside Settings.
    await user.click(screen.getByRole("button", { name: "Menu" }));
    await user.click(screen.getByRole("button", { name: "Exit" }));
    await user.click(screen.getByRole("button", { name: "Stay" }));
    await user.click(screen.getByRole("button", { name: "Exit" }));
    await user.click(screen.getByRole("button", { name: "Leave" }));
    expect(screen.getByRole("heading", { name: "Spirit of Hegemony" })).toBeVisible(); // wording-ok: name from the scenario or the app, not catalog wording
  });

  it("shows setup feedback and goes back home", async () => {
    const { store, user } = renderApp();
    await user.click(screen.getByRole("button", { name: "Local" }));
    act(() => {
      store.dispatch({ payload: { factionId: "north", kind: "online-human" }, type: "game/setActorKind" });
    });
    await user.click(screen.getByRole("button", { name: /^Start/u }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      t("feedback.playerNeeded", { side: "Northern Insurgent Command" })
    );
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("heading", { name: "Spirit of Hegemony" })).toBeVisible(); // wording-ok: name from the scenario or the app, not catalog wording
  });

  it("keeps Back and Start in a bar that never scrolls away, naming the side the player takes", async () => {
    const sheet = document.createElement("style");
    sheet.textContent = compile("src/main/style.scss").css;
    document.head.append(sheet);
    const { store, user } = renderApp();
    const create = screen.getByRole("button", { name: "Local" });
    // The screens' buttons take the column's width, not their words'.
    expect(getComputedStyle(create.parentElement!).alignItems).toBe("stretch");
    await user.click(create);
    const start = screen.getByRole("button", { name: t("app.setup.startAs", { side: "Republican Government" }) });
    const bar = start.closest("footer")!;
    expect(bar).toHaveClass("setup-bar");
    expect(within(bar).getByRole("button", { name: "Back" })).toBeVisible();
    expect(bar.parentElement?.lastElementChild).toBe(bar);
    expect(getComputedStyle(bar)).toMatchObject({ bottom: "0px", position: "sticky" });
    // Two sides at this device: the campaign, not one side.
    act(() => {
      store.dispatch({ payload: { factionId: "north", kind: "local-human" }, type: "game/setActorKind" });
    });
    expect(within(bar).getByRole("button", { name: t("app.setup.start") })).toBeVisible();
    sheet.remove();
  });

  it("renders and dismisses notifications", async () => {
    const { store, user } = renderApp();
    act(() => {
      store.dispatch(addInfoNotification({ code: "app-updated" }));
    });
    expect(screen.getByText(noticeText({ code: "app-updated" }, undefined))).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByText(noticeText({ code: "app-updated" }, undefined))).not.toBeInTheDocument();
  });
});

describe("campaign map interaction", () => {
  afterEach(cleanup);

  it("zooms and pans with keys and the wheel, with no zoom buttons", async () => {
    const { user } = renderApp();
    await startDefaultGame(user);
    const map = screen.getByRole("application", { name: /map/ });
    expect(screen.queryByRole("button", { name: /zoom/iu })).toBeNull();
    expect(map).toHaveAttribute("data-semantic-level", "overview");
    fireEvent.keyDown(map, { key: "+" });
    fireEvent.keyDown(map, { key: "+" });
    expect(map).toHaveAttribute("data-semantic-level", "operational");
    const before = map.getAttribute("data-camera-x");
    fireEvent.keyDown(map, { code: "KeyD", key: "d" });
    await waitFor(() => {
      expect(map.getAttribute("data-camera-x")).not.toBe(before);
    });
    fireEvent.keyUp(map, { code: "KeyD", key: "d" });
    fireEvent.keyDown(map, { key: "0" });
    expect(map).toHaveAttribute("data-zoom", "1.00");
    fireEvent.keyDown(map, { key: "-" });
    fireEvent.keyDown(map, { key: "Escape" });
    fireEvent.wheel(map, { clientX: 200, clientY: 200, deltaY: -400 });
    expect(Number(map.getAttribute("data-zoom"))).toBeGreaterThan(1);
    for (let step = 0; step < 40; step += 1) fireEvent.keyDown(map, { key: "+" });
    expect(map).toHaveAttribute("data-semantic-level", "detail");
    const deepest = map.getAttribute("data-zoom");
    fireEvent.keyDown(map, { key: "+" });
    expect(map.getAttribute("data-zoom")).toBe(deepest);
  });

  it("selects territories with Enter or a click on their marker", async () => {
    const { user } = renderApp();
    await startDefaultGame(user);
    fireEvent.keyDown(region("valencia"), { key: "Enter" });
    expect(screen.getByRole("heading", { name: "Valencia" })).toBeVisible();
    await user.click(document.querySelector('.map-marker[data-territory-id="madrid"]')!);
    expect(screen.getByRole("heading", { name: "Madrid" })).toBeVisible();
    expect(document.querySelector('.map-marker[data-territory-id="madrid"]')).toHaveAttribute("data-selected", "true");
  });

  it("drags without selecting, and the card host stays empty until a tap", async () => {
    const { user } = renderApp();
    await startDefaultGame(user);
    expect(screen.queryByRole("complementary")).toBeNull();
    const map = screen.getByRole("application", { name: /map/ });
    const before = map.getAttribute("data-camera-x");
    const target = region("madrid");
    fireEvent.pointerDown(target, { button: 0, clientX: 300, clientY: 300, pointerId: 1 });
    fireEvent.pointerMove(target, { clientX: 360, clientY: 300, pointerId: 1 });
    fireEvent.pointerUp(target, { clientX: 360, clientY: 300, pointerId: 1 });
    fireEvent.click(target);
    expect(map.getAttribute("data-camera-x")).not.toBe(before);
    expect(screen.queryByRole("heading", { name: "Madrid" })).not.toBeInTheDocument();
    fireEvent.pointerDown(target, { button: 0, clientX: 300, clientY: 300, pointerId: 2 });
    fireEvent.pointerCancel(target, { pointerId: 2 });
    await user.click(target);
    expect(screen.getByRole("complementary", { name: "Madrid" })).toBeVisible();
    // A tap on the sea gives the screen back to the map.
    fireEvent.click(map);
    expect(screen.queryByRole("complementary")).toBeNull();
  });
});

describe("error boundary", () => {
  afterEach(cleanup);

  it("reports a render error and resets", async () => {
    const onError = vi.fn();
    const onReset = vi.fn();
    let broken = true;
    function Fragile(): JSX.Element {
      if (broken) throw new Error("boom");
      return <p>Recovered</p>;
    }
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    render(
      <ErrorBoundary onError={onError} onReset={onReset}>
        <Fragile />
      </ErrorBoundary>
    );
    expect(onError).toHaveBeenCalledOnce();
    expect(quiet).toHaveBeenCalledWith(expect.objectContaining({ message: "boom" }), expect.anything());
    broken = false;
    await userEvent.setup().click(screen.getByRole("button", { name: "Home" }));
    expect(onReset).toHaveBeenCalled();
    expect(screen.getByText("Recovered")).toBeVisible();
    quiet.mockRestore();
  });
});
