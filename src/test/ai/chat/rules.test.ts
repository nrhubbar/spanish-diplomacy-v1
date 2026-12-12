import { describe, expect, it } from "vitest";
import {
  clearReport,
  logStatement,
  mute,
  openGroup,
  post,
  reply,
  report,
  roomToState,
  settleChat,
  type Posted
} from "../../../main/engine/chat/rules";
import { channelNamed, chatOf, emptyChat, inChannel, pairId, tableId, withChat } from "../../../main/engine/chat/state";
import { swayOf, withTone } from "../../../main/engine/chat/tone";
import { chatView, reportsForHost } from "../../../main/engine/chat/view";
import type { ChatState, ReplyBody, StatedIntention, VoicesRules } from "../../../main/engine/types";
import { treatyViewFor } from "../../../main/ai/diplomacy/facts";
import { scoreTreaty } from "../../../main/ai/diplomacy/score";
import { board as boardOf, europeScenario, f, spainScenario } from "./support";

const spain = spainScenario();
const europe = europeScenario();
const rules = spain.voices as VoicesRules;
const factions = spain.factions.map((faction) => faction.id);
const [republic, north, south] = [f("republic"), f("north"), f("south")];
const posted = (
  chat: ChatState,
  by = republic,
  channel: string = tableId,
  body: string = "hello",
  turn = 1
): ChatState => {
  const result = post(chat, rules, factions, by, channel, body, turn);
  if (!result.ok) throw new Error(result.refusal.code);
  return result.chat;
};
const codeOf = (result: { readonly ok: boolean; readonly refusal?: { readonly code: string } }): string =>
  result.ok ? "ok" : (result.refusal?.code ?? "");
const answer: ReplyBody = {
  band: "neutral",
  claim: "no-trust",
  intent: "attack",
  number: 50,
  side: republic,
  to: "1",
  variant: 0
};

