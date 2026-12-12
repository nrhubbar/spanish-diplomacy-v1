import type { VoicesRules } from "../../../main/engine/types";
import { describe, expect, it } from "vitest";
import { viewFor } from "../../../main/engine/visibility";
import { playerView } from "../../../main/game/projection";
import type { ChatState, ReplyBody } from "../../../main/engine/types";
import {
  ana,
  attackOn,
  ben,
  chatOf,
  cy,
  europeScenario,
  f,
  newGame,
  send,
  spainScenario,
  viewOf,
  withLiesOn,
  withOrders
} from "./support";

const spain = spainScenario();
const liar = { ...spain, voices: withLiesOn(spain.voices as VoicesRules) };
const [republic, north, south] = [f("republic"), f("north"), f("south")];
const channelIds = (chat: ChatState | undefined): string[] => chat?.channels.map((channel) => channel.id).sort() ?? [];
const tableOf = (chat: ChatState | undefined) => chat?.channels.find((channel) => channel.id === "table")?.messages;

/** Three people, one at each seat, and two of them talk in private. */
function threeSeats() {
  let record = newGame(spain, ["republic", "north", "south"]);
  record = send(spain, record, ana, {
    channel: "pair:republic:north",
    factionId: republic,
    kind: "chat-say",
    text: "SECRETPLAN between us two"
  });
  record = send(spain, record, ben, {
    channel: "pair:republic:north",
    factionId: north,
    kind: "chat-say",
    text: "SECRETREPLY agreed"
  });
  record = send(spain, record, ana, {
    channel: "table",
    factionId: republic,
    kind: "chat-say",
    text: "TABLETALK for all"
  });
  return record;
}

