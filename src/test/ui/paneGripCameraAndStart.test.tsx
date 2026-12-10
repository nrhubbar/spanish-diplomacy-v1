// @vitest-environment jsdom
// the shell: the pane's resize grip, each turn's opening camera,
// and the Start screen's buttons.
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FactionId, TerritoryId } from "../../main/engine/types";
import { cameraFor, initialCamera, surroundingRect, type CameraBounds, type Viewport } from "../../main/map/camera";
import { homeRect } from "../../main/map/homeFrame";
import { circleShape } from "../../main/map/shapes";
import { type HomeFrame, useMapCamera } from "../../main/map/useMapCamera";
import { StartScreen } from "../../main/screens/StartScreen";
import { CardHost } from "../../main/screens/shell/CardHost";
import { keepDisplay, parseDisplay, selectPaneWidth, setPaneWidth } from "../../main/state/displaySlice";
import { clampPaneWidth, paneKey, paneLimits } from "../../main/state/paneSize";
import { testStore } from "../support/support";
import { t } from "../../main/i18n";
import "../../main/i18n/en/shell";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.documentElement.style.removeProperty("--pane-width");
});

describe("the pane's width (item 22)", () => {
  it("stays between 300 and 640, and keeps the map clear on a narrow stage", () => {
    expect(paneLimits()).toEqual({ max: 640, min: 300 });
    expect(paneLimits(800)).toEqual({ max: 480, min: 300 });
    expect(paneLimits(500)).toEqual({ max: 180, min: 180 });
    expect(paneLimits(300)).toEqual({ max: 160, min: 160 });
    expect(clampPaneWidth(100)).toBe(300);
    expect(clampPaneWidth(900)).toBe(640);
    expect(clampPaneWidth(450.4, 1200)).toBe(450);
  });

  it("answers the grip's keys: Left widens, Right narrows, Home, End, Enter for the default", () => {
    expect(paneKey("ArrowLeft", 400, 1280)).toBe(416);
    expect(paneKey("ArrowRight", 400, 1280)).toBe(384);
    expect(paneKey("Home", 400, 1280)).toBe(300);
    expect(paneKey("End", 400, 1280)).toBe(640);
    expect(paneKey("Enter", 400, 1280)).toBe("reset");
    expect(paneKey("a", 400, 1280)).toBeUndefined();
  });

  it("is kept with the display settings, and read back within its limits", () => {
    const kept = new Map<string, string>();
    keepDisplay(
      () => ({
        getItem: () => null,
        setItem: (key, value) => {
          kept.set(key, value);
        }
      }),
      { paneWidth: 480, reviewOrders: true, size: "standard" }
    );
    expect(parseDisplay([...kept.values()][0] ?? null)).toEqual({
      paneWidth: 480,
      reviewOrders: true,
      size: "standard"
    });
    expect(parseDisplay(JSON.stringify({ paneWidth: 9000 }))).toMatchObject({ paneWidth: 640 });
    expect(parseDisplay(JSON.stringify({ paneWidth: "wide" }))).not.toHaveProperty("paneWidth");
    const store = testStore();
    store.dispatch(setPaneWidth(10));
    expect(selectPaneWidth(store.getState())).toBe(300);
    store.dispatch(setPaneWidth(undefined));
    expect(store.getState().display).not.toHaveProperty("paneWidth");
  });

  const docked = (matches: boolean): void => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      addEventListener: vi.fn(),
      matches,
      media: query,
      removeEventListener: vi.fn()
    }));
  };
  const host = (store = testStore()) => {
    render(
      <Provider store={store}>
        <CardHost card={{ body: <p>Body</p>, title: "Madrid" }} onClose={() => undefined} />
      </Provider>
    );
    return store;
  };

  it("reads out the width drawn on a narrow stage, which always leaves 320px of map", async () => {
    docked(true);
    const narrow = (element: HTMLDivElement | null): void => {
      if (element !== null) Object.defineProperty(element, "clientWidth", { configurable: true, value: 620 });
    };
    render(
      <Provider store={testStore()}>
        <div className="game-stage" ref={narrow}>
          <CardHost card={{ body: <p>Body</p>, title: "Madrid" }} onClose={() => undefined} />
        </div>
      </Provider>
    );
    await act(async () => {
      await Promise.resolve();
    });
    const grip = screen.getByRole("separator", { name: t("shell.card.width") });
    expect(grip).toHaveAttribute("aria-valuenow", "300");
    expect(grip).toHaveAttribute("aria-valuemax", "300");
    // A drag taken away before any width was kept leaves the stylesheet's own width.
    fireEvent.pointerDown(grip, { button: 0, clientX: 600, pointerId: 1 });
    fireEvent.pointerMove(grip, { clientX: 700, pointerId: 1 });
    expect(document.documentElement.style.getPropertyValue("--pane-width")).toBe("300px");
    fireEvent.pointerCancel(grip, { pointerId: 1 });
    expect(document.documentElement.style.getPropertyValue("--pane-width")).toBe("");
  });

  it("has a grip only when the pane is docked", () => {
    docked(false);
    host();
    expect(screen.queryByRole("separator")).toBeNull();
  });

  it("moves with the keys and a drag, and goes back to the default on Enter or a double click", () => {
    docked(true);
    const store = host();
    const grip = screen.getByRole("separator", { name: t("shell.card.width") });
    expect(grip).toHaveAttribute("aria-valuenow", "400");
    expect(grip).toHaveAttribute("aria-valuetext", "400 pixels");
    expect(grip).toHaveAttribute("aria-controls", screen.getByRole("complementary", { name: "Madrid" }).id);
    fireEvent.keyDown(grip, { key: "ArrowLeft" });
    expect(selectPaneWidth(store.getState())).toBe(416);
    fireEvent.keyDown(grip, { key: "Home" });
    expect(selectPaneWidth(store.getState())).toBe(300);
    fireEvent.keyDown(grip, { key: "Enter" });
    expect(selectPaneWidth(store.getState())).toBeUndefined();
    fireEvent.keyDown(grip, { key: "x" });
    expect(selectPaneWidth(store.getState())).toBeUndefined();

    // A drag 80 px to the left widens the pane by 80; only the root's variable follows until the end.
    fireEvent.pointerDown(grip, { button: 0, clientX: 600, pointerId: 1 });
    fireEvent.pointerMove(grip, { clientX: 520, pointerId: 1 });
    expect(document.documentElement.style.getPropertyValue("--pane-width")).toBe("480px");
    expect(selectPaneWidth(store.getState())).toBeUndefined();
    fireEvent.pointerUp(grip, { clientX: 520, pointerId: 1 });
    expect(selectPaneWidth(store.getState())).toBe(480);
    // A cancelled drag puts the pane back; a move without a press does nothing.
    fireEvent.pointerMove(grip, { clientX: 100, pointerId: 1 });
    fireEvent.pointerDown(grip, { button: 2, clientX: 600, pointerId: 2 });
    fireEvent.pointerDown(grip, { button: 0, clientX: 600, pointerId: 3 });
    fireEvent.pointerMove(grip, { clientX: 590, pointerId: 3 });
    fireEvent.pointerCancel(grip, { pointerId: 3 });
    expect(document.documentElement.style.getPropertyValue("--pane-width")).toBe("480px");
    fireEvent.pointerUp(grip, { pointerId: 3 });
    expect(selectPaneWidth(store.getState())).toBe(480);
    fireEvent.doubleClick(grip);
    expect(selectPaneWidth(store.getState())).toBeUndefined();
  });
});

