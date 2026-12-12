// @vitest-environment jsdom
// manifest-ui: the drawn tree: its items as buttons, the zoom levels, the keyboard, the controls.
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ManifestScreen from "../../../main/screens/manifest/ManifestScreen";
import { manifestItemOpened } from "../../../main/state/uiSlice";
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

async function drawn(state = started()) {
  const store = planningStore(state, "tree");
  inStore(store, <ManifestScreen scenario={front} state={state} viewer={red} />);
  const tree = await screen.findByRole("group", { name: /^Manifest tree/u });
  await waitFor(() => {
    expect(tree.querySelectorAll("[data-manifest-item]").length).toBeGreaterThan(10);
  });
  return { store, tree, user: userEvent.setup() };
}

/** An item's button: the library hides a node until the browser has measured it, which jsdom never does. */
const node = (tree: HTMLElement, name: string | RegExp): HTMLElement => within(tree).getByRole("button", { name });

const level = (tree: HTMLElement): string | null => tree.getAttribute("data-level");

describe("the tree", () => {
  it("draws every item as a button that says its state, and every branch with its name", async () => {
    const { tree } = await drawn(
      withEntry(started(), {
        done: { drill: { count: 1, turn: 1 } },
        progress: { volunteers: 1 },
        slots: [item("volunteers"), null]
      })
    );
    expect(node(tree, "Parade drill, done")).toBeInTheDocument();
    expect(node(tree, "Foreign volunteers, in progress, 1 of 2 turns")).toBeInTheDocument();
    expect(node(tree, "Anti-tank guns, locked")).toBeInTheDocument();
    for (const name of ["Army", "State", "Common technology", "Foreign aid"])
      expect(within(tree).getByText(name)).toBeInTheDocument();
    expect(tree.querySelectorAll(".manifest-edge").length).toBeGreaterThan(0);
    // Each state has an icon and a word of its own, so none is told by colour.
    const marks = new Set(
      Array.from(tree.querySelectorAll("[data-manifest-item]")).map((node) => node.getAttribute("data-mark"))
    );
    expect(marks.size).toBeGreaterThan(3);
    for (const node of Array.from(tree.querySelectorAll("[data-manifest-item]"))) {
      expect(node.querySelector("svg.manifest-icon")).not.toBeNull();
      expect(node.querySelector(".manifest-node-state")?.textContent).toBeTruthy();
    }
  });

  it("opens an item's details under the tree, and Start plans the order", async () => {
    const { store, tree, user } = await drawn();
    expect(screen.getByText(t("manifestScreen.hint"))).toBeInTheDocument();
    fireEvent.click(node(tree, "Parade drill, available, 1 turn"));
    expect(screen.getByRole("region", { name: "Parade drill" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: t("manifestScreen.start") }));
    expect(planOf(store)).toHaveLength(1);
    expect(node(tree, "Parade drill, starts this turn, ready on turn 1")).toBeDefined();
    await user.click(screen.getByRole("button", { name: t("manifestScreen.close") }));
    expect(screen.getByText(t("manifestScreen.hint"))).toBeInTheDocument();
  });

  it("starts at a level that shows names, and the buttons change the view and the level", async () => {
    const { tree, user } = await drawn();
    expect(level(tree)).toBe("mid");
    await user.click(screen.getByRole("button", { name: t("manifestScreen.zoomIn") }));
    await user.click(screen.getByRole("button", { name: t("manifestScreen.zoomOut") }));
    await user.click(screen.getByRole("button", { name: t("manifestScreen.allLabel") }));
    await waitFor(() => {
      expect(level(tree)).toBe("far");
    });
    await user.click(screen.getByRole("button", { name: t("manifestScreen.fitLabel") }));
    await waitFor(() => {
      expect(level(tree)).toBe("mid");
    });
  });

  it("is moved by the keyboard: plus and minus zoom, Home fits, arrows pan", async () => {
    const { tree, user } = await drawn();
    tree.focus();
    await user.keyboard("+");
    await user.keyboard("=");
    await user.keyboard("-");
    await user.keyboard("_");
    await user.keyboard("{ArrowLeft}{ArrowRight}{ArrowUp}{ArrowDown}");
    await user.keyboard("{Home}");
    await user.keyboard("x");
    expect(tree).toHaveFocus();
  });

  it("moves between connected items with the arrow keys, keeping focus on an item", async () => {
    const { tree, user } = await drawn();
    const drill = node(tree, "Parade drill, available, 1 turn");
    drill.focus();
    await user.keyboard("{ArrowRight}");
    expect(node(tree, "Volunteer columns, locked")).toHaveFocus();
    await user.keyboard("{ArrowLeft}");
    expect(drill).toHaveFocus();
    await user.keyboard("{ArrowLeft}");
    expect(drill).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(drill).not.toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getAllByRole("region").length).toBeGreaterThan(0);
  });

  it("keeps focus on the item when its state changes", async () => {
    const { tree, user } = await drawn();
    const drill = node(tree, "Parade drill, available, 1 turn");
    fireEvent.click(drill);
    await user.click(screen.getByRole("button", { name: t("manifestScreen.start") }));
    expect(screen.getByRole("button", { name: t("manifestScreen.takeBackLabel") })).toHaveFocus();
    expect(node(tree, /^Parade drill, starts this turn/u)).toBeInTheDocument();
  });

  it("brings an item asked for from the report into view and opens it", async () => {
    const { store } = await drawn();
    act(() => {
      store.dispatch(manifestItemOpened(item("anti-tank")));
    });
    expect(await screen.findByRole("region", { name: "Anti-tank guns" })).toBeInTheDocument();
  });

  it("opens as one row in Large text, with the action, and unfolds on Details", async () => {
    document.documentElement.dataset["size"] = "large";
    try {
      const { store, tree, user } = await drawn();
      fireEvent.click(node(tree, "Parade drill, available, 1 turn"));
      const panel = screen.getByRole("region", { name: "Parade drill" });
      expect(panel).toHaveAttribute("data-compact", "true");
      expect(panel).not.toHaveTextContent(
        t("manifest.need.hasBuildingIn", { building: "Recruits march", territory: "step" })
      );
      expect(document.querySelector(".manifest")).toHaveAttribute("data-open", "compact");
      await user.click(within(panel).getByRole("button", { name: t("manifestScreen.start") }));
      expect(planOf(store)).toHaveLength(1);
      await user.click(screen.getByRole("button", { name: t("manifestScreen.takeBackLabel") }));
      expect(planOf(store)).toHaveLength(0);
      await user.click(screen.getByRole("button", { name: "Details" }));
      expect(screen.getByRole("region", { name: "Parade drill" })).toHaveTextContent(
        t("manifest.need.hasBuildingIn", { building: "Recruits march", territory: "step" })
      );
      expect(document.querySelector(".manifest")).toHaveAttribute("data-open", "true");
      await user.click(screen.getByRole("button", { name: "Less" }));
      expect(screen.getByRole("region", { name: "Parade drill" })).toHaveAttribute("data-compact", "true");
    } finally {
      delete document.documentElement.dataset["size"];
    }
  });

  it("says why in the compact row when the funds are short or the item is locked", async () => {
    document.documentElement.dataset["size"] = "large";
    try {
      const { tree } = await drawn(withFunds(started(), 0));
      fireEvent.click(node(tree, "Infiltration tactics, available, 1 turn"));
      expect(screen.getByRole("button", { name: t("manifestScreen.start") })).toHaveAttribute("aria-disabled", "true");
      expect(screen.getByText(t("manifest.refusal.short", { resources: "Funds" }))).toBeInTheDocument();
      fireEvent.click(node(tree, "Volunteer columns, locked"));
      expect(screen.getByText(t("manifest.refusal.locked", { conditions: "Parade drill" }))).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: t("manifestScreen.start") })).toBeNull();
    } finally {
      delete document.documentElement.dataset["size"];
    }
  });

  it("reads the less-motion setting for its moves", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const { user } = await drawn();
    await user.click(screen.getByRole("button", { name: t("manifestScreen.zoomIn") }));
    fireEvent.keyDown(screen.getByRole("group", { name: /^Manifest tree/u }), { key: "Home" });
  });
});
