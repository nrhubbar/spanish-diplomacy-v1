// @vitest-environment jsdom
// world-tabs: the World card's tabs (Manifest, Diplomacy, Standing), their keys, the remembered tab, the lazy slots and the deep link.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Scenario } from "../../main/engine/types";
import { initialGameState } from "../../main/engine/resolution";
import { worldCard } from "../../main/screens/shell/TopCards";
import { DEFAULT_WORLD_TAB, manifestViewChosen, worldTabChosen } from "../../main/state/uiSlice";
import { Provider } from "react-redux";
import { spain, spainWithoutManifest } from "../support/support";
import { front, planningStore, red, started } from "./manifest/harness";
import { t } from "../../main/i18n";
import "../../main/i18n/en/diplomacyScreen";
import "../../main/i18n/en/shell";
import "../../main/i18n/en/manifestScreen";

/** One store a test: what the tabs remember lives there. */
let store = planningStore();
beforeEach(() => {
  store = planningStore();
});
afterEach(() => {
  cleanup();
});

/** The fixture with a diplomacy block too (Spain's), so World has all three tabs. */
const both: Scenario = { ...front, ...(spain().diplomacy === undefined ? {} : { diplomacy: spain().diplomacy }) };

/** World for a game with a Manifest block (the fixture), played by red; or Spain with its block taken out. */
function open(withManifest = true, scenario = both): void {
  if (!withManifest) {
    const scenario = spainWithoutManifest();
    render(
      <Provider store={store}>
        {worldCard({ scenario, state: initialGameState(scenario), viewer: undefined }, "World").body}
      </Provider>
    );
    return;
  }
  render(<Provider store={store}>{worldCard({ scenario, state: started(), viewer: red }, "World").body}</Provider>);
}

const names = (): string[] => screen.getAllByRole("tab").map((tab) => tab.textContent);

describe("World's tabs", () => {
  it("are Manifest, Diplomacy, Standing, each with an icon, in a tablist", () => {
    open();
    expect(screen.getByRole("tablist", { name: t("shell.world.tabs") })).toBeInTheDocument();
    expect(names()).toEqual(["Manifest", "Diplomacy", "Standing"]);
    for (const tab of screen.getAllByRole("tab")) expect(tab.querySelector("svg[aria-hidden='true']")).not.toBeNull();
  });

  it("have no Diplomacy tab in a game with no diplomacy block", () => {
    open(true, front);
    expect(names()).toEqual(["Manifest", "Standing"]);
  });

  it("have no Manifest tab in a game with no Manifest block, and open on Standing", () => {
    open(false);
    expect(names()).toEqual(["Diplomacy", "Standing"]);
    expect(screen.getByRole("tab", { name: t("shell.world.standing") })).toHaveAttribute("aria-selected", "true");
    const key = (name: string, k: string): void => {
      fireEvent.keyDown(screen.getByRole("tab", { name }), { key: k });
    };
    key("Standing", "ArrowRight");
    expect(screen.getByRole("tab", { name: t("shell.world.diplomacy") })).toHaveFocus();
  });

  it("open on Manifest in shipped Spain, which has a Manifest block", () => {
    const scenario = spain();
    render(
      <Provider store={store}>
        {worldCard({ scenario, state: initialGameState(scenario), viewer: undefined }, "World").body}
      </Provider>
    );
    expect(names()).toEqual(["Manifest", "Diplomacy", "Standing"]);
    expect(screen.getByRole("tab", { name: "Manifest" })).toHaveAttribute("aria-selected", "true");
  });

  it("open on the default tab, Manifest, in a game with a Manifest block", () => {
    open();
    expect(DEFAULT_WORLD_TAB).toBe("manifest");
    expect(screen.getByRole("tab", { name: "Manifest" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveAccessibleName("Manifest");
  });

  it("show every side's score on Standing", () => {
    open();
    fireEvent.click(screen.getByRole("tab", { name: t("shell.world.standing") }));
    expect(screen.getByRole("tab", { name: t("shell.world.standing") })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveAccessibleName(t("shell.world.standing"));
    expect(screen.getByRole("list", { name: /./u })).toHaveClass("score-list");
  });

  it("switch by tap, with one tab stop", () => {
    open();
    fireEvent.click(screen.getByRole("tab", { name: t("shell.world.diplomacy") }));
    expect(screen.getByRole("tab", { name: t("shell.world.diplomacy") })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: t("shell.world.diplomacy") })).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("tab", { name: t("shell.world.standing") })).toHaveAttribute("tabindex", "-1");
    expect(document.querySelector(".score-list")).toBeNull();
  });

  it("move with the arrow keys (wrapping), Home and End, and focus follows", () => {
    store.dispatch(worldTabChosen("standing"));
    open();
    const key = (name: string, k: string): void => {
      fireEvent.keyDown(screen.getByRole("tab", { name }), { key: k });
    };
    key("Standing", "ArrowRight");
    expect(screen.getByRole("tab", { name: "Manifest" })).toHaveFocus();
    expect(screen.getByRole("tab", { name: "Manifest" })).toHaveAttribute("aria-selected", "true");
    key("Manifest", "ArrowLeft");
    expect(screen.getByRole("tab", { name: t("shell.world.standing") })).toHaveFocus();
    key("Standing", "Home");
    expect(screen.getByRole("tab", { name: "Manifest" })).toHaveFocus();
    key("Manifest", "End");
    expect(screen.getByRole("tab", { name: t("shell.world.standing") })).toHaveFocus();
    key("Standing", "Tab");
    expect(screen.getByRole("tab", { name: t("shell.world.standing") })).toHaveAttribute("aria-selected", "true");
  });

  it("are remembered when the card is closed and opened again", () => {
    open();
    fireEvent.click(screen.getByRole("tab", { name: t("shell.world.diplomacy") }));
    cleanup();
    open();
    expect(screen.getByRole("tab", { name: t("shell.world.diplomacy") })).toHaveAttribute("aria-selected", "true");
  });

  it("load their slots lazily, with a brief loading line first", async () => {
    store.dispatch(manifestViewChosen("list"));
    open();
    fireEvent.click(screen.getByRole("tab", { name: t("shell.world.diplomacy") }));
    fireEvent.click(screen.getByRole("tab", { name: "Manifest" }));
    expect(screen.getByRole("status")).toHaveTextContent(t("shell.world.loading"));
    expect(await screen.findByRole("group", { name: t("manifestScreen.listLabel") })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: t("shell.world.diplomacy") }));
    expect(await screen.findByRole("heading", { name: t("diplomacyScreen.sidesHeading") })).toBeInTheDocument();
  });

  it("can be opened on a given tab from other code, open or not", async () => {
    store.dispatch(worldTabChosen("diplomacy"));
    open();
    expect(screen.getByRole("tab", { name: t("shell.world.diplomacy") })).toHaveAttribute("aria-selected", "true");
    act(() => {
      store.dispatch(worldTabChosen("standing"));
      store.dispatch(worldTabChosen("standing"));
    });
    expect(screen.getByRole("tab", { name: t("shell.world.standing") })).toHaveAttribute("aria-selected", "true");
    expect(await screen.findByRole("list")).toBeInTheDocument();
  });
});
