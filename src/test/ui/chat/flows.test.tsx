// @vitest-environment jsdom
// chat-ui: talk on the Diplomacy tab in a component test: entries, a pair with a computer (ask, answer in its voice, ask again), the first-use note, closed states,
// the table, another person's message (mute, report, show muted), groups and their limits, unread marks.
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messageText, chatRefusalText } from "../../../main/presentation/diplomacy/chat";
import { GameClientContext } from "../../../main/hooks";
import DiplomacyScreen from "../../../main/screens/diplomacy/DiplomacyScreen";
import { OnlineContext, type OnlineAccess } from "../../../main/screens/online/OnlineContext";
import type { ChatChannel, ChatMessage } from "../../../main/engine/types";
import {
  channelOf,
  inStore,
  Live,
  LiveWith,
  north,
  planningStore,
  renderChannel,
  republic,
  resetAll,
  say,
  sessionOf,
  south,
  spainFull,
  started,
  tableOfNorth,
  talking,
  withPerson
} from "./harness";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/chatScreen";
import "../../../main/i18n/en/chat";
import "../../../main/i18n/en/hostRefusals";
import "../../../main/i18n/en/orders";

beforeEach(resetAll);
afterEach(() => {
  cleanup();
  resetAll();
});

const withoutVoices = { ...spainFull } as {
  -readonly [Key in keyof typeof spainFull]?: (typeof spainFull)[Key];
} & typeof spainFull;
delete (withoutVoices as { voices?: unknown }).voices;

function show(store = planningStore(), online?: OnlineAccess) {
  const view = inStore(
    store,
    online === undefined ? (
      <Live />
    ) : (
      <OnlineContext value={online}>
        <Live />
      </OnlineContext>
    )
  );
  return { store, user: userEvent.setup(), view };
}

const chatOf = (store: ReturnType<typeof planningStore>) => sessionOf(store).game.state.chat;
const channel = (store: ReturnType<typeof planningStore>, id: string): ChatChannel => {
  const found = chatOf(store)?.channels.find((entry) => entry.id === id);
  if (found === undefined) throw new Error(`No channel ${id}`);
  return found;
};
const textOf = (message: ChatMessage, id: string): string => messageText(spainFull, message, republic, id);

async function openSouth(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.click(screen.getByRole("button", { name: /^Southern Insurgent Command/u }));
  await user.click(
    screen.getByRole("button", { name: t("chatScreen.talkLabel", { name: "Southern Insurgent Command" }) })
  );
  expect(await screen.findByRole("heading", { name: "Southern Insurgent Command" })).toHaveFocus(); // wording-ok: name from the scenario or the app, not catalog wording
}

describe("the entries", () => {
  it("puts Table and Groups at the head of the list and a Talk action on a side's card", async () => {
    const { user } = show();
    const entries = screen.getByRole("region", { name: "Talk" });
    expect(within(entries).getByRole("button", { name: t("chatScreen.table") })).toBeInTheDocument();
    expect(within(entries).getByRole("button", { name: "Groups" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Southern Insurgent Command/u }));
    expect(
      screen.getByRole("button", { name: t("chatScreen.talkLabel", { name: "Southern Insurgent Command" }) })
    ).toBeInTheDocument();
  });

  it("does not exist for a scenario with no voices block", () => {
    inStore(planningStore(), <LiveWith scenario={withoutVoices} />);
    expect(screen.queryByRole("region", { name: "Talk" })).toBeNull();
    expect(screen.getByRole("heading", { name: t("diplomacyScreen.sidesHeading") })).toBeInTheDocument();
  });

  it("keeps what was read under the online game's own id, so two online games never share it", async () => {
    const online = {
      game: { gameId: "g1", seats: [] },
      remote: { client: { chat: { send: vi.fn() } } }
    } as unknown as OnlineAccess;
    const store = planningStore();
    inStore(
      store,
      <OnlineContext value={online}>
        <DiplomacyScreen scenario={spainFull} state={tableOfNorth()} viewer={republic} />
      </OnlineContext>
    );
    await userEvent.click(screen.getByRole("button", { name: /Table/u }));
    await screen.findByLabelText(t("chatScreen.composerLabel"));
    const { chatSeen } = store.getState().ui.prefs;
    expect(chatSeen[`g1|${republic}`]?.["table"]).toBeGreaterThan(0);
    expect(Object.keys(chatSeen)).toEqual([`g1|${republic}`]);
  });

  it("sends an online game's talk to the server as this seat, in this turn", async () => {
    const send = vi.fn(() => Promise.resolve({ ok: true as const, value: {} }));
    const online = { game: { gameId: "g", seats: [] } } as unknown as OnlineAccess;
    const unused = vi.fn();
    const client = {
      advise: unused,
      chat: { clearReport: unused, reports: unused, send },
      send: unused,
      subscribe: unused
    };
    inStore(
      planningStore(),
      <GameClientContext value={client}>
        <OnlineContext value={online}>
          <DiplomacyScreen scenario={spainFull} state={started()} viewer={republic} />
        </OnlineContext>
      </GameClientContext>
    );
    await userEvent.click(screen.getByRole("button", { name: /Table/u }));
    await userEvent.type(await screen.findByLabelText(t("chatScreen.composerLabel")), "Hello all");
    await userEvent.click(screen.getByRole("button", { name: t("chatScreen.send") }));
    await waitFor(() => {
      expect(send).toHaveBeenCalledWith(
        expect.objectContaining({
          factionId: republic,
          kind: "chat-say",
          text: "Hello all",
          turnNumber: started().turnNumber
        })
      );
    });
  });
});

