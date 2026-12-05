// chat-ui: the turn report's "statement-broken" line renders, and a tap opens the conversation it was heard in; the catalog's rules.
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { initialGameState } from "../../../main/engine/resolution";
import type { TurnOutcome } from "../../../main/engine/types";
import { chatScreen } from "../../../main/i18n/en/chatScreen";
import { loadDiplomacyWords } from "../../../main/presentation/diplomacyWords";
import { openTalk, resetDiplomacy, useDiplomacyPlace } from "../../../main/screens/diplomacy/nav";
import { OutcomeSummary } from "../../../main/screens/ResultPanels";
import { outcomeTalk } from "../../../main/screens/report/groups";
import { republic, south, spainFull } from "../diplomacy/harness";

afterEach(() => { cleanup(); resetDiplomacy(); });

const line = (channel: "group" | "pair" | "table"): TurnOutcome => ({ audience: [republic, south], channel, claim: "no-pact", intent: "attack", kind: "statement-broken", side: republic, speaker: south, stated: 1, to: republic });

describe("the report's broken statement", () => {
  it("says where each kind of statement opens", () => {
    expect(outcomeTalk(spainFull, line("table"))).toBe("table");
    expect(outcomeTalk(spainFull, line("pair"))).toBe("pair:republic:south");
    expect(outcomeTalk(spainFull, line("group"))).toBe("groups");
    expect(outcomeTalk(spainFull, { kind: "war-declared", between: [south, republic] })).toBeUndefined();
  });

  it("is a line in the Treaties group that opens the conversation when tapped", async () => {
    await loadDiplomacyWords();
    const open = vi.fn();
    render(<OutcomeSummary onOpenTalk={open} result={{ finalState: initialGameState(spainFull), outcomes: [line("pair")] }} scenario={spainFull} viewer={republic} />);
    for (const summary of screen.getAllByText(/Treaties/u)) summary.closest("details")?.setAttribute("open", "");
    const link = screen.getByRole("button", { name: /told you it would not attack you/u });
    expect(link).toHaveAccessibleName(/Open the conversation\.$/u);
    await userEvent.setup().click(link);
    expect(open).toHaveBeenCalledWith("pair:republic:south");
  });

  it("opens the table, a pair or the groups from the tab's place", () => {
    function Place(): string { return JSON.stringify(useDiplomacyPlace()); }
    const view = render(<Place />);
    openTalk("table");
    view.rerender(<Place />);
    expect(view.container.textContent).toBe('{"id":"table","view":"channel"}');
    openTalk("groups");
    view.rerender(<Place />);
    expect(view.container.textContent).toBe('{"view":"groups"}');
  });
});

describe("the screen's words", () => {
  it("never say \"and\" in a heading or a button, and show no id", () => {
    const labels = Object.entries(chatScreen).filter(([key]) => /(title|heading|button)$/iu.test(key.split(".").at(-1) ?? key) || ["talk", "table", "groups", "ask", "send", "more", "mute", "report", "showMuted", "newGroup", "startGroup", "cancel", "back", "backSide", "backGroups"].includes(key.split(".").at(-1) ?? ""));
    expect(labels.length).toBeGreaterThan(10);
    for (const [key, text] of labels) expect(text.toLowerCase(), key).not.toMatch(/\band\b|&/u);
    for (const [key, text] of Object.entries(chatScreen)) expect(text, key).not.toMatch(/\b[a-z]+:[a-z]+\b|too-many|bad-/u);
  });
});
