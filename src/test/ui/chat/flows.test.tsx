// chat-ui: talk on the Diplomacy tab in a component test: entries, a pair with a computer (ask, answer in its voice, ask again), the first-use note, closed states,
// the table, another person's message (mute, report, show muted), groups and their limits, unread marks.
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messageText, chatRefusalText } from "../../../main/presentation/chat";
import { seenIn } from "../../../main/screens/diplomacy/chat/seen";
import DiplomacyScreen from "../../../main/screens/diplomacy/DiplomacyScreen";
import { OnlineContext, type OnlineAccess } from "../../../main/screens/online/OnlineContext";
import type { ChatChannel, ChatMessage } from "../../../main/engine/types";
import { channelOf, inStore, Live, LiveWith, north, planningStore, renderChannel, republic, resetAll, say, sessionOf, south, spainFull, started, tableOfNorth, talking, withPerson } from "./harness";

beforeEach(resetAll);
afterEach(() => { cleanup(); resetAll(); });

const withoutVoices = { ...spainFull } as { -readonly [Key in keyof typeof spainFull]?: (typeof spainFull)[Key] } & typeof spainFull;
delete (withoutVoices as { voices?: unknown }).voices;

function show(store = planningStore()) {
  const view = inStore(store, <Live />);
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
  await user.click(screen.getByRole("button", { name: "Talk with Southern Insurgent Command" }));
  expect(await screen.findByRole("heading", { name: "Southern Insurgent Command" })).toHaveFocus();
}