describe("visibility: private by default", () => {
  it("a third seat gets no trace of two others' private channel: no text, no id, no count", () => {
    const record = threeSeats();
    const third = JSON.stringify(viewOf(spain, record, cy));
    for (const trace of ["SECRETPLAN", "SECRETREPLY", "pair:republic:north"]) expect(third, trace).not.toContain(trace);
    expect(channelIds(viewOf(spain, record, cy).state.chat)).toEqual(["table"]);
    expect(channelIds(viewOf(spain, record, ana).state.chat)).toEqual(["pair:republic:north", "table"]);
    expect(channelIds(viewOf(spain, record, ben).state.chat)).toEqual(["pair:republic:north", "table"]);
    // The table is everyone's; a shared screen with no viewer reads only that.
    expect(tableOf(viewOf(spain, record, cy).state.chat)?.map((message) => message.body)).toEqual([
      "TABLETALK for all" // wording-ok: author or tool message, fixture or id, not player wording
    ]);
    expect(channelIds(viewFor(spain, record.state, undefined).chat)).toEqual(["table"]);
  });

  it("ids and counters leak nothing: more private talk leaves a third seat's whole view as it was", () => {
    const record = threeSeats();
    const before = JSON.stringify(viewOf(spain, record, cy).state);
    let busier = record;
    for (let i = 0; i < 4; i += 1)
      busier = send(spain, busier, ana, {
        channel: "pair:republic:north",
        factionId: republic,
        kind: "chat-say",
        text: "more private words"
      });
    expect(JSON.stringify(viewOf(spain, busier, cy).state)).toBe(before);
    // Its own view is the only place its own channel's ids rise, one at a time from 1.
    expect(chatOf(busier).channels.find((channel) => channel.id === "pair:republic:north")?.next).toBe(7);
    expect(
      viewOf(spain, busier, ana)
        .state.chat?.channels.find((channel) => channel.id === "pair:republic:north")
        ?.messages.map((message) => message.id)
    ).toEqual(["2", "5", "6"]);
  });

  it("a group is read by its members alone", () => {
    let record = threeSeats();
    record = send(spain, record, ana, {
      factionId: republic,
      kind: "chat-open-group",
      members: [republic, north, south]
    });
    record = send(spain, record, ana, {
      channel: chatOf(record).channels.find((channel) => channel.kind === "group")?.id ?? "",
      factionId: republic,
      kind: "chat-say",
      text: "GROUPSECRET"
    });
    expect(JSON.stringify(viewOf(spain, record, cy))).toContain("GROUPSECRET");
    const europe = europeScenario();
    let wide = newGame(europe, ["france", "austria", "russia"]);
    wide = send(europe, wide, ana, {
      factionId: f("france"),
      kind: "chat-open-group",
      members: ["france", "austria", "spain"].map(f)
    });
    const group = chatOf(wide).channels.find((channel) => channel.kind === "group")?.id ?? "";
    wide = send(europe, wide, ana, { channel: group, factionId: f("france"), kind: "chat-say", text: "GROUPSECRET" });
    expect(JSON.stringify(viewOf(europe, wide, cy))).not.toContain("GROUPSECRET");
    expect(JSON.stringify(viewOf(europe, wide, cy))).not.toContain(group);
    expect(JSON.stringify(viewOf(europe, wide, ben))).toContain("GROUPSECRET");
  });

  it("mutes and reports are private to the one who made them", () => {
    let record = threeSeats();
    record = send(spain, record, cy, { factionId: south, kind: "chat-mute", target: republic });
    record = send(spain, record, cy, {
      channel: "table",
      factionId: south,
      id: "1",
      kind: "chat-report",
      reason: "spam"
    });
    expect(viewOf(spain, record, cy).state.chat?.mutes).toHaveLength(1);
    expect(viewOf(spain, record, cy).state.chat?.reports).toHaveLength(1);
    for (const player of [ana, ben]) {
      expect(viewOf(spain, record, player).state.chat?.mutes).toEqual([]);
      expect(viewOf(spain, record, player).state.chat?.reports).toEqual([]);
    }
    // And the muter no longer sees what republic wrote at the table, while ben still does.
    expect(tableOf(viewOf(spain, record, cy).state.chat)).toEqual([]);
    expect(tableOf(viewOf(spain, record, ben).state.chat)).toHaveLength(1);
  });

  it("the truth flag, the log, the lies and the tone are in no view of any seat, nor in a report", () => {
    let record = newGame(liar, ["republic"]);
    const order = attackOn(liar, record.state, north, republic);
    record = withOrders(record, north, order === undefined ? [] : [order]);
    for (let i = 0; i < 4; i += 1)
      record = send(liar, record, ana, {
        channel: "pair:republic:north",
        factionId: republic,
        intent: "attack",
        kind: "chat-ask"
      });
    record = send(liar, record, ana, {
      channel: "pair:republic:north",
      factionId: republic,
      kind: "chat-say",
      text: "thank you my kind friend"
    });
    expect(chatOf(record).log?.length).toBeGreaterThan(0);
    expect(chatOf(record).tone?.length).toBeGreaterThan(0);
    const everything = [
      viewOf(liar, record, ana),
      playerView(liar, record, ana),
      ...liar.factions.map((faction) => viewFor(liar, record.state, faction.id)),
      viewFor(liar, record.state, undefined)
    ];
    for (const view of everything) {
      const text = JSON.stringify(view);
      for (const hidden of ["truth", '"log"', '"lies"', '"tone"', '"total"', '"acts"', '"opens"'])
        expect(text, hidden).not.toContain(hidden);
    }
    const isReply = (body: unknown): body is ReplyBody =>
      typeof body === "object" && body !== null && "variant" in body;
    const bodies = chatOf(record)
      .channels.flatMap((channel) => channel.messages.map((message) => message.body))
      .filter(isReply);
    for (const body of bodies)
      expect(
        Object.keys(body).every((key) =>
          ["band", "claim", "intent", "number", "place", "side", "to", "turn", "variant"].includes(key)
        )
      ).toBe(true);
  });
});