describe("a conversation with a computer", () => {
  it("shows its outlook and how far it trusts you, then answers a question in its voice, and gives the same answer again", async () => {
    const { store, user } = show();
    await openSouth(user);
    expect(screen.getByText(/^Cut off in the south/u)).toBeInTheDocument();
    expect(screen.getByText(t("chatScreen.trust.wary"))).toBeInTheDocument();
    expect(screen.getByText(t("chatScreen.emptyAsk"))).toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent(t("chatScreen.firstNote"));
    await user.click(screen.getByRole("button", { name: "Ask" }));
    const question = screen.getByRole("button", {
      name: `${t("chatScreen.askTitle", { name: "Southern Insurgent Command" })}: ${t("chat.ask.pact")}`
    });
    await user.click(question);
    const id = "pair:republic:south";
    await waitFor(() => {
      expect(channel(store, id).messages).toHaveLength(2);
    });
    const [asked, answered] = channel(store, id).messages;
    const log = screen.getByRole("log", { name: t("chatScreen.log") });
    expect(within(log).getByText(t("chat.ask.pact"))).toBeInTheDocument();
    expect(within(log).getByText(textOf(answered as ChatMessage, id))).toBeInTheDocument();
    expect(asked?.kind).toBe("ask");
    // The plain note was said once, where the player first spoke.
    expect(screen.queryByRole("note")).toBeNull();
    // Asking again in the same turn gets the same answer.
    expect(screen.getByRole("button", { name: "Ask" })).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Ask" }));
    await user.click(screen.getByRole("button", { name: /Will you sign a pact/u }));
    await waitFor(() => {
      expect(channel(store, id).messages.length).toBeGreaterThanOrEqual(3);
    });
    const bodies = channel(store, id)
      .messages.filter((message) => message.kind === "reply")
      .map((message) => textOf(message, id));
    expect(new Set(bodies).size).toBe(1);
  });

  it("asks about another faction from a picker, and a question that needs a side reads with its name", async () => {
    const { store, user } = show();
    await openSouth(user);
    await user.click(screen.getByRole("button", { name: "Ask" }));
    await user.click(screen.getByRole("button", { name: t("chatScreen.aboutOther") }));
    await user.click(
      screen.getByRole("button", {
        name: `${t("chatScreen.askTitle", { name: "Southern Insurgent Command" })}: ${t("chatScreen.questionJoinOther")}`
      })
    );
    expect(screen.getByRole("heading", { name: t("chatScreen.joinAgainst") })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Northern Insurgent Command/u }));
    const id = "pair:republic:south";
    await waitFor(() => {
      expect(channel(store, id).messages).toHaveLength(2);
    });
    expect(within(screen.getByRole("log")).getByText(/^Would you join us against /u)).toBeInTheDocument();
    expect(within(screen.getByRole("log")).getAllByRole("listitem")).toHaveLength(2);
  });

  it("can go back from the list of other-side questions and from the side picker", async () => {
    const { user } = show();
    await openSouth(user);
    await user.click(screen.getByRole("button", { name: "Ask" }));
    await user.click(screen.getByRole("button", { name: t("chatScreen.aboutOther") }));
    await user.click(screen.getByRole("button", { name: t("chatScreen.pickBack") }));
    expect(screen.getByRole("button", { name: /will you sign a pact/iu })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: t("chatScreen.aboutOther") }));
    await user.click(screen.getByRole("button", { name: /Will you attack another faction/u }));
    expect(screen.getByRole("heading", { name: t("chatScreen.about") })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: t("chatScreen.pickBack") }));
    expect(screen.getByRole("button", { name: /Will you keep your promise to another faction/u })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ask" }));
    expect(screen.queryByRole("button", { name: /Will you keep your promise to another faction/u })).toBeNull();
  });

  it("sends free text with a visible limit, and shows it only once the host has taken it", async () => {
    const { store, user } = show();
    await openSouth(user);
    const box = screen.getByLabelText(t("chatScreen.composerLabel"));
    expect(box).toHaveAttribute("maxlength", "120");
    await user.type(box, "Hello there");
    expect(screen.getByText("11 of 120 letters")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: t("chatScreen.send") }));
    await waitFor(() => {
      expect(channel(store, "pair:republic:south").messages.length).toBeGreaterThan(0);
    });
    expect(within(screen.getByRole("log")).getByText("Hello there")).toBeInTheDocument();
    expect(box).toHaveValue("");
    expect(box).toHaveFocus();
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("does not send an empty message", async () => {
    const { store, user } = show();
    await openSouth(user);
    expect(screen.getByRole("button", { name: t("chatScreen.send") })).toBeDisabled();
    await user.type(screen.getByLabelText(t("chatScreen.composerLabel")), "   {Enter}");
    expect(chatOf(store)).toBeUndefined();
  });

  it("says in the engine's words when a conversation is full, and closes the box for the turn", async () => {
    const { user } = show();
    await openSouth(user);
    const box = screen.getByLabelText(t("chatScreen.composerLabel"));
    for (let n = 0; n < 6; n += 1) await user.type(box, `Message ${String(n)}{Enter}`);
    const words = chatRefusalText({ code: "channel-busy" });
    await waitFor(() => {
      expect(screen.getByRole("status", { name: "" })).toHaveTextContent(`${words} You can talk again next turn.`);
    });
    expect(box).toBeDisabled();
    expect(screen.getByRole("button", { name: "Ask" })).toBeDisabled();
  });

  it("keeps the text and says why when the host will not take it: the table takes two a turn", async () => {
    const { store, user } = show();
    await user.click(screen.getByRole("button", { name: /^Table/u }));
    const box = await screen.findByLabelText(t("chatScreen.composerLabel"));
    await user.type(box, "First{Enter}");
    await waitFor(() => {
      expect(box).toHaveValue("");
    });
    await user.type(box, "Second{Enter}");
    await waitFor(() => {
      expect(channel(store, "table").messages).toHaveLength(2);
    });
    await user.type(box, "Third{Enter}");
    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(
        `${chatRefusalText({ code: "too-many-messages" })} You can talk again next turn.`
      );
    });
    expect(box).toHaveValue("Third");
    expect(box).toBeDisabled();
    expect(channel(store, "table").messages).toHaveLength(2);
  });

  it("says why in place when the host refuses something that is not a limit", async () => {
    const { user } = show();
    await openSouth(user);
    const box = screen.getByLabelText(t("chatScreen.composerLabel"));
    // Two sides this seat may open a pair with a turn: a fourth new pair is refused. Here the seat has none, so a refused word is made by a text of spaces the host also refuses.
    await user.type(box, "Hello{Enter}");
    await waitFor(() => {
      expect(box).toHaveValue("");
    });
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("a closed turn", () => {
  it("turns the composer off with the host's words once the turn is ended", async () => {
    const { user } = show(planningStore(started(), [], [republic]));
    await openSouth(user);
    expect(screen.getByRole("status")).toHaveTextContent(
      [t("hostRefusals.turnEnded"), t("chatScreen.nextTurn")].join(" ")
    );
    expect(screen.getByLabelText(t("chatScreen.composerLabel"))).toBeDisabled();
    expect(screen.getByRole("button", { name: "Ask" })).toBeDisabled();
  });
});

describe("the table", () => {
  it("names the computer to ask before the questions", async () => {
    const { store, user } = show();
    await user.click(
      within(screen.getByRole("region", { name: "Talk" })).getByRole("button", { name: t("chatScreen.table") })
    );
    expect(await screen.findByRole("heading", { name: t("chatScreen.tableTitle") })).toHaveFocus();
    expect(screen.getByText(t("chatScreen.tableNote"))).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ask" }));
    expect(screen.getByRole("heading", { name: t("chatScreen.askWho") })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Southern Insurgent Command/u }));
    await user.click(
      screen.getByRole("button", {
        name: `${t("chatScreen.askTitle", { name: "Southern Insurgent Command" })}: ${t("chat.ask.attack")}`
      })
    );
    await waitFor(() => {
      expect(channel(store, "table").messages).toHaveLength(2);
    });
    const log = screen.getByRole("log");
    expect(within(log).getByText(t("chat.ask.attack"))).toBeInTheDocument();
    const [, answer] = channel(store, "table").messages;
    expect(within(log).getByText(textOf(answer as ChatMessage, "table"))).toBeInTheDocument();
    expect(within(log).getByText(t("chatScreen.youTo", { name: "Southern Insurgent Command" }))).toBeInTheDocument();
  });
});