describe("channels", () => {
  it("names the table, pairs in scenario order and groups that exist, and nothing else", () => {
    expect(pairId(factions, north, republic)).toBe("pair:republic:north");
    expect(pairId(factions, republic, north)).toBe("pair:republic:north");
    expect(channelNamed(emptyChat, factions, tableId)?.kind).toBe("table");
    expect(channelNamed(emptyChat, factions, "pair:republic:south")?.members).toEqual([republic, south]);
    for (const bad of [
      "pair:north:republic",
      "pair:republic:republic",
      "pair:republic:nobody",
      "pair:republic",
      "pair:a:b:c",
      "group:republic:1",
      "chat",
      ""
    ])
      expect(channelNamed(emptyChat, factions, bad), bad).toBeUndefined();
  });

  it("puts a person's words in a channel they are in, as a string never read for meaning, with ids that count within the channel", () => {
    let chat = posted(emptyChat, republic, tableId, "  hello there  ");
    chat = posted(chat, north, tableId, "<b>markup</b> stays text");
    chat = posted(chat, republic, "pair:republic:north", "private");
    const table = chat.channels.find((channel) => channel.id === tableId);
    expect(table?.messages.map((message) => [message.id, message.author, message.kind, message.body])).toEqual([
      ["1", republic, "say", "hello there"],
      ["2", north, "say", "<b>markup</b> stays text"] // wording-ok: author or tool message, fixture or id, not player wording
    ]);
    expect(chat.channels.find((channel) => channel.id === "pair:republic:north")?.messages[0]?.id).toBe("1");
  });

  it("refuses with codes: a stranger, an empty text, a long one, a channel that does not exist", () => {
    const base = posted(emptyChat);
    expect(codeOf(post(base, rules, factions, south, "pair:republic:north", "hi", 1))).toBe("not-a-member");
    expect(codeOf(post(base, rules, factions, republic, tableId, "   ", 1))).toBe("empty-text");
    expect(codeOf(post(base, rules, factions, republic, tableId, "x".repeat(rules.limits.textMax + 1), 1))).toBe(
      "too-long"
    );
    expect(codeOf(post(base, rules, factions, republic, "nowhere", "hi", 1))).toBe("bad-channel");
    expect(codeOf(post(base, rules, factions, republic, tableId, "x".repeat(rules.limits.textMax), 1))).toBe("ok");
  });

  it("holds a seat to its messages for the turn, a channel to its own, and starts again next turn", () => {
    let chat = emptyChat;
    for (let i = 0; i < rules.limits.saidPerTurn; i += 1)
      chat = posted(chat, republic, i % 2 === 0 ? "pair:republic:south" : "pair:republic:north");
    expect(codeOf(post(chat, rules, factions, republic, tableId, "one more", 1))).toBe("too-many-messages");
    expect(codeOf(post(chat, rules, factions, republic, tableId, "next turn", 2))).toBe("ok");
    expect(codeOf(post(chat, rules, factions, north, tableId, "another seat", 1))).toBe("ok");
    // A channel's turn is each seat's own share: one seat at its share cannot stop another's.
    const tight = { ...rules, limits: { ...rules.limits, channelPerSeat: 2, tablePerTurn: 99 } };
    let busy = emptyChat;
    for (const text of ["a", "b"])
      busy = (post(busy, tight, factions, republic, tableId, text, 1) as { chat: ChatState }).chat;
    expect(codeOf(post(busy, tight, factions, republic, tableId, "c", 1))).toBe("channel-busy");
    expect(codeOf(post(busy, tight, factions, north, tableId, "x", 1))).toBe("ok");
  });

  it("keeps each author's last messages in a channel, nothing said by one ever pushes another's off, and never drops a reported message", () => {
    const small = {
      ...rules,
      limits: { ...rules.limits, channelPerSeat: 99, ringPair: 3, saidPerTurn: 99, ringTable: 2, tablePerTurn: 99 }
    };
    let chat: ChatState = emptyChat;
    const say = (by: typeof republic, channel: string, turn: number): void => {
      chat = (post(chat, small, factions, by, channel, "x", turn) as { chat: ChatState }).chat;
    };
    say(north, "pair:republic:north", 1);
    for (let i = 0; i < 8; i += 1) say(republic, "pair:republic:north", 1);
    // Republic keeps its last three; north's one message is still there.
    const pair = chat.channels[0];
    expect(pair?.messages.filter((message) => message.author === republic).map((message) => message.id)).toEqual([
      "7",
      "8",
      "9"
    ]);
    expect(pair?.messages.some((message) => message.author === north)).toBe(true);
    expect(pair?.next).toBe(10);
    // A flood at the table by one seat leaves another's two untouched.
    say(south, tableId, 1);
    say(south, tableId, 2);
    const before = JSON.stringify(
      chat.channels.find((channel) => channel.id === tableId)?.messages.filter((message) => message.author === south)
    );
    for (let i = 0; i < 40; i += 1) say(republic, tableId, 3 + i);
    const table = chat.channels.find((channel) => channel.id === tableId)?.messages ?? [];
    expect(JSON.stringify(table.filter((message) => message.author === south))).toBe(before);
    expect(table.filter((message) => message.author === republic)).toHaveLength(2);
    const reportedId = table.find((message) => message.author === republic)?.id ?? "";
    const reported = report(chat, small, factions, south, tableId, reportedId, "spam", 50);
    if (!reported.ok) throw new Error("no report");
    chat = reported.chat;
    for (let i = 0; i < 12; i += 1) say(republic, tableId, 60 + i);
    expect(
      chat.channels.find((channel) => channel.id === tableId)?.messages.some((message) => message.id === reportedId)
    ).toBe(true);
  });

  it("keeps a computer's answer with the question it answered, and drops it with it", () => {
    const small = { ...rules, limits: { ...rules.limits, saidPerTurn: 99, ringPair: 1, channelPerSeat: 99 } };
    const asked = post(emptyChat, small, factions, republic, "pair:republic:north", "first", 1);
    if (!asked.ok) throw new Error("refused");
    const answer = reply(
      asked.chat,
      small,
      factions,
      north,
      "pair:republic:north",
      { band: "neutral", claim: "none", intent: "fear", side: republic, to: "1", variant: 0 },
      1
    );
    if (!answer.ok) throw new Error("refused");
    expect(answer.chat.channels[0]?.messages).toHaveLength(2);
    const next = post(answer.chat, small, factions, republic, "pair:republic:north", "second", 2);
    if (!next.ok) throw new Error("refused");
    expect(next.chat.channels[0]?.messages.map((message) => message.body)).toEqual(["second"]);
  });

  it("a coalition of fewer than all the seats cannot remove or block another seat's message or turn allowance, at the table, in a pair or in a group", () => {
    const ids = europe.factions.map((faction) => faction.id);
    const euRules = europe.voices as VoicesRules;
    const [victim, partner, third, fourth, ...crowd] = ids as [
      typeof republic,
      typeof republic,
      typeof republic,
      typeof republic,
      ...(typeof republic)[]
    ];
    let chat: ChatState = emptyChat;
    const keep = (made: Posted): void => {
      if (made.ok) chat = made.chat;
    };
    const group = openGroup(chat, euRules, ids, victim, [victim, partner, third, fourth], 1);
    if (!group.ok) throw new Error("refused");
    chat = group.chat;
    keep(post(chat, euRules, ids, victim, tableId, "victim at the table", 1));
    keep(post(chat, euRules, ids, victim, `pair:${victim}:${partner}`, "victim in the pair", 1));
    keep(post(chat, euRules, ids, victim, group.channel, "victim in the group", 1));
    // Every other seat does as much as it may, in every channel it can reach, for as many turns as a message lasts.
    for (let turn = 1; turn <= euRules.limits.keepTurns; turn += 1) {
      for (const by of [partner, third, fourth, ...crowd]) {
        for (let at = 0; at < 6; at += 1) {
          keep(post(chat, euRules, ids, by, tableId, `flood ${String(turn)}`, turn));
          if (by === partner)
            keep(post(chat, euRules, ids, by, `pair:${victim}:${partner}`, `flood ${String(turn)}`, turn));
          if (by === partner || by === third || by === fourth)
            keep(post(chat, euRules, ids, by, group.channel, `flood ${String(turn)}`, turn));
        }
      }
    }
    const bodies = (channel: string): unknown[] =>
      (chat.channels.find((candidate) => candidate.id === channel)?.messages ?? [])
        .filter((message) => message.author === victim)
        .map((message) => message.body);
    expect(bodies(tableId)).toEqual(["victim at the table"]); // wording-ok: author or tool message, fixture or id, not player wording
    expect(bodies(`pair:${victim}:${partner}`)).toEqual(["victim in the pair"]); // wording-ok: author or tool message, fixture or id, not player wording
    expect(bodies(group.channel)).toEqual(["victim in the group"]); // wording-ok: author or tool message, fixture or id, not player wording
    // And its allowance of the turn is its own: what everyone else did in the channels took none of it.
    const last = euRules.limits.keepTurns;
    for (const channel of [tableId, `pair:${victim}:${partner}`, group.channel])
      expect(codeOf(post(chat, euRules, ids, victim, channel, "still here", last)), channel).toBe("ok");
  });

  it("counts only the pairs a seat itself opened: others opening pairs with it never lock it out", () => {
    const ids = europe.factions.map((faction) => faction.id);
    const euRules = europe.voices as VoicesRules;
    const [france, uk, prussia, russia] = [ids[0], ids[1], ids[2], ids[3]] as [
      typeof republic,
      typeof republic,
      typeof republic,
      typeof republic
    ];
    let chat: ChatState = emptyChat;
    for (const opener of [uk, prussia])
      chat = (post(chat, euRules, ids, opener, `pair:${france}:${opener}`, "hi", 1) as { chat: ChatState }).chat;
    for (let at = 0; at < euRules.limits.openPerWindow - 1; at += 1)
      chat = (
        post(chat, euRules, ids, france, `pair:${france}:${ids[4 + at] as string}`, "hi", 1) as { chat: ChatState }
      ).chat;
    // France has been written to by many and has opened one: it may still open its own.
    expect(codeOf(post(chat, euRules, ids, france, `pair:${france}:${russia}`, "hello", 1))).toBe("ok");
  });

  it("counts a seat's OPENINGS in a window, not the channels still alive: nobody else's talk can lock a seat out, and the window gives the allowance back", () => {
    const ids = europe.factions.map((faction) => faction.id);
    const euRules = europe.voices as VoicesRules;
    const { openPerWindow, windowTurns, groupsPerWindow } = euRules.limits;
    const [victim, ...others] = ids as [typeof republic, ...(typeof republic)[]];
    const say = (chat: ChatState, by: typeof republic, channel: string, turn: number): ChatState =>
      (post(chat, euRules, ids, by, channel, "hi", turn) as { chat: ChatState }).chat;
    const pairOf = (a: string, b: string): string =>
      `pair:${ids.indexOf(a as never) < ids.indexOf(b as never) ? a : b}:${ids.indexOf(a as never) < ids.indexOf(b as never) ? b : a}`;
    let chat: ChatState = emptyChat;
    // The victim opens as many as it may; two others then speak in every one of them each turn, for twenty turns.
    const mine = others.slice(0, openPerWindow);
    for (const other of mine) chat = say(chat, victim, pairOf(victim, other), 1);
    expect(codeOf(post(chat, euRules, ids, victim, pairOf(victim, others[openPerWindow] as string), "x", 1))).toBe(
      "too-many-channels"
    );
    expect(codeOf(openGroup(chat, euRules, ids, victim, [victim, ...others.slice(0, 2)], 1))).toBe("too-many-groups");
    // Counted by what the victim opened in the window, so a held-open channel is no reason for a refusal after the window.
    for (let turn = 2; turn < windowTurns; turn += 1)
      for (const other of mine) chat = say(chat, other, pairOf(victim, other), turn);
    expect(
      codeOf(post(chat, euRules, ids, victim, pairOf(victim, others[openPerWindow] as string), "x", windowTurns - 1))
    ).toBe("too-many-channels");
    // The window passes: the victim may open again though every one of its channels is still alive, kept alive by the others.
    expect(chat.channels.filter((channel) => channel.opener === victim)).toHaveLength(openPerWindow);
    expect(
      codeOf(
        post(chat, euRules, ids, victim, pairOf(victim, others[openPerWindow] as string), "again", 1 + windowTurns)
      )
    ).toBe("ok");
    expect(groupsPerWindow).toBeGreaterThan(0);
  });

  it("does not let the others keep a channel alive past `keepTurns` of the opener's silence, nor at all past `channelTurns`", () => {
    const ids = europe.factions.map((faction) => faction.id);
    const euRules = europe.voices as VoicesRules;
    const { channelTurns, keepTurns } = euRules.limits;
    const [opener, other] = [ids[0], ids[1]] as [typeof republic, typeof republic];
    const channel = `pair:${opener}:${other}`;
    let chat = (post(emptyChat, euRules, ids, opener, channel, "hello", 1) as { chat: ChatState }).chat;
    for (let turn = 2; turn <= channelTurns + 1; turn += 1) {
      chat = (post(chat, euRules, ids, other, channel, "still here", turn) as { chat: ChatState }).chat;
      chat = settleChat(chat, turn, euRules) as ChatState;
      // The opener spoke on turn 1 alone: its channel is gone `keepTurns` turns on, however much the other says (what the other says then makes a channel of its own, the other's to keep).
      expect(chat.channels.find((known) => known.id === channel)?.opener === opener, `turn ${String(turn)}`).toBe(
        turn <= keepTurns
      );
    }
    // And one the opener keeps speaking in is dropped all the same `channelTurns` after it was opened.
    let kept = (post(emptyChat, euRules, ids, opener, channel, "hello", 1) as { chat: ChatState }).chat;
    for (let turn = 2; turn <= channelTurns + 1; turn += 1) {
      kept = (post(kept, euRules, ids, opener, channel, "more", turn) as { chat: ChatState }).chat;
      kept = settleChat(kept, turn, euRules) as ChatState;
      expect(kept.channels.find((known) => known.id === channel)?.opened === 1, `turn ${String(turn)}`).toBe(
        turn < channelTurns
      );
    }
  });

  it("forgets what is older than keepTurns when the turn settles, in every channel alike, and keeps what is reported", () => {
    const quick = { ...rules, limits: { ...rules.limits, keepTurns: 2 } };
    let chat = posted(emptyChat, north, tableId, "old", 1);
    chat = posted(chat, north, "pair:republic:north", "older pair", 1);
    chat = posted(chat, north, tableId, "recent", 3);
    const reported = report(chat, quick, factions, republic, "pair:republic:north", "1", "spam", 3);
    if (!reported.ok) throw new Error("refused");
    const settled = settleChat(reported.chat, 3, quick);
    expect(
      settled?.channels.find((channel) => channel.id === tableId)?.messages.map((message) => message.body)
    ).toEqual(["recent"]);
    expect(settled?.channels.find((channel) => channel.id === "pair:republic:north")?.messages).toHaveLength(1);
    const later = settleChat(settleChat(chat, 3, quick), 5, quick);
    expect(later?.channels).toEqual([]);
  });
});

