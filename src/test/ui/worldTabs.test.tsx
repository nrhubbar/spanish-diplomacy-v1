// world-tabs: the World card's tabs (Manifest, Diplomacy, Standing), their keys, the remembered tab, the lazy slots and the deep link.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Scenario } from "../../main/engine/types";
import { initialGameState } from "../../main/engine/resolution";
import { worldCard } from "../../main/screens/shell/TopCards";
import { DEFAULT_WORLD_TAB, resetWorldTab, selectWorldTab } from "../../main/screens/shell/worldTab";
import { chooseViewMode } from "../../main/screens/manifest/viewMode";
import { Provider } from "react-redux";
import { spain, spainWithoutManifest } from "../support";
import { front, planningStore, red, started } from "./manifest/harness";

afterEach(() => {
  cleanup();
  resetWorldTab();
});

/** The fixture with a diplomacy block too (Spain's), so World has all three tabs. */
const both: Scenario = { ...front, ...(spain().diplomacy === undefined ? {} : { diplomacy: spain().diplomacy }) };

/** World for a game with a Manifest block (the fixture), played by red; or Spain with its block taken out. */
function open(withManifest = true, scenario = both): void {
  if (!withManifest) {
    const scenario = spainWithoutManifest();
    render(<>{worldCard({ scenario, state: initialGameState(scenario), viewer: undefined }, "World").body}</>);
    return;
  }
  render(<Provider store={planningStore()}>{worldCard({ scenario, state: started(), viewer: red }, "World").body}</Provider>);
}

const names = (): string[] => screen.getAllByRole("tab").map((tab) => tab.textContent);

describe("World's tabs", () => {
  it("are Manifest, Diplomacy, Standing, each with an icon, in a tablist", () => {
    open();
    expect(screen.getByRole("tablist", { name: "World views" })).toBeInTheDocument();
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
    expect(screen.getByRole("tab", { name: "Standing" })).toHaveAttribute("aria-selected", "true");
    const key = (name: string, k: string): void => { fireEvent.keyDown(screen.getByRole("tab", { name }), { key: k }); };
    key("Standing", "ArrowRight");
    expect(screen.getByRole("tab", { name: "Diplomacy" })).toHaveFocus();
  });

  it("open on Manifest in shipped Spain, which has a Manifest block", () => {
    const scenario = spain();
    render(<>{worldCard({ scenario, state: initialGameState(scenario), viewer: undefined }, "World").body}</>);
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
    fireEvent.click(screen.getByRole("tab", { name: "Standing" }));
    expect(screen.getByRole("tab", { name: "Standing" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveAccessibleName("Standing");
    expect(screen.getByRole("list", { name: /./u })).toHaveClass("score-list");
  });

  it("switch by tap, with one tab stop", () => {
    open();
    fireEvent.click(screen.getByRole("tab", { name: "Diplomacy" }));
    expect(screen.getByRole("tab", { name: "Diplomacy" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Diplomacy" })).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("tab", { name: "Standing" })).toHaveAttribute("tabindex", "-1");
    expect(document.querySelector(".score-list")).toBeNull();
  });

  it("move with the arrow keys (wrapping), Home and End, and focus follows", () => {
    selectWorldTab("standing");
    open();
    const key = (name: string, k: string): void => { fireEvent.keyDown(screen.getByRole("tab", { name }), { key: k }); };
    key("Standing", "ArrowRight");
    expect(screen.getByRole("tab", { name: "Manifest" })).toHaveFocus();
    expect(screen.getByRole("tab", { name: "Manifest" })).toHaveAttribute("aria-selected", "true");
    key("Manifest", "ArrowLeft");
    expect(screen.getByRole("tab", { name: "Standing" })).toHaveFocus();
    key("Standing", "Home");
    expect(screen.getByRole("tab", { name: "Manifest" })).toHaveFocus();
    key("Manifest", "End");
    expect(screen.getByRole("tab", { name: "Standing" })).toHaveFocus();
    key("Standing", "Tab");
    expect(screen.getByRole("tab", { name: "Standing" })).toHaveAttribute("aria-selected", "true");
  });

  it("are remembered when the card is closed and opened again", () => {
    open();
    fireEvent.click(screen.getByRole("tab", { name: "Diplomacy" }));
    cleanup();
    open();
    expect(screen.getByRole("tab", { name: "Diplomacy" })).toHaveAttribute("aria-selected", "true");
  });

  it("load their slots lazily, with a brief loading line first", async () => {
    chooseViewMode("list");
    open();
    fireEvent.click(screen.getByRole("tab", { name: "Diplomacy" }));
    fireEvent.click(screen.getByRole("tab", { name: "Manifest" }));
    expect(screen.getByRole("status")).toHaveTextContent("Loading.");
    expect(await screen.findByRole("group", { name: "Manifest items" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Diplomacy" }));
    expect(await screen.findByRole("heading", { name: "Other sides" })).toBeInTheDocument();
  });

  it("can be opened on a given tab from other code, open or not", async () => {
    selectWorldTab("diplomacy");
    open();
    expect(screen.getByRole("tab", { name: "Diplomacy" })).toHaveAttribute("aria-selected", "true");
    act(() => { selectWorldTab("standing"); selectWorldTab("standing"); });
    expect(screen.getByRole("tab", { name: "Standing" })).toHaveAttribute("aria-selected", "true");
    expect(await screen.findByRole("list")).toBeInTheDocument();
  });
});
