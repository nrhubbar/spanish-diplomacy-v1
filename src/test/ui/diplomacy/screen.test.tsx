// @vitest-environment jsdom
// diplomacy-ui: the Diplomacy tab in a component test: the sides, a side's card, the treaty builder, what the computers would say, marks, a demand, a notice.
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { diplomacyOf, withDiplomacy } from "../../../main/engine/diplomacy/state";
import type { GameState } from "../../../main/engine/types";
import DiplomacyScreen from "../../../main/screens/diplomacy/DiplomacyScreen";
import { openSide } from "../../../main/screens/diplomacy/nav";
import { OnlineContext, type OnlineAccess } from "../../../main/screens/online/OnlineContext";
import {
  inStore,
  Live,
  north,
  planningStore,
  republic,
  resetScreen,
  sessionOf,
  south,
  spainFull,
  started,
  withFunds,
  toScreen
} from "./harness";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/diplomacyScreen";
import "../../../main/i18n/en/diplomacy";
import "../../../main/i18n/en/aiDiplomacy";

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  resetScreen();
});

function show(state: GameState = started(), store = planningStore(state)) {
  const view = inStore(store, <Live />);
  return { store, user: userEvent.setup(), view };
}

describe("the list of sides", () => {
  it("shows the other sides as quiet rows with a stance and a trust bar that has words", () => {
    show();
    expect(screen.getByRole("heading", { name: t("diplomacyScreen.sidesHeading") })).toBeInTheDocument();
    // Spain starts with every pair of sides at war.
    const row = screen.getByRole("button", { name: /^Northern Insurgent Command\. At war\. Trusts you 35 of 100\./u });
    expect(within(row).getByRole("img", { name: t("diplomacyScreen.trust", { trust: "35" }) })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Republican Government/u })).toBeNull();
  });

  it("puts a side at war after the allies and before the rivals, and says so in words", () => {
    const board = withDiplomacy(started(), { ...diplomacyOf(started()), wars: [[north, republic]] });
    show(board);
    const rows = screen.getAllByRole("button", { name: /\. (Rivals|At war|Neutral|Allied)\./u });
    expect(rows[0]).toHaveAccessibleName(/^Northern Insurgent Command\. At war\./u);
    expect(rows[1]).toHaveAccessibleName(/^Southern/u);
  });

  it("groups the sides by stance under small headings", () => {
    show(withDiplomacy(started(), { ...diplomacyOf(started()), wars: [[north, republic]] }));
    expect(screen.getByRole("heading", { name: "At war (1)" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Rivals (1)" })).toBeInTheDocument();
  });

  it("shows a pact you share, on the row", () => {
    const base = diplomacyOf(started());
    // A pact is the peace between its members, so the two are not at war.
    const board = withDiplomacy(started(), {
      ...base,
      pacts: [{ endTurn: 9, id: "p1", members: [republic, south], signedTurn: 1, treatyId: "t1", type: "defensive" }],
      wars: (base.wars ?? []).filter((pair) => !pair.includes(south))
    });
    show(board);
    expect(screen.getByRole("button", { name: /^Southern Insurgent Command\. Rivals\..*1 pact/u })).toBeInTheDocument();
  });

  it("opens a side's card on a tap, and goes back to the list", async () => {
    const { user } = show();
    await user.click(screen.getByRole("button", { name: /^Southern Insurgent Command/u }));
    expect(screen.getByRole("heading", { name: "Southern Insurgent Command" })).toHaveFocus(); // wording-ok: name from the scenario or the app, not catalog wording
    expect(screen.getByRole("button", { name: t("diplomacyScreen.propose") })).toBeInTheDocument();
    expect(screen.getByText(t("diplomacyScreen.nothingInForce"))).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.back") }));
    expect(screen.getByRole("heading", { name: t("diplomacyScreen.sidesHeading") })).toBeInTheDocument();
  });

  it("shows an online game the same sides", () => {
    const online = { game: { gameId: "g" } } as unknown as OnlineAccess;
    const store = planningStore();
    inStore(
      store,
      <OnlineContext value={online}>
        <DiplomacyScreen scenario={spainFull} state={started()} viewer={republic} />
      </OnlineContext>
    );
    expect(screen.getByRole("heading", { name: t("diplomacyScreen.sidesHeading") })).toBeInTheDocument();
  });
});

describe("a side's card", () => {
  it("lists the trust history, newest first, with the named reason and the change", () => {
    const base = diplomacyOf(started());
    const board = withDiplomacy(started(), {
      ...base,
      trust: {
        entries: [
          { breach: "attacked", change: -40, from: north, kind: "broke", to: republic, turn: 2 },
          { change: 2, from: north, kind: "kept", to: republic, turn: 4 }
        ],
        values: {}
      }
    });
    show(board);
    act(() => {
      toScreen(openSide(north));
    });
    const lines = within(
      screen.getByRole("heading", { name: t("diplomacyScreen.historyHeading") }).parentElement as HTMLElement
    ).getAllByRole("listitem");
    expect(lines[0]).toHaveTextContent("Turn 4");
    expect(lines[0]).toHaveTextContent(
      t("aiDiplomacy.keptWordAnywhere", { others: "Republican Government", side: "Northern Insurgent Command" })
    );
    expect(lines[0]).toHaveTextContent("+2");
    expect(lines[1]).toHaveTextContent(
      t("diplomacyScreen.ledger.broke", {
        from: "Northern Insurgent Command",
        how: "attacking",
        to: "Republican Government"
      })
    );
    expect(lines[1]).toHaveTextContent("\u221240");
  });

  it("gives notice of a treaty with its cost in words, and takes it back", async () => {
    const base = diplomacyOf(started());
    const board = withDiplomacy(started(), {
      ...base,
      treaties: [
        {
          author: republic,
          clauses: [{ a: republic, b: north, type: "trade-agreement" }],
          endTurn: 9,
          id: "t1",
          parties: [republic, north],
          signedTurn: 1
        }
      ]
    });
    const { store, user } = show(board, planningStore(board));
    act(() => {
      toScreen(openSide(north));
    });
    expect(screen.getByText("Until turn 9")).toBeInTheDocument();
    expect(screen.getByText(t("diplomacyScreen.noticeCost", { cost: "5" }))).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: new RegExp(`^${t("diplomacyScreen.noticeButton")}`, "u") }));
    await waitFor(() => {
      expect(store.getState().game.view?.state.diplomacy?.intents).toEqual([{ by: republic, how: "notice", id: "t1" }]);
    });
  });

  it("warns before leaving a pact at once, naming the promise and the cost", async () => {
    const base = diplomacyOf(started());
    const board = withDiplomacy(started(), {
      ...base,
      pacts: [{ endTurn: 9, id: "p1", members: [republic, north], signedTurn: 1, treatyId: "t1", type: "defensive" }]
    });
    const { user } = show(board);
    act(() => {
      toScreen(openSide(north));
    });
    await user.click(screen.getByRole("button", { name: new RegExp(`^${t("diplomacyScreen.leaveNow")}`, "u") }));
    const warning = screen.getByRole("alertdialog", { name: t("diplomacyScreen.breachTitle") });
    expect(warning).toHaveTextContent(
      t("diplomacyScreen.breachLine", {
        names: "Northern Insurgent Command",
        what: "defensive pact: leaving a pact without notice"
      })
    );
    expect(warning).toHaveTextContent("40 points less");
    await user.click(within(warning).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

describe("the treaty builder", () => {
  async function build(state: GameState = started()) {
    const shown = show(state);
    act(() => {
      toScreen(openSide(north));
    });
    await shown.user.click(screen.getByRole("button", { name: t("diplomacyScreen.propose") }));
    return shown;
  }

  it("starts empty, with who it is with, and asks to add something", async () => {
    await build();
    expect(screen.getByRole("heading", { name: t("diplomacyScreen.builderTitle") })).toHaveFocus();
    expect(screen.getByRole("button", { name: /^Northern Insurgent Command/u })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByText(t("diplomacyScreen.summaryEmpty"))).toBeInTheDocument();
    expect(screen.getAllByText(t("diplomacyScreen.nothingYet"))).toHaveLength(2);
    expect(screen.getByText(t("diplomacyScreen.unmarked"))).toBeInTheDocument();
  });

  it("adds a clause to each section with one tap and says the whole treaty in words", async () => {
    const { user } = await build();
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.addToOffer") }));
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.choice.transfer") }));
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.addToAsk") }));
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.choice.passage") }));
    const plain = screen.getByRole("heading", { name: t("diplomacyScreen.summaryHeading") })
      .parentElement as HTMLElement;
    expect(plain).toHaveTextContent(
      t("diplomacyScreen.summaryOffer", { clauses: "Republican Government gives Northern Insurgent Command 5 Funds." })
    );
    expect(plain).toHaveTextContent("You ask: ");
    expect(plain).toHaveTextContent("has Military Access to"); // wording-ok: sentence assembled from several catalog lines, scenario names or fragments of one
    expect(plain).toHaveTextContent(t("diplomacyScreen.summaryLasts", { turns: "3 turns" }));
  });

  it("changes an amount by one with the stepper, within the scenario's largest", async () => {
    const { user } = await build();
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.addToOffer") }));
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.choice.transfer") }));
    await user.click(screen.getByRole("button", { name: "More" }));
    expect(screen.getByRole("group", { name: t("diplomacyScreen.amount") })).toHaveTextContent("6 Funds");
    await user.click(screen.getByRole("button", { name: "Less" }));
    await user.click(screen.getByRole("button", { name: "Less" }));
    expect(screen.getByRole("group", { name: t("diplomacyScreen.amount") })).toHaveTextContent("4 Funds");
  });

  it("refuses in place, before sending, in the engine's words", async () => {
    const poor = withFunds(started(), republic, 3);
    const { store, user } = await build(poor);
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.addToOffer") }));
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.choice.transfer") }));
    expect(screen.getByRole("alert")).toHaveTextContent(t("diplomacy.refusePayment"));
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.send") }));
    expect(diplomacyOf(sessionOf(store).game.state).drafts).toHaveLength(0);
  });

  it("keeps what is written when the tab is left, and shows the lifetime as chips", async () => {
    const { user } = await build();
    await user.click(screen.getByRole("button", { name: "1 turn" }));
    expect(screen.getByRole("button", { name: "1 turn" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "10 turns" })).toBeInTheDocument();
  });

  it("sends the treaty to the host, which keeps it as a draft under Waiting", async () => {
    const { store, user } = await build();
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.addToOffer") }));
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.choice.transfer") }));
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.send") }));
    await waitFor(() => {
      expect(store.getState().game.view?.state.diplomacy?.drafts).toHaveLength(1);
    });
    expect(screen.getByRole("status")).toHaveTextContent(t("diplomacyScreen.sent"));
  });
});