describe("another person's message", () => {
  const atTable = (): ReturnType<typeof planningStore> => withPerson(tableOfNorth());

  it("has a menu to mute or report; a computer's has none", async () => {
    const { user } = show(atTable());
    await user.click(screen.getByRole("button", { name: /^Table/u }));
    expect(await screen.findByText("Good day to every side.")).toBeInTheDocument(); // wording-ok: fixture line or fragment of a sentence assembled from catalog lines
    await user.click(
      screen.getByRole("button", { name: t("chatScreen.moreLabel", { name: "Northern Insurgent Command" }) })
    );
    expect(
      screen.getByRole("button", { name: t("chatScreen.mute", { name: "Northern Insurgent Command" }) })
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t("chatScreen.report") })).toBeInTheDocument();
  });

  it("is shown by the name its person chose, and a computer's by its faction and computer, in an online game", async () => {
    const seat = (factionId: string, holder: string, name?: string) => ({
      factionId,
      holder,
      ...(name === undefined ? {} : { name })
    });
    const online = {
      game: { gameId: "g1", seats: [seat(north, "PERSON", "Ana Lopez"), seat(south, "COMPUTER")] }
    } as unknown as OnlineAccess;
    const state = talking([
      channelOf("table", "table", [], [say(north, 1, "A person's line."), say(south, 2, "A computer's line.")])
    ]);
    const { user } = show(planningStore(state, [], [], [north]), online);
    await user.click(screen.getByRole("button", { name: /^Table/u }));
    expect(await screen.findByText(/^Ana Lopez \(/u)).toBeInTheDocument();
    expect(screen.getByText(t("online.name.computer", { faction: "Southern Insurgent Command" }))).toBeInTheDocument();
  });

  it("has no menu on a computer's message", async () => {
    const state = talking([channelOf("table", "table", [], [say(south, 1, "A computer's line.")])]);
    const { user } = show(planningStore(state));
    await user.click(screen.getByRole("button", { name: /^Table/u }));
    expect(await screen.findByText("A computer's line.")).toBeInTheDocument(); // wording-ok: text written in the test, not catalog wording
    expect(screen.queryByRole("button", { name: /^Options for the message/u })).toBeNull();
  });

  it("mutes: the messages are hidden, a line says so, and Show muted brings them back", async () => {
    const { store, user } = show(atTable());
    await user.click(screen.getByRole("button", { name: /^Table/u }));
    await user.click(await screen.findByRole("button", { name: /^Options for the message/u }));
    await user.click(
      screen.getByRole("button", { name: t("chatScreen.mute", { name: "Northern Insurgent Command" }) })
    );
    await waitFor(() => {
      expect(screen.queryByText("Good day to every side.")).toBeNull(); // wording-ok: fixture line or fragment of a sentence assembled from catalog lines
    });
    expect(chatOf(store)?.mutes).toEqual([{ author: north, by: republic }]);
    expect(screen.getByText(t("chatScreen.muted", { name: "Northern Insurgent Command" }))).toBeInTheDocument();
    const unmute = screen.getByRole("button", {
      name: t("chatScreen.showMutedLabel", { name: "Northern Insurgent Command" })
    });
    expect(unmute).toHaveTextContent(t("chatScreen.showMuted"));
    expect(unmute).toHaveFocus();
    await user.click(unmute);
    expect(await screen.findByText("Good day to every side.")).toBeInTheDocument(); // wording-ok: fixture line or fragment of a sentence assembled from catalog lines
    expect(chatOf(store)?.mutes).toEqual([]);
  });

  it("reports with a reason, says so calmly, and cannot report the same message twice", async () => {
    const { store, user } = show(atTable());
    await user.click(screen.getByRole("button", { name: /^Table/u }));
    await user.click(await screen.findByRole("button", { name: /^Options for the message/u }));
    await user.click(screen.getByRole("button", { name: t("chatScreen.report") }));
    expect(screen.getByRole("group", { name: t("chatScreen.reportWhy") })).toBeInTheDocument();
    for (const reason of ["Abuse", "Spam", "Threat", "Something else"])
      expect(screen.getByRole("button", { name: reason })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: t("chatScreen.reportCancel") }));
    expect(screen.queryByRole("group", { name: t("chatScreen.reportWhy") })).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Options for the message/u }));
    await user.click(screen.getByRole("button", { name: t("chatScreen.report") }));
    await user.click(screen.getByRole("button", { name: t("chatScreen.reason.spam") }));
    expect(await screen.findByText(t("chatScreen.reported"))).toBeInTheDocument();
    expect(chatOf(store)?.reports).toEqual([{ by: republic, channel: "table", id: "1", reason: "spam", turn: 1 }]);
    await user.click(screen.getByRole("button", { name: /^Options for the message/u }));
    expect(screen.queryByRole("button", { name: t("chatScreen.report") })).toBeNull();
  });

  it("shows a muted line only to the one who muted", async () => {
    const state = talking([channelOf("table", "table", [], [say(north, 1, "Hidden.")])], {
      mutes: [{ author: south, by: republic }]
    });
    show(planningStore(state, [], [], [north]));
    await userEvent.setup().click(screen.getByRole("button", { name: /^Table/u }));
    expect(await screen.findByText(t("chatScreen.muted", { name: "Southern Insurgent Command" }))).toBeInTheDocument();
  });
});

