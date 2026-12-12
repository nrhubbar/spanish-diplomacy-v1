// @vitest-environment jsdom
// chat-ui: what is said in a conversation about a statement that did not hold, the unit pieces (bands, what is read, the limit lock), Europe's long list of sides.
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { initialGameState } from "../../../main/engine/resolution";
import type { TurnOutcome } from "../../../main/engine/types";
import { bandOf, latestIn, unreadIn, voicesOf } from "../../../main/presentation/screens/diplomacy/chat";
import { shutFor } from "../../../main/screens/diplomacy/chat/talk";
import type { TalkTurned } from "../../../main/state/uiSlice";
import { europe, europeStore, france, inStore, LiveEurope } from "../diplomacy/harness";
import {
  channelOf,
  north,
  renderChannel,
  republic,
  resetAll,
  say,
  south,
  spainFull,
  started,
  talking
} from "./harness";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/chatScreen";
import "../../../main/i18n/en/hostRefusals";

beforeEach(resetAll);
afterEach(() => {
  cleanup();
  resetAll();
});

const broken = (partial: Partial<Extract<TurnOutcome, { readonly kind: "statement-broken" }>>): TurnOutcome => ({
  audience: [republic, south],
  channel: "pair",
  claim: "no-pact",
  intent: "attack",
  kind: "statement-broken",
  side: republic,
  speaker: south,
  stated: 1,
  to: republic,
  ...partial
});

describe("a statement that did not hold", () => {
  it("is a quiet line in the conversation where it was heard, with the facts and nothing more", () => {
    const state = talking([
      channelOf("pair:republic:south", "pair", [republic, south], [say(republic, 1, "Hello", 1)])
    ]);
    renderChannel("pair:republic:south", state, { history: [{ outcomes: [broken({})], turnNumber: 1 }] });
    expect(
      screen.getByText(t("chatScreen.brokeNoAttack", { side: "you", speaker: "The Southern Command", to: "you" }))
    ).toBeInTheDocument();
  });

  it("reads for each kind of statement, at the table and in a group", () => {
    const state = talking([
      channelOf("table", "table", [], []),
      channelOf("group:abc", "group", [republic, north, south], [])
    ]);
    const outcomes = [
      broken({ channel: "table", claim: "yes", intent: "attack", side: north }),
      broken({ channel: "table", claim: "yes", intent: "join", side: north }),
      broken({ channel: "table", claim: "yes", intent: "keep", side: north, stated: 2 })
    ];
    renderChannel("table", state, { history: [{ outcomes, turnNumber: 1 }] });
    expect(
      screen.getByText(/^The Southern Command told the table it would attack the Northern Command, and did not\.$/u)
    ).toBeInTheDocument();
    expect(screen.getByText(/told the table it would join the attack on/u)).toBeInTheDocument();
    expect(screen.getByText(/told the table it would keep its promise to/u)).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { name: /^Turn / })).toHaveLength(2);
    cleanup();
    renderChannel("group:abc", state, {
      history: [{ outcomes: [broken({ audience: [republic, north, south], channel: "group" })], turnNumber: 1 }]
    });
    expect(screen.getByText(/told this group it would not attack you, and then did\.$/u)).toBeInTheDocument();
  });

  it("turns the box off in a turn that is over, with the host's words", () => {
    renderChannel("table", started(), { act: false });
    expect(screen.getByLabelText(t("chatScreen.composerLabel"))).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent(t("hostRefusals.turnEnded"));
  });
});

describe("what the screen works out", () => {
  const rules = voicesOf(spainFull);

  it("puts a computer's trust in you into the engine's four bands", () => {
    expect([10, 30, 50, 90].map((trust) => bandOf(rules, trust))).toEqual(["hostile", "wary", "neutral", "warm"]);
  });

  it("counts only others' messages above what was read", () => {
    const channel = channelOf("table", "table", [], [say(north, 1, "a"), say(republic, 2, "b"), say(north, 3, "c")]);
    expect(latestIn(channel)).toBe(3);
    expect(latestIn(undefined)).toBe(0);
    expect(unreadIn(channel, republic, 0)).toBe(2);
    expect(unreadIn(channel, republic, 1)).toBe(1);
    expect(unreadIn(undefined, republic, 0)).toBe(0);
  });

  it("locks a conversation only for a limit refusal there, in this turn", () => {
    const busy: TalkTurned = { channel: "table", code: "channel-busy", kind: "chat", turn: 2 };
    expect(shutFor(busy, "table", 2)).toBe("channel-busy");
    expect(shutFor(busy, "table", 3)).toBeUndefined();
    expect(shutFor(busy, "pair:a:b", 2)).toBeUndefined();
    expect(shutFor({ ...busy, code: "empty-text" }, "table", 2)).toBeUndefined();
    expect(shutFor({ kind: "ended" }, "table", 2)).toBeUndefined();
    expect(shutFor(undefined, "table", 2)).toBeUndefined();
  });
});

describe("Europe", () => {
  it("offers the grouped list for a new group, folds the neutral sides, and stops at the most the scenario allows", async () => {
    const user = userEvent.setup();
    inStore(europeStore(initialGameState(europe)), <LiveEurope />);
    await user.click(screen.getByRole("button", { name: "Groups" }));
    await user.click(await screen.findByRole("button", { name: "New group" }));
    expect(screen.getByText(t("chatScreen.newGroupRange", { max: "5", min: "2" }))).toBeInTheDocument();
    const fold = screen.getByRole("button", { name: /^Neutral factions \(/u });
    expect(fold).toHaveAttribute("aria-expanded", "false");
    await user.click(fold);
    const rows = screen.getAllByRole("button", { pressed: false });
    for (const row of rows.slice(0, 7)) await user.click(row);
    expect(screen.getByText("5 chosen")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: t("chatScreen.startGroup") }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { level: 3 }).textContent).toMatch(/^Group with /u);
    });
    expect(france).toBe("france");
    expect(within(screen.getByRole("log")).queryAllByRole("listitem")).toHaveLength(0);
  });
});