describe("groups", () => {
  it("opens a group of a set of sides, fixed from then on, and names it by its opener", () => {
    const made = openGroup(emptyChat, rules, factions, republic, [south, republic, north], 1);
    if (!made.ok) throw new Error("refused");
    expect(made.channel).toMatch(/^group:[0-9a-f]{10}$/u);
    expect(made.channel).not.toContain("republic");
    expect(made.chat.channels[0]?.members).toEqual([republic, north, south]);
    const talk = post(made.chat, rules, factions, south, made.channel, "hello group", 1);
    expect(codeOf(talk)).toBe("ok");
  });

  it("refuses a group that is too small or large, that the opener is not in, that exists, or too many, or too fast", () => {
    expect(codeOf(openGroup(emptyChat, rules, factions, republic, [republic, north], 1))).toBe("bad-group");
    expect(codeOf(openGroup(emptyChat, rules, factions, republic, [north, south, f("north")], 1))).toBe("bad-group");
    expect(codeOf(openGroup(emptyChat, rules, factions, republic, [north, south, f("ghost")], 1))).toBe("unknown-side");
    const wide = { ...rules, limits: { ...rules.limits, groupMax: 3, groupMin: 3 } };
    expect(codeOf(openGroup(emptyChat, wide, factions, republic, [republic, north, south, f("ghost")], 1))).toBe(
      "unknown-side"
    );
    const three = [republic, north, south];
    expect(codeOf(openGroup(emptyChat, rules, factions, republic, [north, south, republic].slice(0, 3), 1))).toBe("ok");
    const first = openGroup(emptyChat, rules, factions, republic, three, 1);
    if (!first.ok) throw new Error("refused");
    expect(codeOf(openGroup(first.chat, rules, factions, north, three, 1))).toBe("group-exists");
    const euRules = europe.voices as VoicesRules;
    const all = europe.factions.map((faction) => faction.id);
    const a = openGroup(emptyChat, euRules, all, all[0] as never, all.slice(0, 3), 1);
    if (!a.ok) throw new Error("refused");
    // Its limit is the opener's own groups, and another seat's group has no bearing on it.
    expect(codeOf(openGroup(a.chat, euRules, all, all[0] as never, all.slice(0, 4), 2))).toBe("too-many-groups");
    expect(codeOf(openGroup(a.chat, euRules, all, all[1] as never, all.slice(1, 4), 2))).toBe("ok");
    expect(codeOf(openGroup(a.chat, euRules, all, all[0] as never, all.slice(0, 4), 1))).toBe("too-many-groups");
    // The id counts nothing: two openers' groups look alike in kind, and a group is the same one whoever asks for it by its members.
    const b = openGroup(a.chat, euRules, all, all[1] as never, all.slice(1, 4), 2);
    if (!b.ok) throw new Error("refused");
    expect(b.channel).not.toBe(a.channel);
    expect(a.channel).toBe(
      (openGroup(emptyChat, euRules, all, all[0] as never, all.slice(0, 3), 1) as { channel: string }).channel
    );
  });

  it("reads a group that is not the sender's as no group at all, whether or not it exists", () => {
    const made = openGroup(emptyChat, rules, factions, republic, [republic, north, south], 1);
    if (!made.ok) throw new Error("refused");
    const wide = { ...rules, limits: { ...rules.limits, groupMax: 3 } };
    expect(wide.limits.groupMax).toBe(3);
    const outsider = f("outsider");
    expect(codeOf(post(made.chat, rules, [...factions, outsider], outsider, made.channel, "hi", 1))).toBe(
      "bad-channel"
    );
    expect(codeOf(post(made.chat, rules, [...factions, outsider], outsider, "group:0000000000", "hi", 1))).toBe(
      "bad-channel"
    );
  });
});