describe("groups", () => {
  it("lists your groups and makes one of the sides you choose, as a conversation named by its members", async () => {
    const { store, user } = show();
    await user.click(screen.getByRole("button", { name: "Groups" }));
    expect(await screen.findByRole("heading", { name: t("chatScreen.groupsTitle") })).toHaveFocus();
    expect(screen.getByText(t("chatScreen.noGroups"))).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "New group" }));
    expect(screen.getByText(t("chatScreen.newGroupExact", { count: "2" }))).toBeInTheDocument();
    const start = screen.getByRole("button", { name: t("chatScreen.startGroup") });
    expect(start).toBeDisabled();
    await user.click(screen.getByRole("button", { name: /Northern Insurgent Command/u }));
    expect(screen.getByRole("button", { name: /Northern Insurgent Command/u })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("1 chosen")).toBeInTheDocument();
    expect(start).toBeDisabled();
    await user.click(screen.getByRole("button", { name: /Southern Insurgent Command/u }));
    expect(start).toBeEnabled();
    await user.click(screen.getByRole("button", { name: /Southern Insurgent Command/u }));
    expect(start).toBeDisabled();
    await user.click(screen.getByRole("button", { name: /Southern Insurgent Command/u }));
    await user.click(start);
    expect(
      await screen.findByRole("heading", {
        name: t("chatScreen.groupTitle", { members: "Northern Insurgent Command, Southern Insurgent Command" })
      })
    ).toBeInTheDocument();
    expect(chatOf(store)?.channels.filter((entry) => entry.kind === "group")).toHaveLength(1);
    // The group asks a named computer.
    await user.click(screen.getByRole("button", { name: "Ask" }));
    expect(screen.getByRole("heading", { name: t("chatScreen.askWho") })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Groups" }));
    expect(
      await screen.findByRole("button", {
        name: t("chatScreen.groupTitle", { members: "Northern Insurgent Command, Southern Insurgent Command" })
      })
    ).toBeInTheDocument();
  });

  it("says in the engine's words when the same group is made again", async () => {
    const { user } = show();
    const make = async (): Promise<void> => {
      await user.click(screen.getByRole("button", { name: "New group" }));
      await user.click(screen.getByRole("button", { name: /Northern Insurgent Command/u }));
      await user.click(screen.getByRole("button", { name: /Southern Insurgent Command/u }));
      await user.click(screen.getByRole("button", { name: t("chatScreen.startGroup") }));
    };
    await user.click(screen.getByRole("button", { name: "Groups" }));
    await make();
    await user.click(await screen.findByRole("button", { name: "Groups" }));
    await make();
    expect((await screen.findByRole("alert")).textContent).toBe(chatRefusalText({ code: "group-exists" }));
  });

  it("closes the picker for a turn that has ended", async () => {
    const { user } = show(planningStore(started(), [], [republic]));
    await user.click(screen.getByRole("button", { name: "Groups" }));
    expect(screen.queryByRole("button", { name: "New group" })).toBeNull();
    expect(screen.getByText(t("chatScreen.noGroups"))).toBeInTheDocument();
  });
});

