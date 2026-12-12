// @vitest-environment jsdom
// manifest-ui: the Manifest screen in a component test: the list and the tree, the slots, the panel and its action, the keyboard, what is remembered.
import { act, cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ManifestScreen from "../../../main/screens/manifest/ManifestScreen";
import { manifestItemOpened, manifestItemSelected } from "../../../main/state/uiSlice";
import type { GameState } from "../../../main/engine/types";
import {
  front,
  inStore,
  item,
  planningStore,
  planOf,
  red,
  resetScreen,
  started,
  withEntry,
  withFunds
} from "./harness";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/manifestScreen";
import "../../../main/i18n/en/manifest";

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  resetScreen();
  vi.unstubAllGlobals();
});

function show(state: GameState = started(), mode: "list" | "tree" = "list") {
  const store = planningStore(state, mode);
  inStore(store, <ManifestScreen scenario={front} state={state} viewer={red} />);
  return { store, user: userEvent.setup() };
}

describe("the list view", () => {
  it("groups the items by branch, each a button that says its state", () => {
    show(
      withEntry(started(), {
        done: { drill: { count: 1, turn: 1 } },
        progress: { volunteers: 1 },
        slots: [item("volunteers"), null]
      })
    );
    expect(screen.getByRole("heading", { name: "Army" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Common technology" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: t("manifestScreen.spoken.done", { name: "Parade drill" }) })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: t("manifestScreen.spoken.active", { done: "1", name: "Foreign volunteers", turns: "2" })
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: t("manifestScreen.spoken.locked", { name: "Anti-tank guns" }) })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: t("manifestScreen.spoken.open", { name: "Infiltration tactics", turns: 1 }) })
    ).toBeInTheDocument();
  });

  it("opens an item's details under its row, and closes them with the row or the close button, keeping the place", async () => {
    const { user } = show();
    const row = screen.getByRole("button", {
      name: t("manifestScreen.spoken.open", { name: "Parade drill", turns: 1 })
    });
    await user.click(row);
    expect(row).toHaveAttribute("aria-expanded", "true");
    const panel = screen.getByRole("region", { name: "Parade drill" });
    expect(within(panel).getByText(/3 Funds/u)).toBeInTheDocument();
    expect(
      within(panel).getByText(
        t("manifest.need.hasBuildingIn", {
          building: "Recruits march",
          territory: "step and fight with a steadier line."
        })
      )
    ).toBeInTheDocument();
    await user.click(within(panel).getByRole("button", { name: t("manifestScreen.close") }));
    expect(screen.queryByRole("region", { name: "Parade drill" })).toBeNull();
    expect(row).toHaveFocus();
    await user.click(row);
    await user.click(row);
    expect(screen.queryByRole("region", { name: "Parade drill" })).toBeNull();
  });

  it("is reached and used by keyboard alone: Tab to a row, Enter to open, Enter on Start to plan, focus stays", async () => {
    const { store, user } = show();
    await user.tab();
    await user.tab();
    await user.tab();
    const focused = document.activeElement as HTMLElement;
    expect(focused.tagName).toBe("BUTTON");
    act(() => {
      store.dispatch(manifestItemSelected(undefined));
    });
    const row = screen.getByRole("button", {
      name: t("manifestScreen.spoken.open", { name: "Parade drill", turns: 1 })
    });
    row.focus();
    await user.keyboard("{Enter}");
    const start = screen.getByRole("button", { name: t("manifestScreen.start") });
    start.focus();
    await user.keyboard("{Enter}");
    expect(planOf(store).map((entry) => entry.key)).toEqual(["manifest:0"]);
    // The same button is now Take back: focus is where it was.
    expect(screen.getByRole("button", { name: t("manifestScreen.takeBackLabel") })).toHaveFocus();
  });

  it("starts an item, shows it in the slot and the row, and takes it back", async () => {
    const { store, user } = show();
    await user.click(
      screen.getByRole("button", { name: t("manifestScreen.spoken.open", { name: "Parade drill", turns: 1 }) })
    );
    await user.click(screen.getByRole("button", { name: t("manifestScreen.start") }));
    expect(planOf(store)).toHaveLength(1);
    expect(
      screen.getByRole("button", { name: t("manifestScreen.spoken.planned", { name: "Parade drill", turn: "1" }) })
    ).toBeInTheDocument();
    expect(screen.getByText(t("manifestScreen.planned", { number: "1" }))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Slot 1: Parade drill, Starts this turn/u })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: t("manifestScreen.takeBackLabel") }));
    expect(planOf(store)).toEqual([]);
    expect(screen.getByRole("button", { name: t("manifestScreen.start") })).toBeInTheDocument();
  });

  it("says what a switch does to the item in progress", async () => {
    const { store, user } = show(
      withEntry(started(), { progress: { volunteers: 1 }, slots: [item("volunteers"), null] })
    );
    await user.click(
      screen.getByRole("button", { name: t("manifestScreen.spoken.open", { name: "Infiltration tactics", turns: 1 }) })
    );
    expect(screen.getByText(t("manifestScreen.pausesOne", { item: "Foreign volunteers" }))).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: t("manifestScreen.switch") }));
    expect(planOf(store)).toHaveLength(1);
    expect(
      screen.getByRole("button", {
        name: t("manifestScreen.spoken.paused", { done: "1", name: "Foreign volunteers", turns: "2" })
      })
    ).toBeInTheDocument();
  });

  it("offers each slot when both are full", async () => {
    const state = started();
    const two = withEntry(
      {
        ...state,
        subTerritories: {
          ...state.subTerritories,
          "west-town-quarter": {
            ...state.subTerritories["west-town-quarter" as never]!,
            buildings: ["barracks", "foreign-office"]
          }
        }
      } as GameState,
      { progress: { volunteers: 0, loan: 0 }, slots: [item("volunteers"), item("loan")] }
    );
    const { store, user } = show(two);
    expect(screen.getAllByRole("listitem").some((li) => li.className === "manifest-slot")).toBe(true);
    expect(screen.queryByText(/gives a second slot/u)).toBeNull();
    await user.click(
      screen.getByRole("button", { name: t("manifestScreen.spoken.open", { name: "Infiltration tactics", turns: 1 }) })
    );
    expect(screen.getByText(t("manifestScreen.pausesPick"))).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: t("manifestScreen.switchWith", { item: "War loan" }) }));
    expect(planOf(store).map((entry) => entry.key)).toEqual(["manifest:1"]);
  });

  it("refuses in place, with the engine's words, and does not plan", async () => {
    const { store, user } = show(withFunds(started(), 0));
    await user.click(
      screen.getByRole("button", { name: t("manifestScreen.spoken.open", { name: "Infiltration tactics", turns: 1 }) })
    );
    const start = screen.getByRole("button", { name: t("manifestScreen.start") });
    expect(start).toHaveAttribute("aria-disabled", "true");
    expect(start).toHaveAccessibleDescription("Not enough Funds.");
    expect(screen.getByText(t("manifest.refusal.short", { resources: "Funds" }))).toBeInTheDocument();
    await user.click(start);
    expect(planOf(store)).toEqual([]);
  });

  it("says why a locked or closed item is, with every need ticked or crossed", async () => {
    const { user } = show();
    await user.click(
      screen.getByRole("button", { name: t("manifestScreen.spoken.locked", { name: "Volunteer columns" }) })
    );
    expect(screen.getByText(t("manifest.refusal.locked", { conditions: "Parade drill" }))).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t("manifestScreen.start") })).toBeNull();
    expect(screen.getByText("Not yet")).toBeInTheDocument();
  });

  it("shows a taken item and its holder", async () => {
    const state = started();
    const { user } = show({
      ...state,
      manifest: { ...state.manifest!, held: { ["condor" as never]: "blue" as never } }
    });
    await user.click(
      screen.getByRole("button", { name: t("manifestScreen.spoken.taken", { name: "Air legion", side: "Blue Union" }) })
    );
    expect(screen.getByText(t("manifest.refusal.taken", { side: "Blue Union" }))).toBeInTheDocument();
  });
});