describe("mutes and reports", () => {
  it("mutes another person for the muter alone, undoes it, is idempotent and has a limit", () => {
    expect(codeOf(mute(emptyChat, rules, republic, republic, false))).toBe("not-a-person");
    const muted = mute(emptyChat, rules, republic, north, false);
    if (!muted.ok) throw new Error("refused");
    expect(mute(muted.chat, rules, republic, north, false)).toEqual(muted);
    expect(muted.chat.mutes).toEqual([{ author: north, by: republic }]);
    const undone = mute(muted.chat, rules, republic, north, true);
    expect(undone.ok && undone.chat.mutes).toEqual([]);
    const tight = { ...rules, limits: { ...rules.limits, maxMutes: 1 } };
    expect(codeOf(mute(muted.chat, tight, republic, south, false))).toBe("too-many-mutes");
  });

  it("records a report as the message's id, the reporter, the turn and a reason, and refuses a repeat, a stranger, one's own and too many", () => {
    const chat = posted(emptyChat, north, tableId, "rude");
    const done = report(chat, rules, factions, republic, tableId, "1", "abuse", 4);
    if (!done.ok) throw new Error("refused");
    expect(done.chat.reports).toEqual([{ by: republic, channel: tableId, id: "1", reason: "abuse", turn: 4 }]);
    expect(Object.keys(done.chat.reports[0] ?? {}).sort()).toEqual(["by", "channel", "id", "reason", "turn"]);
    expect(codeOf(report(done.chat, rules, factions, republic, tableId, "1", "spam", 4))).toBe("already-reported");
    expect(codeOf(report(chat, rules, factions, north, tableId, "1", "spam", 4))).toBe("message-unknown");
    expect(codeOf(report(chat, rules, factions, republic, tableId, "9", "spam", 4))).toBe("message-unknown");
    expect(codeOf(report(chat, rules, factions, south, "pair:republic:north", "1", "spam", 4))).toBe("message-unknown");
    const few = { ...rules, limits: { ...rules.limits, reportsPerTurn: 1 } };
    const twice = posted(chat, north, tableId, "ruder");
    const first = report(twice, few, factions, republic, tableId, "1", "abuse", 4);
    if (!first.ok) throw new Error("refused");
    expect(codeOf(report(first.chat, few, factions, republic, tableId, "2", "abuse", 4))).toBe("too-many-reports");
    expect(codeOf(report(first.chat, few, factions, republic, tableId, "2", "abuse", 5))).toBe("ok");
    // The limit is the seat's own waiting reports, and the host clears one to let it report again.
    const one = { ...rules, limits: { ...rules.limits, reportsPerSeat: 1 } };
    expect(codeOf(report(first.chat, one, factions, republic, tableId, "2", "abuse", 6))).toBe("too-many-reports");
    expect(codeOf(report(first.chat, one, factions, south, tableId, "2", "abuse", 6))).toBe("ok");
    const cleared = clearReport(first.chat, republic, tableId, "1");
    expect(cleared.ok && cleared.chat.reports).toEqual([]);
    expect(codeOf(clearReport(first.chat, republic, tableId, "9"))).toBe("message-unknown");
    expect(
      codeOf(report(cleared.ok ? cleared.chat : first.chat, one, factions, republic, tableId, "2", "abuse", 6))
    ).toBe("ok");
    expect(reportsForHost(done.chat)).toHaveLength(1);
    expect(reportsForHost(undefined)).toEqual([]);
  });
});

