// @vitest-environment jsdom
// diplomacy-ui: treaties waiting (marks, the revision, withdrawing, changing terms) and the demand with a threat.
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDraft } from "../../../main/engine/diplomacy/drafts";
import { diplomacyOf } from "../../../main/engine/diplomacy/state";
import type { Clause, DraftBody, GameState, Order } from "../../../main/engine/types";
import DiplomacyScreen from "../../../main/screens/diplomacy/DiplomacyScreen";
import { openDraft, openSide } from "../../../main/screens/diplomacy/nav";
import { move } from "../../support/support";
import {
  inStore,
  Live,
  north,
  planningStore,
  republic,
  resetScreen,
  spainFull,
  started,
  withStore,
  toScreen
} from "./harness";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/diplomacyScreen";

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  resetScreen();
});

const funds = spainFull.diplomacy?.trade.resourceId ?? ("funds" as never);
const gift = (from = north, to = republic, amount = 4): Clause => ({
  amount,
  from,
  resourceId: funds,
  to,
  type: "transfer"
});

function drafted(author = north, clauses: readonly Clause[] = [gift()], extra: Partial<DraftBody> = {}): GameState {
  const made = createDraft(spainFull, started(), author, {
    clauses,
    lifetime: 3,
    parties: [republic, north],
    ...extra
  });
  if (!made.ok) throw new Error(JSON.stringify(made.refusal));
  return made.state;
}

function show(state: GameState, orders: readonly Order[] = []) {
  const store = planningStore(state, orders);
  inStore(store, <Live />);
  return { store, user: userEvent.setup() };
}

const marksOf = (store: ReturnType<typeof planningStore>): Record<string, string | undefined> => ({
  ...(store.getState().game.view?.state.diplomacy?.drafts[0]?.marks ?? {})
});

describe("treaties waiting", () => {
  it("are listed under Waiting with who is in them, the terms in words and your mark", () => {
    show(drafted());
    const row = screen.getByRole("button", { name: /^A treaty with Northern Insurgent Command/u });
    expect(row).toHaveTextContent(
      t("diplomacy.clauseTransfer", {
        amount: "4 Funds",
        from: "Northern Insurgent Command",
        to: "Republican Government"
      })
    );
    expect(row).toHaveTextContent(t("diplomacyScreen.mark.unmarked"));
  });

  it("open as a card: terms, who else, your mark, and Sign, Refuse, Withdraw", async () => {
    const { store, user } = show(drafted());
    await user.click(screen.getByRole("button", { name: /^A treaty with/u }));
    expect(screen.getByRole("heading", { name: t("diplomacyScreen.draftTitle") })).toHaveFocus();
    expect(
      screen.getByText(t("diplomacyScreen.waitingFor", { others: "Northern Insurgent Command" }))
    ).toBeInTheDocument();
    expect(screen.getByText(t("diplomacyScreen.markVisible"))).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.sign") }));
    await waitFor(() => {
      expect(marksOf(store)).toEqual({ republic: "signed" });
    });
    expect(screen.getByRole("button", { name: t("diplomacyScreen.sign") })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.refuse") }));
    await waitFor(() => {
      expect(marksOf(store)).toEqual({ republic: "refused" });
    });
  });

  it("withdraws: another side's draft is marked withdrawn, your own is taken back", async () => {
    const theirs = show(drafted());
    await theirs.user.click(screen.getByRole("button", { name: /^A treaty with/u }));
    await theirs.user.click(screen.getByRole("button", { name: "Withdraw" }));
    await waitFor(() => {
      expect(marksOf(theirs.store)).toEqual({ republic: "abandoned" });
    });
    cleanup();
    resetScreen();
    const mine = show(drafted(republic, [{ ...gift(republic, north) }]));
    await mine.user.click(screen.getByRole("button", { name: /^A treaty with/u }));
    await mine.user.click(screen.getByRole("button", { name: "Withdraw" }));
    await waitFor(() => {
      expect(mine.store.getState().game.view?.state.diplomacy?.drafts ?? []).toHaveLength(0);
    });
  });

  it("sends the revision the player read, and says so when it changed", async () => {
    const before = drafted();
    const store = planningStore(before);
    const view = inStore(store, <DiplomacyScreen scenario={spainFull} state={before} viewer={republic} />);
    const again = (state: GameState) =>
      withStore(store, <DiplomacyScreen scenario={spainFull} state={state} viewer={republic} />);
    const user = userEvent.setup();
    act(() => {
      toScreen(openDraft(diplomacyOf(before).drafts[0]?.id ?? ""));
    });
    const changed: GameState = {
      ...before,
      diplomacy: {
        ...diplomacyOf(before),
        drafts: diplomacyOf(before).drafts.map((draft) => ({
          ...draft,
          clauses: [gift(north, republic, 9)],
          revision: draft.revision + 1
        }))
      }
    };
    view.rerender(again(changed));
    expect(screen.getByRole("alert")).toHaveTextContent(t("diplomacyScreen.changed"));
    expect(screen.getByRole("button", { name: t("diplomacyScreen.sign") })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.readAgain") }));
    expect(screen.getByRole("button", { name: t("diplomacyScreen.sign") })).toBeEnabled();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows the terms as a table: one row for each clause, From, Gives, To, and the length as its caption", async () => {
    const { user } = show(drafted(republic, [gift(republic, north)]));
    await user.click(screen.getByRole("button", { name: /^A treaty with/u }));
    const table = screen.getByRole("table");
    for (const key of ["termFrom", "termGives", "termTo"] as const)
      expect(within(table).getByRole("columnheader", { name: t(`diplomacyScreen.${key}`) })).toBeInTheDocument();
    expect(within(table).getAllByRole("row")).toHaveLength(2);
    expect(
      within(table).getByText(t("diplomacyScreen.summaryLasts", { turns: t("diplomacyScreen.turns", { count: 3 }) }))
    ).toBeInTheDocument();
  });

  it("changes the terms of a waiting draft and says every mark was cleared", async () => {
    const { store, user } = show(drafted(republic, [gift(republic, north)]));
    await user.click(screen.getByRole("button", { name: /^A treaty with/u }));
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.changeTerms") }));
    expect(screen.getByText(t("diplomacyScreen.changesClear"))).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "More" }));
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.send") }));
    await waitFor(() => {
      expect(store.getState().game.view?.state.diplomacy?.drafts[0]?.revision).toBe(2);
    });
    expect(screen.getByRole("status")).toHaveTextContent(t("diplomacyScreen.youChanged"));
  });
});