describe("each turn's opening camera (item 20)", () => {
  const bounds: CameraBounds = {
    content: { height: 1000, width: 2000, x: 0, y: 0 },
    focus: { height: 1000, width: 2000, x: 0, y: 0 }
  };
  const viewport: Viewport = { height: 720, insetBottom: 0, insetRight: 0, width: 1280 };

  it("frames a box centred and zoomed in, never wider than the focus nor deeper than the map", () => {
    expect(cameraFor({ height: 250, width: 500, x: 100, y: 100 }, viewport, bounds)).toEqual({
      centerX: 350,
      centerY: 225,
      zoom: 4
    });
    expect(cameraFor({ height: 400, width: 800, x: 0, y: 0 }, viewport, bounds).zoom).toBeCloseTo(2.5);
    // Wider or taller than the focus in either direction: the focus framing, as at the start before.
    expect(cameraFor({ height: 3000, width: 6000, x: 0, y: 0 }, viewport, bounds)).toEqual(
      initialCamera(viewport, bounds)
    );
    expect(cameraFor({ height: 1001, width: 100, x: 500, y: 0 }, viewport, bounds)).toEqual(
      initialCamera(viewport, bounds)
    );
    expect(cameraFor({ height: 100, width: 2001, x: 0, y: 500 }, viewport, bounds)).toEqual(
      initialCamera(viewport, bounds)
    );
    expect(cameraFor({ height: 0, width: 0, x: 10, y: 10 }, viewport, bounds).zoom).toBe(4);
  });

  it("boxes the viewer's own and contested ground, with a margin", () => {
    expect(surroundingRect([], 0.1)).toBeUndefined();
    expect(
      surroundingRect(
        [
          { height: 10, width: 10, x: 0, y: 0 },
          { height: 10, width: 10, x: 30, y: 10 }
        ],
        0.1
      )
    ).toEqual({ height: 28, width: 48, x: -4, y: -4 });
    const red = "red" as FactionId;
    const shapes = new Map([
      ["a" as TerritoryId, circleShape({ x: 100, y: 100 }, 10)],
      ["b" as TerritoryId, circleShape({ x: 200, y: 100 }, 10)],
      ["c" as TerritoryId, circleShape({ x: 500, y: 500 }, 10)]
    ]);
    const control = {
      a: { factionId: red, kind: "controlled" as const },
      b: { factionIds: [red, "blue" as FactionId], kind: "contested" as const },
      c: { factionId: "blue" as FactionId, kind: "controlled" as const },
      d: { factionId: red, kind: "controlled" as const }
    };
    const rect = homeRect({ control }, red, shapes);
    expect(rect?.x).toBeLessThan(90);
    expect(rect?.x !== undefined && rect.x + rect.width).toBeGreaterThan(210);
    expect(rect?.y !== undefined && rect.y + rect.height).toBeLessThan(150);
    expect(homeRect({ control }, "green" as FactionId, shapes)).toBeUndefined();
  });

  it("starts on the home box, and frames it again for a new turn", async () => {
    const element = document.createElement("div");
    const first: HomeFrame = { key: "1:red", rect: { height: 250, width: 500, x: 100, y: 100 } };
    const start: { readonly home: HomeFrame | undefined } = { home: first };
    const { rerender, result } = renderHook(({ home }) => useMapCamera(bounds, () => undefined, home), {
      initialProps: start
    });
    await act(async () => {
      result.current.containerRef(element);
      await Promise.resolve();
    });
    expect(result.current.camera).toEqual(cameraFor(first.rect, viewport, bounds));
    // Reset frames the whole focus.
    act(() => {
      result.current.reset();
    });
    expect(result.current.camera).toEqual(initialCamera(viewport, bounds));
    // The same turn again leaves the camera where the player put it.
    rerender({ home: { ...first } });
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.camera).toEqual(initialCamera(viewport, bounds));
    rerender({ home: { key: "2:red", rect: { height: 400, width: 800, x: 1000, y: 500 } } });
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.camera).toMatchObject({ centerX: 1400, centerY: 700 });
    // Without a home (a shared screen), the focus.
    rerender({ home: undefined });
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.camera).toEqual(initialCamera(viewport, bounds));
  });
});

describe("the Start screen (item 2)", () => {
  it("puts its buttons one per row, outside any row grid", () => {
    render(
      <Provider store={testStore()}>
        <MemoryRouter>
          <StartScreen />
        </MemoryRouter>
      </Provider>
    );
    const buttons = screen.getAllByRole("button");
    expect(buttons.map((button) => button.textContent)).toContain(t("home.menu.local"));
    // Every button but the speaker in the corner stands in the one column.
    for (const button of buttons.filter((each) => !each.classList.contains("menu-sound"))) {
      expect(button.parentElement).toHaveClass("screen-actions");
      expect(button).not.toHaveClass("action-row");
    }
  });
});
