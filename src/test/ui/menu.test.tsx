// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { t } from "../../main/i18n";
import "../../main/i18n/en/home";
import { StartScreen } from "../../main/screens/StartScreen";
import { buttonClicked } from "../../main/state/audioSlice";
import { testStore } from "../support/support";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function pointer(coarse: boolean): void {
  vi.stubGlobal("matchMedia", (query: string) => ({
    addEventListener: () => undefined,
    matches: coarse && query.includes("coarse"),
    media: query,
    removeEventListener: () => undefined
  }));
}

function start(store = testStore()) {
  const actions: string[] = [];
  const dispatch = store.dispatch;
  store.dispatch = ((action: { type: string }) => {
    actions.push(action.type);
    return dispatch(action);
  }) as typeof store.dispatch;
  render(
    <Provider store={store}>
      <MemoryRouter>
        <StartScreen />
      </MemoryRouter>
    </Provider>
  );
  return { actions, store, user: userEvent.setup() };
}

const iconOf = (name: string): string | null =>
  screen.getByRole("button", { name }).querySelector("[data-icon]")?.getAttribute("data-icon") ?? null;

describe("the Start screen", () => {
  it("offers Local, Tutorial, Settings and Credits, in that order", () => {
    pointer(false);
    start();
    const names = screen.getAllByRole("button").map((button) => button.textContent);
    // The speaker button comes first in the document, then the column.
    expect(names.slice(1)).toEqual([
      t("home.menu.local"),
      t("home.menu.tutorial"),
      t("home.settings"),
      t("home.credits")
    ]);
  });

  it("has a speaker that mutes and unmutes the music", async () => {
    pointer(false);
    const { store, user } = start();
    expect(store.getState().audio.levels.music.muted).toBe(false);
    await user.click(screen.getByRole("button", { name: t("home.menu.muteMusic") }));
    expect(store.getState().audio.levels.music.muted).toBe(true);
    await user.click(screen.getByRole("button", { name: t("home.menu.unmuteMusic") }));
    expect(store.getState().audio.levels.music.muted).toBe(false);
  });

  it("draws Local as a phone on a touch screen and a monitor with a mouse", () => {
    pointer(true);
    start();
    expect(iconOf(t("home.menu.local"))).toBe("smartphone");
    cleanup();
    pointer(false);
    start();
    expect(iconOf(t("home.menu.local"))).toBe("monitor");
  });

  it("clicks when a menu button is pressed", async () => {
    pointer(false);
    const { actions, user } = start();
    await user.click(screen.getByRole("button", { name: t("home.settings") }));
    expect(actions).toContain(buttonClicked.type);
  });

  it("starts the tutorial as a game of its own", async () => {
    pointer(false);
    const { store, user } = start();
    await user.click(screen.getByRole("button", { name: t("home.menu.tutorial") }));
    expect(store.getState().tutorial.wanted).toBe(true);
    expect(store.getState().game.session.phase).not.toBe("idle");
  });
});