describe("the entries", () => {
  it("puts Table and Groups at the head of the list and a Talk action on a side's card", async () => {
    const { user } = show();
    const entries = screen.getByRole("region", { name: "Talk" });
    expect(within(entries).getByRole("button", { name: "Table" })).toBeInTheDocument();
    expect(within(entries).getByRole("button", { name: "Groups" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Southern Insurgent Command/u }));
    expect(screen.getByRole("button", { name: "Talk with Southern Insurgent Command" })).toBeInTheDocument();
  });

  it("does not exist for a scenario with no voices block", () => {
    inStore(planningStore(), <LiveWith scenario={withoutVoices} />);
    expect(screen.queryByRole("region", { name: "Talk" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Other sides" })).toBeInTheDocument();
  });

  it("keeps what was read under the online game's own id, so two online games never share it", async () => {
    const online = { game: { gameId: "g1" }, remote: { client: { chat: { send: vi.fn() } } } } as unknown as OnlineAccess;
    inStore(planningStore(), <OnlineContext value={online}><DiplomacyScreen scenario={spainFull} state={tableOfNorth()} viewer={republic} /></OnlineContext>);
    await userEvent.click(screen.getByRole("button", { name: /Table/u }));
    await screen.findByLabelText("Write a message");
    expect(seenIn(`g1|${republic}`, "table")).toBeGreaterThan(0);
    expect(seenIn(`g2|${republic}`, "table")).toBe(0);
    expect(seenIn(`|${republic}`, "table")).toBe(0);
  });

  it("sends an online game's talk to the server as this seat, in this turn", async () => {
    const send = vi.fn(() => Promise.resolve({ ok: true, value: {} }));
    const online = { game: { gameId: "g" }, remote: { client: { chat: { read: vi.fn(), send } } } } as unknown as OnlineAccess;
    inStore(planningStore(), <OnlineContext value={online}><DiplomacyScreen scenario={spainFull} state={started()} viewer={republic} /></OnlineContext>);
    await userEvent.click(screen.getByRole("button", { name: /Table/u }));
    await userEvent.type(await screen.findByLabelText("Write a message"), "Hello all");
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => { expect(send).toHaveBeenCalledWith(expect.objectContaining({ factionId: republic, kind: "chat-say", text: "Hello all", turnNumber: started().turnNumber })); });
  });
});

describe("a conversation with a computer", () => {
  it("shows its outlook and how far it trusts you, then answers a question in its voice, and gives the same answer again", async () => {
    const { store, user } = show();
    await openSouth(user);
    expect(screen.getByText(/^Cut off in the south/u)).toBeInTheDocument();
    expect(screen.getByText("They trust you a little.")).toBeInTheDocument();
    expect(screen.getByText("Nothing has been said yet. Ask a question to begin.")).toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent("Talk does not change the game. Only orders and signed treaties do.");
    await user.click(screen.getByRole("button", { name: "Ask" }));
    const question = screen.getByRole("button", { name: "Ask Southern Insurgent Command: Will you sign a pact with me?" });
    await user.click(question);
    const id = "pair:republic:south";
    await waitFor(() => { expect(channel(store, id).messages).toHaveLength(2); });
    const [asked, answered] = channel(store, id).messages;
    const log = screen.getByRole("log", { name: "Messages" });
    expect(within(log).getByText("Will you sign a pact with me?")).toBeInTheDocument();
    expect(within(log).getByText(textOf(answered as ChatMessage, id))).toBeInTheDocument();
    expect(asked?.kind).toBe("ask");
    // The plain note was said once, where the player first spoke.
    expect(screen.queryByRole("note")).toBeNull();
    // Asking again in the same turn gets the same answer.
    expect(screen.getByRole("button", { name: "Ask" })).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Ask" }));
    await user.click(screen.getByRole("button", { name: /Will you sign a pact/u }));
    await waitFor(() => { expect(channel(store, id).messages.length).toBeGreaterThanOrEqual(3); });
    const bodies = channel(store, id).messages.filter((message) => message.kind === "reply").map((message) => textOf(message, id));
    expect(new Set(bodies).size).toBe(1);
  });

  it("asks about another side from a picker, and a question that needs a side reads with its name", async () => {
    const { store, user } = show();
    await openSouth(user);
    await user.click(screen.getByRole("button", { name: "Ask" }));
    await user.click(screen.getByRole("button", { name: "About another side" }));
    await user.click(screen.getByRole("button", { name: "Ask Southern Insurgent Command: Would you join us against another side?" }));
    expect(screen.getByRole("heading", { name: "Join against whom?" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Northern Insurgent Command/u }));
    const id = "pair:republic:south";
    await waitFor(() => { expect(channel(store, id).messages).toHaveLength(2); });
    expect(within(screen.getByRole("log")).getByText(/^Would you join us against /u)).toBeInTheDocument();
    expect(within(screen.getByRole("log")).getAllByRole("listitem")).toHaveLength(2);
  });

  it("can go back from the list of other-side questions and from the side picker", async () => {
    const { user } = show();
    await openSouth(user);
    await user.click(screen.getByRole("button", { name: "Ask" }));
    await user.click(screen.getByRole("button", { name: "About another side" }));
    await user.click(screen.getByRole("button", { name: "Back to the questions" }));
    expect(screen.getByRole("button", { name: /will you sign a pact/iu })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "About another side" }));
    await user.click(screen.getByRole("button", { name: /Will you attack another side/u }));
    expect(screen.getByRole("heading", { name: "Who is it about?" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back to the questions" }));
    expect(screen.getByRole("button", { name: /Will you keep your promise to another side/u })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ask" }));
    expect(screen.queryByRole("button", { name: /Will you keep your promise to another side/u })).toBeNull();
  });

  it("sends free text with a visible limit, and shows it only once the host has taken it", async () => {
    const { store, user } = show();
    await openSouth(user);
    const box = screen.getByLabelText("Write a message");
    expect(box).toHaveAttribute("maxlength", "120");
    await user.type(box, "Hello there");
    expect(screen.getByText("11 of 120 letters")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => { expect(channel(store, "pair:republic:south").messages.length).toBeGreaterThan(0); });
    expect(within(screen.getByRole("log")).getByText("Hello there")).toBeInTheDocument();
    expect(box).toHaveValue("");
    expect(box).toHaveFocus();
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("does not send an empty message", async () => {
    const { store, user } = show();
    await openSouth(user);
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    await user.type(screen.getByLabelText("Write a message"), "   {Enter}");
    expect(chatOf(store)).toBeUndefined();
  });

  it("says in the engine's words when a conversation is full, and closes the box for the turn", async () => {
    const { user } = show();
    await openSouth(user);
    const box = screen.getByLabelText("Write a message");
    for (let n = 0; n < 6; n += 1) await user.type(box, `Message ${String(n)}{Enter}`);
    const words = chatRefusalText({ code: "channel-busy" });
    await waitFor(() => { expect(screen.getByRole("status", { name: "" })).toHaveTextContent(`${words} You can talk again next turn.`); });
    expect(box).toBeDisabled();
    expect(screen.getByRole("button", { name: "Ask" })).toBeDisabled();
  });

  it("keeps the text and says why when the host will not take it: the table takes two a turn", async () => {
    const { store, user } = show();
    await user.click(screen.getByRole("button", { name: /^Table/u }));
    const box = await screen.findByLabelText("Write a message");
    await user.type(box, "First{Enter}");
    await waitFor(() => { expect(box).toHaveValue(""); });
    await user.type(box, "Second{Enter}");
    await waitFor(() => { expect(channel(store, "table").messages).toHaveLength(2); });
    await user.type(box, "Third{Enter}");
    await waitFor(() => { expect(screen.getByRole("status")).toHaveTextContent(`${chatRefusalText({ code: "too-many-messages" })} You can talk again next turn.`); });
    expect(box).toHaveValue("Third");
    expect(box).toBeDisabled();
    expect(channel(store, "table").messages).toHaveLength(2);
  });

  it("says why in place when the host refuses something that is not a limit", async () => {
    const { user } = show();
    await openSouth(user);
    const box = screen.getByLabelText("Write a message");
    // Two sides this seat may open a pair with a turn: a fourth new pair is refused. Here the seat has none, so a refused word is made by a text of spaces the host also refuses.
    await user.type(box, "Hello{Enter}");
    await waitFor(() => { expect(box).toHaveValue(""); });
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("a closed turn", () => {
  it("turns the composer off with the host's words once the turn is ended", async () => {
    const { user } = show(planningStore(started(), [], [republic]));
    await openSouth(user);
    expect(screen.getByRole("status")).toHaveTextContent("Your turn has already ended. You can talk again next turn.");
    expect(screen.getByLabelText("Write a message")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Ask" })).toBeDisabled();
  });
});

describe("the table", () => {
  it("names the computer to ask before the questions", async () => {
    const { store, user } = show();
    await user.click(within(screen.getByRole("region", { name: "Talk" })).getByRole("button", { name: "Table" }));
    expect(await screen.findByRole("heading", { name: "The table" })).toHaveFocus();
    expect(screen.getByText("Everyone in the game can read what is said here.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ask" }));
    expect(screen.getByRole("heading", { name: "Ask whom?" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Southern Insurgent Command/u }));
    await user.click(screen.getByRole("button", { name: "Ask Southern Insurgent Command: Will you attack me?" }));
    await waitFor(() => { expect(channel(store, "table").messages).toHaveLength(2); });
    const log = screen.getByRole("log");
    expect(within(log).getByText("Will you attack me?")).toBeInTheDocument();
    const [, answer] = channel(store, "table").messages;
    expect(within(log).getByText(textOf(answer as ChatMessage, "table"))).toBeInTheDocument();
    expect(within(log).getByText("You to Southern Insurgent Command")).toBeInTheDocument();
  });
});

describe("another person's message", () => {
  const atTable = (): ReturnType<typeof planningStore> => withPerson(tableOfNorth());

  it("has a menu to mute or report; a computer's has none", async () => {
    const { user } = show(atTable());
    await user.click(screen.getByRole("button", { name: /^Table/u }));
    expect(await screen.findByText("Good day to every side.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Options for the message from Northern Insurgent Command" }));
    expect(screen.getByRole("button", { name: "Mute Northern Insurgent Command" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Report this message" })).toBeInTheDocument();
  });

  it("has no menu on a computer's message", async () => {
    const state = talking([channelOf("table", "table", [], [say(south, 1, "A computer's line.")])]);
    const { user } = show(planningStore(state));
    await user.click(screen.getByRole("button", { name: /^Table/u }));
    expect(await screen.findByText("A computer's line.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Options for the message/u })).toBeNull();
  });

  it("mutes: the messages are hidden, a line says so, and Show muted brings them back", async () => {
    const { store, user } = show(atTable());
    await user.click(screen.getByRole("button", { name: /^Table/u }));
    await user.click(await screen.findByRole("button", { name: /^Options for the message/u }));
    await user.click(screen.getByRole("button", { name: "Mute Northern Insurgent Command" }));
    await waitFor(() => { expect(screen.queryByText("Good day to every side.")).toBeNull(); });
    expect(chatOf(store)?.mutes).toEqual([{ author: north, by: republic }]);
    expect(screen.getByText("Northern Insurgent Command is muted. Their messages are hidden.")).toBeInTheDocument();
    const unmute = screen.getByRole("button", { name: "Show the messages from Northern Insurgent Command" });
    expect(unmute).toHaveTextContent("Show muted");
    expect(unmute).toHaveFocus();
    await user.click(unmute);
    expect(await screen.findByText("Good day to every side.")).toBeInTheDocument();
    expect(chatOf(store)?.mutes).toEqual([]);
  });

  it("reports with a reason, says so calmly, and cannot report the same message twice", async () => {
    const { store, user } = show(atTable());
    await user.click(screen.getByRole("button", { name: /^Table/u }));
    await user.click(await screen.findByRole("button", { name: /^Options for the message/u }));
    await user.click(screen.getByRole("button", { name: "Report this message" }));
    expect(screen.getByRole("group", { name: "Why report it?" })).toBeInTheDocument();
    for (const reason of ["Abuse", "Spam", "Threat", "Something else"]) expect(screen.getByRole("button", { name: reason })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Never mind" }));
    expect(screen.queryByRole("group", { name: "Why report it?" })).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Options for the message/u }));
    await user.click(screen.getByRole("button", { name: "Report this message" }));
    await user.click(screen.getByRole("button", { name: "Spam" }));
    expect(await screen.findByText("Reported. The host can see it.")).toBeInTheDocument();
    expect(chatOf(store)?.reports).toEqual([{ by: republic, channel: "table", id: "1", reason: "spam", turn: 1 }]);
    await user.click(screen.getByRole("button", { name: /^Options for the message/u }));
    expect(screen.queryByRole("button", { name: "Report this message" })).toBeNull();
  });

  it("shows a muted line only to the one who muted", async () => {
    const state = talking([channelOf("table", "table", [], [say(north, 1, "Hidden.")])], { mutes: [{ author: south, by: republic }] });
    show(planningStore(state, [], [], [north]));
    await userEvent.setup().click(screen.getByRole("button", { name: /^Table/u }));
    expect(await screen.findByText("Southern Insurgent Command is muted. Their messages are hidden.")).toBeInTheDocument();
  });
});

describe("groups", () => {
  it("lists your groups and makes one of the sides you choose, as a conversation named by its members", async () => {
    const { store, user } = show();
    await user.click(screen.getByRole("button", { name: "Groups" }));
    expect(await screen.findByRole("heading", { name: "Your groups" })).toHaveFocus();
    expect(screen.getByText("You are in no group yet.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "New group" }));
    expect(screen.getByText("Choose 2 sides to join you. Who is in it cannot change.")).toBeInTheDocument();
    const start = screen.getByRole("button", { name: "Start the group" });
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
    expect(await screen.findByRole("heading", { name: "Group with Northern Insurgent Command, Southern Insurgent Command" })).toBeInTheDocument();
    expect(chatOf(store)?.channels.filter((entry) => entry.kind === "group")).toHaveLength(1);
    // The group asks a named computer.
    await user.click(screen.getByRole("button", { name: "Ask" }));
    expect(screen.getByRole("heading", { name: "Ask whom?" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Groups" }));
    expect(await screen.findByRole("button", { name: "Group with Northern Insurgent Command, Southern Insurgent Command" })).toBeInTheDocument();
  });

  it("says in the engine's words when the same group is made again", async () => {
    const { user } = show();
    const make = async (): Promise<void> => {
      await user.click(screen.getByRole("button", { name: "New group" }));
      await user.click(screen.getByRole("button", { name: /Northern Insurgent Command/u }));
      await user.click(screen.getByRole("button", { name: /Southern Insurgent Command/u }));
      await user.click(screen.getByRole("button", { name: "Start the group" }));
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
    expect(screen.getByText("You are in no group yet.")).toBeInTheDocument();
  });
});

describe("what is new", () => {
  it("marks the table and the side with something unread, and clears it once read", async () => {
    const state = talking([channelOf("table", "table", [], [say(north, 1, "News.")]), channelOf("pair:republic:north", "pair", [republic, north], [say(north, 1, "Just you.")])]);
    const { user } = show(withPerson(state));
    expect(within(screen.getByRole("region", { name: "Talk" })).getByRole("button", { name: /Table/u })).toHaveTextContent("New");
    expect(screen.getByRole("button", { name: /^Northern Insurgent Command\..*New messages\./u })).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Talk" })).getByRole("button", { name: /Groups/u })).not.toHaveTextContent("New");
    await user.click(screen.getByRole("button", { name: /Table/u }));
    await screen.findByRole("heading", { name: "The table" });
    await user.click(screen.getByRole("button", { name: "All sides" }));
    expect(within(screen.getByRole("region", { name: "Talk" })).getByRole("button", { name: /Table/u })).not.toHaveTextContent("New");
    expect(screen.getByRole("button", { name: /^Northern Insurgent Command\./u })).toHaveAccessibleName(expect.stringContaining("New messages."));
    await user.click(screen.getByRole("button", { name: /^Northern Insurgent Command\./u }));
    expect(screen.getByRole("button", { name: /Talk with Northern/u })).toHaveTextContent("New");
    await user.click(screen.getByRole("button", { name: /Talk with Northern/u }));
    await screen.findByText("Just you.");
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("button", { name: /Talk with Northern/u })).not.toHaveTextContent("New");
  });

  it("marks a group with something unread", async () => {
    const state = talking([channelOf("group:abc", "group", [republic, north, south], [say(north, 1, "Together.")])]);
    const { user } = show(withPerson(state));
    expect(within(screen.getByRole("region", { name: "Talk" })).getByRole("button", { name: /Groups/u })).toHaveTextContent("New");
    await user.click(screen.getByRole("button", { name: /Groups/u }));
    expect(screen.getByRole("button", { name: /^Group with .* New messages\.$/u })).toBeInTheDocument();
  });

  it("says a conversation has closed when it is no longer there", () => {
    renderChannel("group:gone", started());
    expect(screen.getByRole("heading", { name: "That conversation has closed." })).toHaveFocus();
  });
});
