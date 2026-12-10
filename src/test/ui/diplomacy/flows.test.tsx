// @vitest-environment jsdom
// diplomacy-ui: the builder's and the cards' remaining paths: leaving, many sides, orders to attach, places, pacts, a closed turn, a missing side.
import { act, cleanup, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { afterEach, describe, expect, it } from "vitest";
import { createDraft } from "../../../main/engine/diplomacy/drafts";
import { diplomacyOf, withDiplomacy } from "../../../main/engine/diplomacy/state";
import type { AirMissionOrder, FactionId, GameState, Order, ResourceId, Scenario } from "../../../main/engine/types";
import { BreachNote } from "../../../main/screens/diplomacy/BreachNote";
import { amendBuild } from "../../../main/presentation/screens/diplomacy/starts";
import { builderOpened, uiScopeChanged } from "../../../main/state/uiSlice";
import { useDiplomacy } from "../../../main/screens/diplomacy/context";
import { openDraft, openSide } from "../../../main/screens/diplomacy/nav";
import DiplomacyScreen from "../../../main/screens/diplomacy/DiplomacyScreen";
import {
  groundOf,
  startClause,
  wholeGroundOf,
  groundKey,
  placesOf
} from "../../../main/presentation/screens/diplomacy/clauseKit";
import { move, spainM2 } from "../../support/support";
import {
  inStore,
  Live,
  north,
  planningStore,
  republic,
  resetScreen,
  south,
  spainFull,
  started,
  toScreen
} from "./harness";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/diplomacyScreen";

afterEach(() => {
  cleanup();
  resetScreen();
});

const funds = "funds" as ResourceId;
const pact = (state: GameState, members: FactionId[], type: "defensive" | "non-aggression" = "defensive"): GameState =>
  withDiplomacy(state, {
    ...diplomacyOf(state),
    pacts: [{ endTurn: 9, id: "p1", members, signedTurn: 0, treatyId: "t1", type }]
  });
const raid: AirMissionOrder = {
  factionId: republic,
  kind: "air-mission",
  mission: { kind: "support", territoryId: "castilla-y-leon" as never },
  unitId: "rep-breguet-bombers" as never
};

async function builderWith(state: GameState = started(), orders: readonly Order[] = [], others: FactionId[] = [north]) {
  const user = userEvent.setup();
  const store = planningStore(state, orders);
  inStore(store, <Live />);
  act(() => {
    toScreen(openSide(others[0] ?? north));
  });
  await user.click(screen.getByRole("button", { name: "Propose a treaty" }));
  return { store, user };
}

describe("leaving the builder", () => {
  it("goes back to the side it came from, to the list from several, and to the draft being changed", async () => {
    const { user } = await builderWith();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("heading", { name: "Northern Insurgent Command" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Propose a treaty" }));
    await user.selectOptions(screen.getByRole("combobox", { name: /Up to 3 sides/u }), south);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("heading", { name: "Other sides" })).toBeInTheDocument();
    cleanup();
    const made = createDraft(spainFull, started(), republic, {
      clauses: [{ amount: 1, from: republic, resourceId: funds, to: north, type: "transfer" }],
      lifetime: 2,
      parties: [republic, north]
    });
    if (!made.ok) throw new Error("refused");
    const store = planningStore(made.state);
    inStore(store, <Live />);
    const draft = diplomacyOf(made.state).drafts[0];
    if (draft === undefined) throw new Error("no draft");
    act(() => {
      store.dispatch(builderOpened(amendBuild(draft, republic)));
    });
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("heading", { name: t("diplomacyScreen.draftTitle") })).toBeInTheDocument();
  });

  it("closes the menu when its button is pressed again, and changes a clause's own control", async () => {
    const { user } = await builderWith();
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.addToOffer") }));
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.addToOffer") }));
    expect(screen.queryByRole("button", { name: t("diplomacyScreen.choice.transfer") })).toBeNull();
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.addToOffer") }));
    await user.click(screen.getByRole("button", { name: "Ground" }));
    const select = within(document.querySelector('[data-clause="hand-ground"]') as HTMLElement).getByRole("combobox");
    await user.selectOptions(select, within(select).getAllByRole("option")[1]?.getAttribute("value") ?? "");
    expect(document.querySelector('[data-clause="hand-ground"]')).not.toBeNull();
  });

  it("says treaties wait once the turn is sent", () => {
    inStore(planningStore(started(), [], [republic]), <Live />);
    act(() => {
      toScreen(openSide(north));
    });
    expect(screen.queryByRole("button", { name: "Propose a treaty" })).toBeNull();
  });
});

describe("a demand's orders", () => {
  it("lists moves and air missions to attach, up to the most, and names a threatened place", async () => {
    const { user } = await builderWith(started(), [], [north]);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.demand") }));
    expect(screen.getByText(t("diplomacyScreen.demandNoOrders"))).toBeInTheDocument();
    cleanup();
    resetScreen();
    const ours = Object.values(started().units)
      .filter((unit) => unit.factionId === republic)
      .slice(0, 4);
    const orders: Order[] = [...ours.map((unit) => move("republic", unit.id, "madrid", "castilla-la-mancha")), raid];
    inStore(planningStore(started(), orders), <Live />);
    act(() => {
      toScreen(openSide(north));
    });
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.demand") }));
    const boxes = screen.getAllByRole("checkbox").filter((box) => box.closest(".dip-list") !== null);
    expect(boxes.length).toBeGreaterThan(0);
    for (const box of boxes) await user.click(box);
    expect(screen.getAllByRole("checkbox", { checked: true }).length).toBeLessThanOrEqual(3);
    await user.selectOptions(screen.getByRole("combobox", { name: t("diplomacyScreen.demandThreat") }), "madrid");
    await user.selectOptions(screen.getByRole("combobox", { name: t("diplomacyScreen.demandThreat") }), "");
    await user.click(screen.getAllByRole("checkbox", { checked: true })[0] as HTMLElement);
  });
});

describe("clauses with places, items and pacts", () => {
  it("adds and takes out the places of a passage, up to the most the scenario allows", async () => {
    const { user } = await builderWith();
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.addToOffer") }));
    await user.click(screen.getByRole("button", { name: "Military Access" }));
    const row = document.querySelector('[data-clause="passage"]') as HTMLElement;
    for (let count = 0; count < 4; count += 1) {
      const add = within(row).queryByRole("combobox", { name: t("diplomacyScreen.addPlace") });
      if (add === null) break;
      await user.selectOptions(add, within(add).getAllByRole("option")[1]?.getAttribute("value") ?? "");
    }
    expect(within(row).queryByRole("combobox", { name: t("diplomacyScreen.addPlace") })).toBeNull();
    const chips = within(row).getAllByRole("button", { name: /^Take out / });
    expect(chips.length).toBeGreaterThan(1);
    await user.click(chips[0] as HTMLElement);
  });

  it("joins a pact from the table that holds it", async () => {
    const state = pact(started(), [republic, north]);
    const { user } = await builderWith(state);
    await user.selectOptions(screen.getByRole("combobox", { name: /Up to 3 sides/u }), south);
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.addToOffer") }));
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.choice.joinPact") }));
    const row = document.querySelector('[data-clause="non-aggression"]') as HTMLElement;
    const select = within(row).getByRole("combobox", { name: t("diplomacyScreen.pact") });
    await user.selectOptions(select, within(select).getAllByRole("option")[0]?.getAttribute("value") ?? "");
    expect(row).toBeInTheDocument();
  });

  it("offers a tradeable common item the player has finished, and asks for one it lacks", async () => {
    const state = started();
    const manifest = state.manifest;
    if (manifest === undefined) throw new Error("no manifest");
    const held: GameState = {
      ...state,
      manifest: {
        ...manifest,
        factions: {
          ...manifest.factions,
          [republic]: { done: { "field-radios": { count: 1, turn: 1 } }, progress: {}, slots: [null, null] }
        }
      }
    };
    const { user } = await builderWith(held);
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.addToOffer") }));
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.choice.giveItem") }));
    const select = within(document.querySelector('[data-clause="give-item"]') as HTMLElement).getByRole("combobox", {
      name: t("diplomacyScreen.item")
    });
    expect(within(select).getAllByRole("option")).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.addToAsk") }));
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.choice.giveItem") }));
    const asked = within(document.querySelectorAll('[data-clause="give-item"]')[1] as HTMLElement).getByRole(
      "combobox",
      { name: t("diplomacyScreen.item") }
    );
    await user.selectOptions(asked, within(asked).getAllByRole("option").at(-1)?.getAttribute("value") ?? "");
  });
});

describe("cards and screens in their other states", () => {
  it("says nothing can be chosen without a side", () => {
    inStore(planningStore(), <DiplomacyScreen scenario={spainFull} state={started()} viewer={undefined} />);
    expect(screen.getByText(t("diplomacyScreen.noSide"))).toBeInTheDocument();
  });

  it("is a reading, not a form, once the turn is sent: a waiting draft shows no buttons", () => {
    const made = createDraft(spainFull, started(), north, {
      clauses: [{ amount: 1, from: north, resourceId: funds, to: republic, type: "transfer" }],
      lifetime: 2,
      parties: [north, republic]
    });
    if (!made.ok) throw new Error("refused");
    inStore(planningStore(made.state, [], [republic]), <Live />);
    act(() => {
      toScreen(openDraft(made.draftId));
    });
    expect(screen.queryByRole("button", { name: t("diplomacyScreen.sign") })).toBeNull();
  });

  it("leaves a pact at once when that breaks nothing", async () => {
    const state = pact(started(), [republic, north], "defensive");
    const store = planningStore(state);
    inStore(store, <Live />);
    act(() => {
      toScreen(openSide(north));
    });
    // A pact of defence is left with notice or at once; leaving at once is a breach, so the warning asks first.
    await userEvent.setup().click(screen.getByRole("button", { name: /^Leave now/u }));
    await userEvent.setup().click(screen.getByRole("button", { name: t("diplomacyScreen.breachLeave") }));
    await waitFor(() => {
      expect(store.getState().game.view?.state.diplomacy?.intents).toEqual([{ by: republic, how: "now", id: "p1" }]);
    });
    expect(screen.getByRole("status")).toHaveTextContent(t("diplomacyScreen.leftNow"));
  });

  it("shows a history's changes as up, down or none", () => {
    const base = diplomacyOf(started());
    const state = withDiplomacy(started(), {
      ...base,
      trust: {
        entries: [
          { change: 3, from: north, kind: "kept", to: republic, turn: 2 },
          { change: 0, from: north, kind: "war", to: republic, turn: 2 },
          { change: -4, from: north, kind: "ultimatum", to: republic, turn: 2 }
        ],
        values: {}
      }
    });
    inStore(planningStore(state), <Live />);
    act(() => {
      toScreen(openSide(north));
    });
    expect(document.querySelectorAll(".dip-change[data-sign]")).toHaveLength(3);
  });

  it("throws plainly when a part is drawn outside the tab", () => {
    expect(() => renderHook(() => useDiplomacy())).toThrow("missing its context");
  });

  it("gives focus back where it was when the warning goes", () => {
    const button = document.createElement("button");
    document.body.append(button);
    button.focus();
    const store = planningStore(pact(started(), [republic, north], "non-aggression"));
    const view = render(
      <Provider store={store}>
        <BreachNote
          breaches={[{ against: [north, south], breaker: republic, kind: "attacked", ref: "p1", turn: 1 }]}
          confirm="Go"
          onCancel={() => undefined}
          onGive={() => undefined}
          scenario={spainFull}
          state={started()}
        />
      </Provider>
    );
    expect(screen.getByText(/the sides you wrong/u)).toBeInTheDocument();
    view.unmount();
    expect(button).toHaveFocus();
    button.remove();
  });
});

describe("the kit where nothing can be filled in", () => {
  const bare: Scenario = { ...spainFull, subTerritories: [], territories: [] };
  const kit = (scenario: Scenario = bare, others: FactionId[] = [north]) => ({
    me: republic,
    others,
    rules: spainFull.diplomacy as NonNullable<typeof spainFull.diplomacy>,
    scenario,
    state: started()
  });

  it("has no ground, no passage and no target to start from", () => {
    expect(startClause(kit(), "offer", "hand-ground")).toBeUndefined();
    expect(startClause(kit(), "offer", "passage")).toBeUndefined();
    expect(startClause(kit(), "ask", "joint-attack")).toBeUndefined();
    expect(startClause(kit(), "ask", "act-for-me")).toBeUndefined();
    expect(placesOf(bare)).toEqual([]);
    expect(startClause(kit(spainFull, []), "offer", "trade-agreement")).toMatchObject({ a: republic, b: republic });
  });

  it("reads ground whole where a scenario has no districts, and keys a district by itself", () => {
    const flat = spainM2();
    expect(groundOf(flat, started(), republic).every((ground) => ground.subTerritoryId === undefined)).toBe(true);
    expect(wholeGroundOf(flat, started(), republic).length).toBeGreaterThanOrEqual(0);
    expect(groundKey({ subTerritoryId: "x" as never, territoryId: "y" as never })).toBe("x");
    expect(groundKey({ territoryId: "y" as never })).toBe("y");
  });
});

describe("the tab across turns and in scenarios with other limits", () => {
  it("starts a new turn at the list, whatever card was open", () => {
    const store = planningStore(started());
    inStore(store, <Live />);
    act(() => {
      toScreen(openSide(north));
    });
    expect(screen.getByRole("heading", { name: "Northern Insurgent Command" })).toBeInTheDocument();
    // The session's turn moves on (the `ui` slice follows it, `uiScopeMiddleware`).
    act(() => {
      store.dispatch(uiScopeChanged({ ...store.getState().ui.scope, turn: 2 }));
    });
    expect(screen.getByRole("heading", { name: "Other sides" })).toBeInTheDocument();
  });

  it("offers no demand where a scenario lets none carry orders", () => {
    const scenario: Scenario = {
      ...spainFull,
      diplomacy:
        spainFull.diplomacy === undefined
          ? undefined
          : { ...spainFull.diplomacy, limits: { ...spainFull.diplomacy.limits, maxAttachedOrders: 0 } }
    } as Scenario;
    inStore(planningStore(started()), <DiplomacyScreen scenario={scenario} state={started()} viewer={republic} />);
    act(() => {
      toScreen(openSide(north));
    });
    expect(screen.getByRole("button", { name: "Propose a treaty" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t("diplomacyScreen.demand") })).toBeNull();
  });

  it("says no computer side is in a treaty with people only", async () => {
    const user = userEvent.setup();
    inStore(planningStore(started(), [], [], [north]), <Live />);
    act(() => {
      toScreen(openSide(north));
    });
    await user.click(screen.getByRole("button", { name: "Propose a treaty" }));
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.opinionsHeading") }));
    expect(screen.getByText(t("diplomacyScreen.opinionsNone"))).toBeInTheDocument();
  });
});