describe("the log of stated intentions", () => {
  const entry = (truth: boolean, turn = 1): StatedIntention => ({
    channel: tableId,
    claim: "no-trust",
    intent: "attack",
    message: "1",
    side: republic,
    speaker: north,
    to: republic,
    truth,
    turn,
    channelKind: "table"
  });

  it("counts a lie, is never cut, says when it is full and when an asker has used its share, and is cleared by the turn's results", () => {
    let chat = logStatement(emptyChat, entry(true));
    chat = logStatement(chat, entry(false));
    expect(chat.lies).toEqual({ north: 1 });
    // Spain has three sides and a share of three each: the log holds nine, and an asker may fill three of them.
    const small = { ...rules, limits: { ...rules.limits, logPerSeat: 2 } };
    expect(roomToState(chat, small, republic)).toBe(false);
    expect(roomToState(chat, small, south)).toBe(true);
    expect(roomToState(emptyChat, small, republic)).toBe(true);
    // No coalition short of all the seats can fill it: two seats at their share leave the third its own.
    const two = {
      ...emptyChat,
      log: [entry(true), entry(true), { ...entry(true), to: north }, { ...entry(true), to: north }]
    };
    expect(roomToState(two, small, south)).toBe(true);
    expect(
      roomToState(
        {
          ...two,
          log: [
            ...two.log,
            { ...entry(true), to: south },
            { ...entry(true), to: south },
            { ...entry(true), to: f("ghost") },
            { ...entry(true), to: f("ghost") }
          ]
        },
        small,
        south
      )
    ).toBe(false);
    chat = logStatement(chat, entry(true, 2));
    expect(chat.log?.map((statement) => statement.turn)).toEqual([1, 1, 2]);
    const settled = settleChat(chat, 1);
    expect(settled?.log?.map((statement) => statement.turn)).toEqual([2]);
    expect(settleChat(settled, 2)?.log).toBeUndefined();
    expect(settleChat(undefined, 1)).toBeUndefined();
    // The turn's counts go, and tone that has faded: the tone of turn 1 is gone for the turns from 4 on.
    const toned = withTone(
      withTone(
        { ...chat, acts: { channels: {}, groups: {}, reports: {}, said: { north: 1 }, turn: 1 } },
        rules,
        south,
        north,
        0.5,
        1
      ),
      rules,
      south,
      north,
      0.5,
      2
    );
    expect(settleChat(toned, 2, rules)?.acts).toBeUndefined();
    expect(settleChat(toned, 2, rules)?.tone).toHaveLength(2);
    expect(settleChat(toned, 3, rules)?.tone).toHaveLength(1);
    expect(settleChat(toned, 5, rules)?.tone).toBeUndefined();
    expect(settleChat(toned, 5)?.tone).toHaveLength(2);
  });

  it("is left out of every state with nothing in it", () => {
    expect(withChat({ turnNumber: 1 } as never, emptyChat)).toEqual({ turnNumber: 1 });
    expect(withChat({ chat: posted(emptyChat), turnNumber: 1 } as never, emptyChat)).toEqual({ turnNumber: 1 });
    expect(chatOf({})).toEqual(emptyChat);
    expect(withChat({} as never, { ...emptyChat, log: [] })).toEqual({});
    expect(inChannel({ id: tableId, kind: "table", members: [], messages: [], next: 1 }, south)).toBe(true);
  });
});