describe("a demand with a threat", () => {
  const attack = move("republic", "rep-wad-ras-1", "madrid", "castilla-y-leon");

  it("is a separate flow, behind its own button, that says plainly what refusing means", async () => {
    const { user } = show(started(), [attack]);
    act(() => {
      toScreen(openSide(north));
    });
    expect(screen.getByRole("button", { name: t("diplomacyScreen.propose") })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.demand") }));
    expect(screen.getByRole("heading", { name: t("diplomacyScreen.demandTitle") })).toBeInTheDocument();
    expect(
      screen.getByText(/The orders you attach run only if Northern Insurgent Command refuses\. Refusing means war\./u)
    ).toBeInTheDocument();
    expect(screen.getByText(t("diplomacyScreen.demandLeaves"))).toBeInTheDocument();
    expect(
      screen.getByText(t("diplomacyScreen.demandWar", { side: "Northern Insurgent Command" }))
    ).toBeInTheDocument();
  });

  it("sends the demand with its attached orders, which leave the normal plan", async () => {
    const { store, user } = show(started(), [attack]);
    act(() => {
      toScreen(openSide(north));
    });
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.demand") }));
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.addToAsk") }));
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.choice.transfer") }));
    await user.click(screen.getByRole("checkbox", { name: /Castilla y León/u }));
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.demandSend") }));
    await waitFor(() => {
      expect(store.getState().game.view?.state.diplomacy?.drafts).toHaveLength(1);
    });
    const draft = store.getState().game.view?.state.diplomacy?.drafts[0];
    expect(draft?.ultimatum?.orders).toHaveLength(1);
    expect(draft?.marks).toEqual({ republic: "signed" });
    const session = store.getState().game.session;
    expect(session.phase === "planning" ? session.draft.plan.entries : [1]).toHaveLength(0);
    expect(within(document.body).queryByRole("alert")).toBeNull();
  });
});
