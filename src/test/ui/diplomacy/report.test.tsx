// @vitest-environment jsdom
// diplomacy-ui: the report's Treaties lines open the card of the side they are about; the words of the screen follow the catalog's rules.
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { initialGameState } from "../../../main/engine/resolution";
import type { TurnOutcome } from "../../../main/engine/types";
import { diplomacyScreen } from "../../../main/i18n/en/diplomacyScreen";
import { loadDiplomacyWords } from "../../../main/presentation/diplomacy/treatyWords";
import { OutcomeSummary } from "../../../main/screens/ResultPanels";
import { outcomeSide } from "../../../main/presentation/screens/report/groups";
import { north, republic, south, spainFull } from "./harness";

afterEach(cleanup);

const outcomes: readonly TurnOutcome[] = [
  {
    author: republic,
    clauses: [{ a: republic, b: north, type: "trade-agreement" }],
    endTurn: 5,
    kind: "treaty-signed",
    parties: [republic, north],
    treatyId: "t1"
  },
  { breach: { against: [republic], breaker: south, kind: "attacked", ref: "p1", turn: 1 }, kind: "promise-broken" },
  { kind: "war-declared", between: [north, republic] }
] as unknown as readonly TurnOutcome[];

describe("the report's treaty lines", () => {
  it("name the other side a line is about, never the reader's own", () => {
    expect(outcomeSide(outcomes[0] as TurnOutcome, republic)).toBe(north);
    expect(outcomeSide(outcomes[1] as TurnOutcome, republic)).toBe(south);
    expect(outcomeSide(outcomes[2] as TurnOutcome, republic)).toBe(north);
    expect(
      outcomeSide(
        { kind: "ultimatum-orders", author: republic, draftId: "d", ordersDropped: 0, ordersRun: 1 },
        republic
      )
    ).toBeUndefined();
    expect(outcomeSide(outcomes[0] as TurnOutcome, undefined)).toBe(republic);
  });

  it("open that side's card when tapped, and are plain lines where nothing opens them", async () => {
    await loadDiplomacyWords();
    const open = vi.fn();
    render(
      <OutcomeSummary
        onOpenSide={open}
        result={{ finalState: initialGameState(spainFull), outcomes }}
        scenario={spainFull}
        viewer={republic}
      />
    );
    for (const summary of screen.getAllByText(/Treaties/u)) summary.closest("details")?.setAttribute("open", "");
    const link = screen.getByRole("button", { name: /broke its word/u });
    await userEvent.setup().click(link);
    expect(open).toHaveBeenCalledWith(south);
    cleanup();
    render(
      <OutcomeSummary
        result={{ finalState: initialGameState(spainFull), outcomes }}
        scenario={spainFull}
        viewer={republic}
      />
    );
    expect(screen.queryByRole("button", { name: /Show in Diplomacy/u })).toBeNull();
  });
});

describe("the screen's words", () => {
  const labels = Object.entries(diplomacyScreen).filter(
    ([key]) =>
      /(title|heading|button)$/iu.test(key.split(".").at(-1) ?? key) ||
      [
        "propose",
        "send",
        "sendChanges",
        "cancel",
        "sign",
        "refuse",
        "withdraw",
        "demand",
        "add",
        "remove",
        "noticeButton",
        "leaveNow",
        "breachGive",
        "breachCancel",
        "readAgain",
        "changeTerms",
        "takeBack",
        "demandSend"
      ].includes(key.split(".").at(-1) ?? "")
  );

  it('never say "and" in a heading or a button', () => {
    expect(labels.length).toBeGreaterThan(15);
    for (const [key, text] of labels) expect(text.toLowerCase(), key).not.toMatch(/\band\b|&/u);
  });
});