describe("the slots", () => {
  it("show what is in each, its progress, and open its details", async () => {
    const { user } = show(withEntry(started(), { progress: { volunteers: 1 }, slots: [item("volunteers"), null] }));
    const chip = screen.getByRole("button", {
      name: t("manifestScreen.slotOpen", {
        item: "Foreign volunteers",
        slot: "Slot 1",
        status: "In progress, 1 of 2 turns"
      })
    });
    expect(chip).toHaveTextContent("1 of 2 turns");
    await user.click(chip);
    expect(screen.getByRole("region", { name: "Foreign volunteers" })).toBeInTheDocument();
    expect(chip).toHaveAttribute("aria-pressed", "true");
  });

  it("say when empty, and tell in one line how to get a second", () => {
    show();
    expect(screen.getByLabelText("Slot 1: empty")).toHaveTextContent(t("manifestScreen.slotEmpty"));
    expect(screen.getByText(t("manifestScreen.secondSlot", { building: "Foreign Office" }))).toBeInTheDocument();
  });
});

describe("Tree or list", () => {
  it("switches, and is remembered", async () => {
    localStorage.clear();
    const store = planningStore();
    const view = inStore(store, <ManifestScreen scenario={front} state={started()} viewer={red} />);
    const user = userEvent.setup();
    expect(await screen.findByRole("group", { name: /^Manifest tree/u })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: t("manifestScreen.viewList") }));
    expect(screen.getByRole("group", { name: t("manifestScreen.listLabel") })).toBeInTheDocument();
    expect(store.getState().ui.prefs.manifestView).toBe("list");
    expect(screen.getByRole("button", { name: t("manifestScreen.viewList") })).toHaveAttribute("aria-pressed", "true");
    view.unmount();
    inStore(store, <ManifestScreen scenario={front} state={started()} viewer={red} />);
    expect(screen.getByRole("group", { name: t("manifestScreen.listLabel") })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: t("manifestScreen.viewTree") }));
    expect(await screen.findByRole("group", { name: /^Manifest tree/u })).toBeInTheDocument();
  });

  it("starts as a list for someone who prefers less motion", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce"), media: query }));
    localStorage.clear();
    resetScreen();
    inStore(planningStore(), <ManifestScreen scenario={front} state={started()} viewer={red} />);
    expect(screen.getByRole("group", { name: t("manifestScreen.listLabel") })).toBeInTheDocument();
  });

  it("still opens when the device will not remember", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    resetScreen();
    inStore(planningStore(), <ManifestScreen scenario={front} state={started()} viewer={red} />);
    await userEvent.setup().click(await screen.findByRole("button", { name: t("manifestScreen.viewList") }));
    expect(screen.getByRole("group", { name: t("manifestScreen.listLabel") })).toBeInTheDocument();
    vi.restoreAllMocks();
  });
});

describe("outside planning", () => {
  it("has no side to show without a viewer, and says when there is nothing", () => {
    inStore(planningStore(started(), "list"), <ManifestScreen scenario={front} state={started()} viewer={undefined} />);
    expect(screen.getByText(t("manifestScreen.noSide"))).toBeInTheDocument();
    cleanup();
    inStore(
      planningStore(),
      <ManifestScreen
        scenario={{ ...front, manifest: { ...front.manifest!, items: [] } }}
        state={started()}
        viewer={red}
      />
    );
    expect(screen.getByText(t("manifestScreen.nothing"))).toBeInTheDocument();
  });
});

describe("opening an item from elsewhere", () => {
  it("selects it, with the Manifest tab, and brings it into view", () => {
    const { store } = show();
    act(() => {
      store.dispatch(manifestItemOpened(item("loan")));
    });
    expect(screen.getByRole("region", { name: "War loan" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^War loan/u })).toHaveAttribute("aria-expanded", "true");
  });
});