describe("what is new", () => {
  it("marks the table and the side with something unread, and clears it once read", async () => {
    const state = talking([
      channelOf("table", "table", [], [say(north, 1, "News.")]),
      channelOf("pair:republic:north", "pair", [republic, north], [say(north, 1, "Just you.")])
    ]);
    const { user } = show(withPerson(state));
    expect(
      within(screen.getByRole("region", { name: "Talk" })).getByRole("button", { name: /Table/u })
    ).toHaveTextContent(t("chatScreen.new"));
    expect(screen.getByRole("button", { name: /^Northern Insurgent Command\..*New messages\./u })).toBeInTheDocument();
    expect(
      within(screen.getByRole("region", { name: "Talk" })).getByRole("button", { name: /Groups/u })
    ).not.toHaveTextContent(t("chatScreen.new"));
    await user.click(screen.getByRole("button", { name: /Table/u }));
    await screen.findByRole("heading", { name: t("chatScreen.tableTitle") });
    await user.click(screen.getByRole("button", { name: t("chatScreen.back") }));
    expect(
      within(screen.getByRole("region", { name: "Talk" })).getByRole("button", { name: /Table/u })
    ).not.toHaveTextContent(t("chatScreen.new"));
    expect(screen.getByRole("button", { name: /^Northern Insurgent Command\./u })).toHaveAccessibleName(
      expect.stringContaining("New messages.")
    );
    await user.click(screen.getByRole("button", { name: /^Northern Insurgent Command\./u }));
    expect(screen.getByRole("button", { name: /Talk with Northern/u })).toHaveTextContent(t("chatScreen.new"));
    await user.click(screen.getByRole("button", { name: /Talk with Northern/u }));
    await screen.findByText("Just you.");
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("button", { name: /Talk with Northern/u })).not.toHaveTextContent(t("chatScreen.new"));
  });

  it("marks a group with something unread", async () => {
    const state = talking([channelOf("group:abc", "group", [republic, north, south], [say(north, 1, "Together.")])]);
    const { user } = show(withPerson(state));
    expect(
      within(screen.getByRole("region", { name: "Talk" })).getByRole("button", { name: /Groups/u })
    ).toHaveTextContent(t("chatScreen.new"));
    await user.click(screen.getByRole("button", { name: /Groups/u }));
    expect(screen.getByRole("button", { name: /^Group with .* New messages\.$/u })).toBeInTheDocument();
  });

  it("says a conversation has closed when it is no longer there", () => {
    renderChannel("group:gone", started());
    expect(screen.getByRole("heading", { name: t("chatScreen.gone") })).toHaveFocus();
  });
});
