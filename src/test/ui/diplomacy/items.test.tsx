// @vitest-environment jsdom
// diplomacy-ui: each reason the engine gives for refusing an item clause is said in place by the builder.
import { act, cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import type { GameState, ItemId, ManifestItem, Scenario } from "../../../main/engine/types";
import DiplomacyScreen from "../../../main/screens/diplomacy/DiplomacyScreen";
import { openSide } from "../../../main/screens/diplomacy/nav";
import { inStore, north, planningStore, republic, resetScreen, spainFull, started, toScreen } from "./harness";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/diplomacyScreen";
import "../../../main/i18n/en/diplomacy";

afterEach(() => {
  cleanup();
  resetScreen();
});

const radios = "field-radios";
const done = { count: 1, turn: 1 };

/** The start of the game with these sides holding these items finished. */
function holding(held: Readonly<Record<string, readonly string[]>>): GameState {
  const state = started();
  const manifest = state.manifest;
  if (manifest === undefined) throw new Error("no manifest");
  const factions = { ...manifest.factions };
  for (const [side, items] of Object.entries(held))
    factions[side as never] = {
      done: Object.fromEntries(items.map((item) => [item, done])),
      progress: {},
      slots: [null, null]
    };
  return { ...state, manifest: { ...manifest, factions } };
}

/** The scenario with one item changed. */
function changed(id: string, change: Partial<ManifestItem>): Scenario {
  const manifest = spainFull.manifest;
  if (manifest === undefined) throw new Error("no manifest");
  return {
    ...spainFull,
    manifest: { ...manifest, items: manifest.items.map((item) => (item.id === id ? { ...item, ...change } : item)) }
  };
}

async function offer(scenario: Scenario, state: GameState, section: "offer" | "ask" = "offer") {
  const user = userEvent.setup();
  inStore(planningStore(state), <DiplomacyScreen scenario={scenario} state={state} viewer={republic} />);
  act(() => {
    toScreen(openSide(north));
  });
  await user.click(screen.getByRole("button", { name: "Propose a treaty" }));
  await user.click(
    screen.getByRole("button", { name: section === "offer" ? "Add to what you offer" : "Add to what you ask" })
  );
  await user.click(screen.getByRole("button", { name: t("diplomacyScreen.choice.giveItem") }));
}

describe("an item clause the engine refuses", () => {
  it("item-not-held: asked of a side that does not have it", async () => {
    await offer(spainFull, started(), "ask");
    expect(screen.getByRole("alert")).toHaveTextContent(t("diplomacy.refuseItemNotHeld"));
  });

  it("item-already-held: offered to a side that already has it", async () => {
    await offer(spainFull, holding({ [republic]: [radios], [north]: [radios] }));
    expect(screen.getByRole("alert")).toHaveTextContent(t("diplomacy.refuseItemAlreadyHeld"));
  });

  it("item-not-for-receiver: an item only another side may have", async () => {
    await offer(changed(radios, { factions: [republic] }), holding({ [republic]: [radios] }));
    expect(screen.getByRole("alert")).toHaveTextContent(t("diplomacy.refuseItemNotForReceiver"));
  });

  it("item-closed: an item the receiver's own finished work closes", async () => {
    await offer(
      changed(radios, { excludedBy: ["infiltration-tactics" as ItemId] }),
      holding({ [republic]: [radios], [north]: ["infiltration-tactics"] })
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Another item the receiver has finished closes that one to it."
    );
  });

  it("offers the item and says nothing when it can be given", async () => {
    await offer(spainFull, holding({ [republic]: [radios] }));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
