// @vitest-environment jsdom
// diplomacy-ui: Europe 1805, 21 other sides: the list stays a quick read, the builder's picker is grouped, and an item treaty offers only what the player holds.
import { commandRefused } from "../../../main/state/gameActions";
import { act, cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { openSide } from "../../../main/screens/diplomacy/nav";
import { OnlineContext, type OnlineAccess } from "../../../main/screens/online/OnlineContext";
import type { FactionId, GameState } from "../../../main/engine/types";
import { tradeableItems } from "../../../main/presentation/screens/diplomacy/clauseKit";
import {
  europe,
  europeStore,
  france,
  inStore,
  Live,
  LiveEurope,
  planningStore,
  resetScreen,
  started,
  toScreen
} from "./harness";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/diplomacyScreen";

afterEach(() => {
  cleanup();
  resetScreen();
});

const id = (name: string): FactionId => name as FactionId;

describe("Europe 1805", () => {
  it("folds the neutral sides behind one line, keeping war, rivals and allies in view", async () => {
    const store = europeStore();
    inStore(store, <LiveEurope />);
    const rows = screen.getAllByRole("button", { name: /Trusts you/u });
    expect(rows.length).toBeLessThan(21);
    const fold = screen.getByRole("button", { name: /^Neutral factions \(\d+\)$/u });
    expect(fold).toHaveAttribute("aria-expanded", "false");
    const before = rows.length;
    await userEvent.setup().click(fold);
    expect(screen.getAllByRole("button", { name: /Trusts you/u }).length).toBeGreaterThan(before);
    expect(screen.getAllByRole("button", { name: /Trusts you/u })).toHaveLength(21);
  });

  it("groups the picker for more sides by stance, and takes up to the scenario's most", async () => {
    const user = userEvent.setup();
    inStore(europeStore(), <LiveEurope />);
    act(() => {
      toScreen(openSide(id("united-kingdom")));
    });
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.propose") }));
    const picker = screen.getByRole("combobox", { name: /Up to 8 factions/u });
    expect(within(picker).getAllByRole("group").length).toBeGreaterThanOrEqual(2);
    const add = async (): Promise<void> => {
      const select = screen.getByRole("combobox", { name: /Up to 8 factions/u });
      await user.selectOptions(select, within(select).getAllByRole("option").at(-1) as HTMLOptionElement);
    };
    await add();
    await add();
    // From three sides on, who is in it folds to one line, which opens to take another.
    const fold = screen.getByRole("button", { name: t("diplomacyScreen.withCount", { count: 3 }) });
    expect(fold).toHaveAttribute("aria-expanded", "false");
    await user.click(fold);
    await add();
    expect(
      within(
        screen.getByRole("heading", { name: t("diplomacyScreen.whoHeading") }).parentElement as HTMLElement
      ).getAllByRole("button", { pressed: true })
    ).toHaveLength(4);
  });

  it("offers only the common items the player has finished, for what it gives", () => {
    const done = { "common-vaccination": { count: 1, turn: 1 } };
    const start = (europeStore().getState().game.session as { readonly game: { readonly state: GameState } }).game
      .state;
    const held: GameState = {
      ...start,
      manifest:
        start.manifest === undefined
          ? start.manifest
          : {
              ...start.manifest,
              factions: { ...start.manifest.factions, [france]: { done, progress: {}, slots: [null, null] } }
            }
    } as GameState;
    expect(tradeableItems(europe, start, france, "offer")).toEqual([]);
    expect(tradeableItems(europe, held, france, "offer").map((item) => item.id)).toEqual(["common-vaccination"]);
    expect(tradeableItems(europe, held, france, "ask").map((item) => item.id)).not.toContain("common-vaccination");
  });
});

describe("an online game", () => {
  it("shows the sides on the Diplomacy tab and throws nothing", () => {
    const online = { game: { gameId: "g", status: "PLAYING" } } as unknown as OnlineAccess;
    const state = started();
    inStore(
      planningStore(state),
      <OnlineContext value={online}>
        <Live />
      </OnlineContext>
    );
    expect(screen.getByRole("heading", { name: t("diplomacyScreen.sidesHeading") })).toBeInTheDocument();
  });

  it("takes an online host's refusal of a treaty command quietly, whatever the screen shows", () => {
    const store = planningStore(started());
    inStore(store, <Live />);
    expect(() => {
      store.dispatch(commandRefused({ refusal: { code: "unknown-action", online: true } }));
    }).not.toThrow();
    expect(store.getState().game.session.phase).toBe("planning");
  });
});

describe("the party chip when there is only one other side", () => {
  it("reads as chosen, with a check mark and a plain word, not as a disabled button", async () => {
    inStore(planningStore(started()), <Live />);
    act(() => {
      toScreen(openSide(id("north")));
    });
    await userEvent.setup().click(screen.getByRole("button", { name: t("diplomacyScreen.propose") }));
    const chip = screen.getByRole("button", { name: /Northern Insurgent Command, chosen/iu });
    expect(chip).not.toBeDisabled();
    expect(chip).toHaveAttribute("aria-disabled", "true");
    expect(chip).toHaveTextContent("✓");
  });
});

describe("stance", () => {
  it("reads a pact with a side that is not a rival as allied, and a scenario without treaties as an error", async () => {
    const { stanceOf, rulesOf } = await import("../../../main/presentation/screens/diplomacy/model");
    const { diplomacyOf: of, withDiplomacy: with_ } = await import("../../../main/engine/diplomacy/state");
    const start =
      europeStore().getState().game.view?.state ??
      (await import("../../../main/engine/resolution")).initialGameState(europe);
    const state = with_(start, {
      ...of(start),
      pacts: [
        { endTurn: 9, id: "p", members: [france, id("prussia")], signedTurn: 0, treatyId: "t", type: "coalition" }
      ]
    });
    expect(stanceOf(europe, state, france, id("prussia"))).toBe("allied");
    expect(() => rulesOf({ ...europe, diplomacy: undefined } as never)).toThrow("no treaties");
  });
});
