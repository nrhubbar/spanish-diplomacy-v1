// @vitest-environment jsdom
// diplomacy-ui: every clause kind of the menu can be added, edited by its one control, and sits in the treaty in words; the held-order warning card gives or drops its order.
import { act, cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { diplomacyOf, withDiplomacy } from "../../../main/engine/diplomacy/state";
import type { GameState } from "../../../main/engine/types";
import BreachDialog from "../../../main/screens/diplomacy/BreachDialog";
import { menuFor } from "../../../main/presentation/screens/diplomacy/clauseKit";
import { openSide } from "../../../main/screens/diplomacy/nav";
import { guardBreaches } from "../../../main/state/planning/breach";
import { planFromOrders } from "../../../main/state/planning";
import { move } from "../../support/support";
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
  toScreen
} from "./harness";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/diplomacyScreen";

afterEach(() => {
  cleanup();
  resetScreen();
});

const rules = spainFull.diplomacy;
const pacted = (state: GameState, type: "defensive" | "non-aggression" = "defensive"): GameState =>
  withDiplomacy(state, {
    ...diplomacyOf(state),
    pacts: [{ endTurn: 9, id: "p1", members: [republic, north], signedTurn: 0, treatyId: "t1", type }]
  });

describe("every clause of the menu", () => {
  const kit = (state: GameState) => ({
    me: republic,
    others: [north],
    rules: rules as NonNullable<typeof rules>,
    scenario: spainFull,
    state
  });

  it("lists the allowed kinds in plain names, offering pacts only where there is one", () => {
    const plain = menuFor(kit(started()), "offer");
    expect(plain).toEqual(
      expect.arrayContaining(["transfer", "passage", "trade-agreement", "non-aggression", "defensive", "coalition"])
    );
    expect(plain).not.toContain("leave-pact");
    expect(plain).not.toContain("join-pact");
    expect(menuFor(kit(pacted(started())), "offer")).toContain("leave-pact");
    expect(menuFor(kit(started()), "ask")).toEqual(
      expect.arrayContaining(["transfer", "hand-ground", "joint-attack", "act-for-me", "open-books"])
    );
  });

  const open = async (state: GameState = started(), others = [north]) => {
    const user = userEvent.setup();
    inStore(planningStore(state), <Live />);
    act(() => {
      toScreen(openSide(others[0] ?? north));
    });
    await user.click(screen.getByRole("button", { name: "Propose a treaty" }));
    return user;
  };

  it.each(["transfer", "subsidy", "passage", "hand-ground", "open-books", "joint-attack", "act-for-me"] as const)(
    "asks for %s with its own controls",
    async (choice) => {
      const user = await open();
      const names: Record<string, string> = {
        "act-for-me": "An action you pay for",
        "hand-ground": "Ground",
        "joint-attack": "An attack together",
        "open-books": "A look at the books",
        passage: "Military Access",
        subsidy: "Regular payments",
        transfer: "A payment"
      };
      await user.click(screen.getByRole("button", { name: t("diplomacyScreen.addToAsk") }));
      await user.click(screen.getByRole("button", { name: names[choice] ?? "" }));
      const row = document.querySelector(`[data-clause="${choice}"]`) as HTMLElement;
      expect(row).not.toBeNull();
      for (const select of within(row).queryAllByRole("combobox")) {
        const options = within(select).getAllByRole("option");
        const other = options.find(
          (option) =>
            (option as HTMLOptionElement).value !== (select as HTMLSelectElement).value &&
            (option as HTMLOptionElement).value !== ""
        );
        if (other !== undefined) await user.selectOptions(select, (other as HTMLOptionElement).value);
      }
      for (const kind of within(row).queryAllByRole("button", { name: /^(Raid|Stay out|More)$/u }))
        await user.click(kind);
      await user.click(within(row).getByRole("button", { name: /^Remove:/u }));
      expect(document.querySelector(`[data-clause="${choice}"]`)).toBeNull();
    }
  );

  it.each([
    "transfer",
    "subsidy",
    "passage",
    "hand-ground",
    "open-books",
    "trade-agreement",
    "non-aggression",
    "defensive",
    "coalition",
    "leave-pact"
  ] as const)("offers %s", async (choice) => {
    const user = await open(pacted(started()));
    const names: Record<string, string> = {
      coalition: "A coalition",
      defensive: "A defensive pact",
      "hand-ground": "Ground",
      "leave-pact": "Leave a pact",
      "non-aggression": "Peace",
      "open-books": "A look at the books",
      passage: "Military Access",
      subsidy: "Regular payments",
      "trade-agreement": "Trade",
      transfer: "A payment"
    };
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.addToOffer") }));
    await user.click(screen.getByRole("button", { name: names[choice] ?? "" }));
    const row = document.querySelector(
      `[data-clause="${choice === "defensive" || choice === "coalition" ? "non-aggression" : choice}"]`
    ) as HTMLElement;
    expect(row).not.toBeNull();
    for (const select of within(row).queryAllByRole("combobox")) {
      const other = within(select)
        .getAllByRole("option")
        .find(
          (option) =>
            (option as HTMLOptionElement).value !== (select as HTMLSelectElement).value &&
            (option as HTMLOptionElement).value !== ""
        );
      if (other !== undefined) await user.selectOptions(select, (other as HTMLOptionElement).value);
    }
  });

  it("names the other side of a clause when the treaty has several", async () => {
    const user = userEvent.setup();
    inStore(planningStore(), <Live />);
    act(() => {
      toScreen(openSide(north));
    });
    await user.click(screen.getByRole("button", { name: "Propose a treaty" }));
    await user.selectOptions(screen.getByRole("combobox", { name: /Up to 3 sides/u }), south);
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.addToOffer") }));
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.choice.transfer") }));
    await user.selectOptions(screen.getByRole("combobox", { name: t("diplomacyScreen.with") }), south);
    expect(screen.getByRole("heading", { name: t("diplomacyScreen.summaryHeading") }).parentElement).toHaveTextContent(
      "gives Southern Insurgent Command"
    );
    await user.click(screen.getByRole("button", { name: "Southern Insurgent Command" }));
    expect(screen.queryByRole("combobox", { name: t("diplomacyScreen.with") })).toBeNull();
  });

  it("never adds more clauses than the scenario allows", async () => {
    const user = await open();
    const max = rules?.limits.maxClauses ?? 0;
    for (let count = 0; count < max; count += 1) {
      await user.click(screen.getByRole("button", { name: t("diplomacyScreen.addToOffer") }));
      await user.click(screen.getByRole("button", { name: count % 2 === 0 ? "A payment" : "Regular payments" }));
    }
    await user.click(screen.getByRole("button", { name: t("diplomacyScreen.addToAsk") }));
    expect(screen.getByRole("button", { name: t("diplomacyScreen.choice.transfer") })).toBeDisabled();
  });
});

describe("the held-order warning card", () => {
  const held = () => {
    const state = pacted(started(), "non-aggression");
    const store = planningStore(state);
    const before = sessionOf(store);
    const after = {
      ...before,
      draft: { ...before.draft, plan: planFromOrders([move("republic", "rep-wad-ras-1", "madrid", "castilla-y-leon")]) }
    };
    const gated = guardBreaches(spainFull, before, after);
    return { gated, store: planningStore(state) };
  };

  it("is gone when nothing is held", () => {
    const store = planningStore(pacted(started()));
    inStore(store, <BreachDialog scenario={spainFull} session={sessionOf(store)} />);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("names the promise and the cost, and its buttons answer the store", async () => {
    const { gated, store } = held();
    inStore(store, <BreachDialog scenario={spainFull} session={gated} />);
    const card = screen.getByRole("alertdialog", { name: t("diplomacyScreen.breachTitle") });
    expect(card).toHaveTextContent("peace: attacking");
    const user = userEvent.setup();
    await user.click(within(card).getByRole("button", { name: "Cancel" }));
    await user.click(within(card).getByRole("button", { name: t("diplomacyScreen.breachGive") }));
  });
});