describe("a reply", () => {
  it("is posted by a side in the channel, as codes, with no caps of a person's", () => {
    const asked = posted(emptyChat, republic, "pair:republic:north");
    const done = reply(asked, rules, factions, north, "pair:republic:north", answer, 1);
    expect(done.ok && done.id).toBe("2");
    expect(codeOf(reply(asked, rules, factions, south, "pair:republic:north", answer, 1))).toBe("not-a-member");
    expect(codeOf(reply(asked, rules, factions, north, "nowhere", answer, 1))).toBe("bad-channel");
  });
});

describe("what a seat may read of the chat", () => {
  it("shows the table, own pairs and groups, own mutes and reports, and nothing else, with no private part", () => {
    let chat = posted(emptyChat, republic, tableId, "table talk");
    chat = posted(chat, republic, "pair:republic:north", "secret to north");
    chat = posted(chat, north, "pair:north:south", "north to south");
    const group = openGroup(chat, rules, factions, republic, [republic, north, south], 1);
    if (!group.ok) throw new Error("refused");
    chat = {
      ...group.chat,
      log: [
        {
          channel: tableId,
          claim: "yes",
          intent: "attack",
          message: "1",
          side: republic,
          speaker: north,
          to: republic,
          truth: false,
          turn: 1,
          channelKind: "table"
        }
      ],
      lies: { north: 3 },
      tone: [{ from: republic, points: 1, to: north, turn: 1 }]
    };
    const muted = mute(chat, rules, republic, north, false);
    if (!muted.ok) throw new Error("refused");
    chat = muted.chat;
    const south_ = chatView(chat, south);
    expect(south_?.channels.map((channel) => channel.id)).toEqual([tableId, "pair:north:south", group.channel]);
    expect(JSON.stringify(south_)).not.toContain("secret to north"); // wording-ok: author or tool message, fixture or id, not player wording
    const own = chatView(chat, republic);
    expect(own?.channels.map((channel) => channel.id)).toEqual([tableId, "pair:republic:north", group.channel]);
    expect(own?.channels[0]?.messages.map((message) => message.body)).toEqual(["table talk"]);
    // Muting north hides north's messages from republic, and from no one else.
    expect(
      own?.channels.find((channel) => channel.id === "pair:republic:north")?.messages.map((message) => message.author)
    ).toEqual([republic]);
    expect(chatView(chat, south)?.mutes).toEqual([]);
    expect(own?.mutes).toEqual([{ author: north, by: republic }]);
    for (const view of [own, south_, chatView(chat, undefined)]) {
      for (const field of ["log", "lies", "tone", "acts", "opener", "opened"])
        expect(view && field in view, field).toBe(false);
      expect(JSON.stringify(view)).not.toContain("truth");
    }
    expect(chatView(chat, undefined)?.channels.map((channel) => channel.id)).toEqual([tableId]);
    expect(chatView(undefined, republic)).toBeUndefined();
    expect(chatView({ channels: [], mutes: [], reports: [] }, republic)).toBeUndefined();
  });

  it("gives message ids that are numbers within the channel and say nothing of other talk", () => {
    let chat = posted(emptyChat, republic, "pair:republic:north", "a");
    const before = JSON.stringify(chatView(chat, south));
    for (let i = 0; i < 3; i += 1) chat = posted(chat, republic, "pair:republic:north", "more");
    expect(JSON.stringify(chatView(chat, south))).toBe(before);
    chat = posted(chat, republic, tableId, "table");
    expect(chatView(chat, south)?.channels.find((channel) => channel.id === tableId)?.next).toBe(2);
  });
});

describe("tone", () => {
  it("is bounded for a turn, fades over three turns and never passes 2", () => {
    const voices = rules;
    let chat: ChatState = emptyChat;
    for (let i = 0; i < 100; i += 1) chat = withTone(chat, voices, north, republic, voices.tone.step, 1);
    expect(chat.tone).toEqual([{ from: republic, points: voices.tone.perTurn, to: north, turn: 1 }]);
    expect(swayOf(chat, voices, north, republic, 1)).toBe(1);
    expect(swayOf(chat, voices, north, republic, 2)).toBeCloseTo(0.67, 2);
    expect(swayOf(chat, voices, north, republic, 3)).toBeCloseTo(0.33, 2);
    expect(swayOf(chat, voices, north, republic, 4)).toBe(0);
    for (const turn of [2, 3])
      for (let i = 0; i < 100; i += 1) chat = withTone(chat, voices, north, republic, voices.tone.step, turn);
    expect(swayOf(chat, voices, north, republic, 3)).toBe(2);
    for (let i = 0; i < 100; i += 1) chat = withTone(chat, voices, north, republic, -voices.tone.step, 3);
    expect(swayOf(chat, voices, north, republic, 3)).toBeGreaterThanOrEqual(-2);
    expect(swayOf(chat, voices, north, south, 3)).toBe(0);
    expect(swayOf(undefined, voices, north, republic, 3)).toBe(0);
  });

  it("never lets tone pass 2 whatever the data says, here or in the treaty score", () => {
    const wild = { ...rules, tone: { fade: [1, 1, 1], perTurn: 2, step: 2 } };
    let chat: ChatState = emptyChat;
    for (const turn of [1, 2, 3]) chat = withTone(chat, wild, north, republic, 2, turn);
    expect(swayOf(chat, wild, north, republic, 3)).toBe(2);
    expect(
      swayOf(
        { ...chat, tone: chat.tone?.map((entry) => ({ ...entry, points: -2 })) as never },
        wild,
        north,
        republic,
        3
      )
    ).toBe(-2);
    const view = treatyViewFor(spain, boardOf(spain), north);
    const draft = {
      clauses: [{ members: [north, republic], type: "non-aggression" as const }],
      lifetime: 3,
      parties: [north, republic]
    };
    const talk = (sway: number) =>
      scoreTreaty(view, north, draft, { sway }).reasons.find((reason) => reason.code === "talk")?.amount;
    expect([talk(9), talk(-9), talk(1.5)]).toEqual([2, -2, 1.5]);
  });

  it("keeps few records for each speaker: what has faded is forgotten, and a speaker's own oldest go past ITS cap, never another speaker's", () => {
    const tight = { ...rules, limits: { ...rules.limits, tonePerSeat: 2 } };
    let chat: ChatState = emptyChat;
    chat = withTone(chat, tight, north, republic, 0.5, 1);
    chat = withTone(chat, tight, south, republic, 0.5, 2);
    chat = withTone(chat, tight, republic, north, 0.5, 2);
    chat = withTone(chat, tight, north, republic, 0.5, 3);
    // The republic's three records are cut to its newest two; the north's one is not touched by them.
    expect(
      chat.tone
        ?.filter((entry) => entry.from === republic)
        .map((entry) => `${entry.to}@${String(entry.turn)}`)
        .sort()
    ).toEqual(["north@3", "south@2"]);
    expect(chat.tone?.filter((entry) => entry.from === north)).toHaveLength(1);
    // Three records of one turn from one speaker under a cap of two: the first made is the one dropped.
    let same: ChatState = emptyChat;
    same = withTone(same, tight, north, republic, 0.5, 5);
    same = withTone(same, tight, south, republic, 0.5, 5);
    same = withTone(same, tight, republic, north, 0.5, 5);
    expect(same.tone?.map((entry) => `${entry.to}<${entry.from}`)).toEqual([
      "north<republic",
      "south<republic",
      "republic<north"
    ]);
    same = withTone(same, tight, republic, south, 0.5, 5);
    same = withTone(same, tight, north, south, 0.5, 5);
    same = withTone(same, tight, republic, south, 0.5, 5);
    expect(same.tone?.filter((entry) => entry.from === south)).toHaveLength(2);
    chat = withTone(chat, tight, south, republic, 0.5, 9);
    expect(chat.tone?.every((entry) => entry.turn >= 7)).toBe(true);
  });

  it("is not another speaker's to wear away: one seat warming every computer a turn leaves the sway another earned exactly as it was", () => {
    const ids = europe.factions.map((faction) => faction.id);
    const euRules = europe.voices as VoicesRules;
    const [victim, france] = [ids[0], ids[1]] as [typeof republic, typeof republic];
    const attackers = ids.slice(2, 10);
    // The victim warms France for three turns: the most a speaker can have.
    let chat: ChatState = emptyChat;
    for (const turn of [1, 2, 3]) chat = withTone(chat, euRules, france, victim, euRules.tone.step * 2, turn);
    const before = swayOf(chat, euRules, france, victim, 3);
    expect(before).toBeCloseTo(2, 1);
    // Eight other seats warm and chill every computer, turn after turn, as hard as the rules let them.
    for (const turn of [1, 2, 3])
      for (const by of attackers)
        for (const to of ids.filter((id) => id !== by))
          chat = withTone(chat, euRules, to, by, -euRules.tone.step * 2, turn);
    expect(swayOf(chat, euRules, france, victim, 3)).toBe(before);
    // And the whole is bounded by the seats' own cap.
    expect(chat.tone?.length).toBeLessThanOrEqual(ids.length * euRules.limits.tonePerSeat);
    for (const by of ids)
      expect(chat.tone?.filter((entry) => entry.from === by).length ?? 0).toBeLessThanOrEqual(
        euRules.limits.tonePerSeat
      );
  });
});
