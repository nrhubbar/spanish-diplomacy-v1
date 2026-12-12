import type { VoicesRules } from "../../../main/engine/types";
import { describe, expect, it } from "vitest";
import { messageText } from "../../../main/presentation/diplomacy/chat";
import { parseCommand } from "../../../main/game/commandSchema";
import { applyCommand } from "../../../main/game/service";
import type { ChatState, ReplyBody } from "../../../main/engine/types";
import { swayOf } from "../../../main/engine/chat/tone";
import {
  ana,
  attackOn,
  ben,
  chatOf,
  cy,
  entropy,
  europeScenario,
  f,
  newGame,
  refusal,
  send,
  spainScenario,
  viewOf,
  withLiesOn,
  withOrders,
  withTrust
} from "./support";
import { t } from "../../../main/i18n";
import "../../../main/i18n/en/chat";

const spain = spainScenario();
/** The fixture world of the lie machinery: the same scenario with `choice.lies` on (it is on in the shipped data too). */
const liar = { ...spain, voices: withLiesOn(spain.voices as VoicesRules) };
const [republic, north, south] = [f("republic"), f("north"), f("south")];
const pair = "pair:republic:north";
const ask = (intent: "attack" | "fear" | "friend" | "keep" | "pact" | "take" | "want" | "why", extra: object = {}) => ({
  channel: pair,
  factionId: republic,
  intent,
  kind: "chat-ask" as const,
  ...extra
});
const say = (text: string, extra: object = {}) => ({
  channel: pair,
  factionId: republic,
  kind: "chat-say" as const,
  text,
  ...extra
});
const messages = (chat: ChatState, id = pair) => chat.channels.find((channel) => channel.id === id)?.messages ?? [];
const replies = (chat: ChatState, id = pair) => messages(chat, id).filter((message) => message.kind === "reply");
const fresh = (seed = 1) => newGame(spain, ["republic"], seed);

describe("a question to a computer player", () => {
  it("is answered in the same result, from its own view, in codes the voice words later", () => {
    const record = send(spain, fresh(), ana, ask("fear"));
    const [question, answer] = messages(chatOf(record));
    expect(question).toMatchObject({ author: republic, body: { intent: "fear" }, id: "1", kind: "ask", turn: 1 });
    expect(answer).toMatchObject({ author: north, id: "2", kind: "reply" });
    const body = answer?.body as ReplyBody;
    expect(body).toMatchObject({ intent: "fear", to: "1" });
    expect(["named", "none", "hedge", "refuse"]).toContain(body.claim);
    expect(messageText(spain, answer as never, republic)).toMatch(/\S/u);
    expect(messageText(spain, question as never, republic)).toBe(t("chat.ask.fear"));
  });

  it("gives the same answer to the same question and entropy, and another entropy may word it differently", () => {
    const again = send(spain, fresh(), ana, ask("friend"));
    expect(JSON.stringify(send(spain, fresh(), ana, ask("friend")))).toBe(JSON.stringify(again));
    const variants = new Set<number>();
    for (let seed = 1; seed <= 12; seed += 1)
      variants.add((replies(chatOf(send(spain, fresh(seed), ana, ask("friend"))))[0]?.body as ReplyBody).variant);
    expect(variants.size).toBeGreaterThan(3);
  });

  it("answers a free text message only if the keywords say it is a question, and otherwise says nothing, or one short acknowledgement", () => {
    const question = send(spain, fresh(), ana, say("will you attack me?"));
    expect(replies(chatOf(question))).toHaveLength(1);
    expect((replies(chatOf(question))[0]?.body as ReplyBody).intent).toBe("attack");
    const quiet = send(spain, fresh(), ana, say("the harvest is late this year"));
    expect(replies(chatOf(quiet))).toHaveLength(0);
    expect(chatOf(quiet).tone).toBeUndefined();
    const kind = send(spain, fresh(), ana, say("thank you, my friend, for your kind words"));
    expect(replies(chatOf(kind))[0]?.body as ReplyBody).toMatchObject({
      claim: "friendly",
      intent: "talk",
      side: republic
    });
    // Warmth is acknowledged once a turn in a channel, though it keeps counting toward the sway.
    const twice = send(spain, kind, ana, say("thank you again, a friend indeed"));
    expect(replies(chatOf(twice))).toHaveLength(1);
    expect(chatOf(twice).tone?.[0]?.points).toBe(1);
    const harsh = send(spain, fresh(), ana, say("you are a coward and a liar"));
    expect((replies(chatOf(harsh))[0]?.body as ReplyBody).claim).toBe("hostile");
    expect(chatOf(harsh).tone?.[0]?.points).toBe(-0.5);
  });

  it("answers a request to join only if a side is named, and otherwise reads it as tone", () => {
    expect(
      replies(chatOf(send(spain, fresh(), ana, say("would you join us against the Southern Insurgent Command?"))))
    ).toHaveLength(1);
    expect(
      replies(chatOf(send(spain, fresh(), ana, say("would you join us? thank you friend"))))[0]?.body
    ).toMatchObject({ intent: "talk" });
  });

  it("never speaks unprompted: not at the table, not to a question put to a person, not in a channel it is not in", () => {
    const record = newGame(spain, ["republic", "north"]);
    const table = send(spain, record, ana, {
      channel: "table",
      factionId: republic,
      kind: "chat-say",
      text: "hello everyone, thank you friend"
    });
    expect(chatOf(table).channels[0]?.messages).toHaveLength(1);
    const person = send(spain, record, ana, { channel: pair, factionId: republic, intent: "fear", kind: "chat-ask" });
    expect(messages(chatOf(person))).toHaveLength(1);
    expect(
      refusal(spain, fresh(), ana, { channel: "table", factionId: republic, intent: "fear", kind: "chat-ask" })
    ).toBe("bad-chat:nobody-to-ask");
    expect(
      refusal(spain, fresh(), ana, {
        channel: "table",
        factionId: republic,
        intent: "fear",
        kind: "chat-ask",
        to: republic
      })
    ).toBe("bad-chat:nobody-to-ask");
    expect(
      refusal(spain, fresh(), ana, { channel: pair, factionId: republic, intent: "fear", kind: "chat-ask", to: south })
    ).toBe("bad-chat:nobody-to-ask");
    const asked = send(spain, fresh(), ana, {
      channel: "table",
      factionId: republic,
      intent: "fear",
      kind: "chat-ask",
      to: north
    });
    expect(messages(chatOf(asked), "table").map((message) => message.kind)).toEqual(["ask", "reply"]);
    expect(
      refusal(spain, fresh(), ana, {
        channel: "pair:north:south",
        factionId: republic,
        intent: "fear",
        kind: "chat-ask",
        to: north
      })
    ).toBe("bad-chat:not-a-member");
  });
});

describe("who may send what, and how often", () => {
  it("refuses, with a code, a command that is forged, late, or after the seat ended its turn", () => {
    const record = newGame(spain, ["republic", "north"]);
    expect(refusal(spain, record, ben, ask("fear"))).toBe("not-your-seat");
    expect(refusal(spain, record, ana, { ...ask("fear"), turnNumber: 9 })).toBe("wrong-turn");
    const ended = send(spain, record, ana, {
      factionId: republic,
      kind: "end-turn",
      orders: [],
      revision: record.orders[republic]?.revision ?? 0
    });
    expect(refusal(spain, ended, ana, ask("fear"))).toBe("turn-ended");
    const unavailable = { ...spain, voices: undefined } as never;
    expect(refusal(unavailable, record, ana, ask("fear"))).toBe("bad-chat:chat-unavailable");
  });

  it("holds a seat to its messages for the turn and a channel to its own, as the scenario says", () => {
    let record = fresh();
    const cap = spain.voices?.limits.saidPerTurn ?? 0;
    for (let i = 0; i < cap; i += 1)
      record = send(spain, record, ana, say("hello there", { channel: i % 2 === 0 ? pair : "pair:republic:south" }));
    expect(refusal(spain, record, ana, say("one more"))).toBe("bad-chat:too-many-messages");
    // A channel's turn is the seat's own share of it: five here, whatever else the seat has sent elsewhere.
    let narrow = fresh();
    for (let i = 0; i < (spain.voices?.limits.channelPerSeat ?? 0); i += 1)
      narrow = send(spain, narrow, ana, say("again"));
    expect(refusal(spain, narrow, ana, say("one too many here"))).toBe("bad-chat:channel-busy");
    expect(refusal(spain, narrow, ana, say("but elsewhere", { channel: "pair:republic:south" }))).toBe("accepted");
    expect(
      refusal(spain, fresh(), ana, { ...say("x"), text: "x".repeat((spain.voices?.limits.textMax ?? 0) + 1) })
    ).toBe("bad-chat:too-long");
    expect(refusal(spain, fresh(), ana, { ...say("x"), text: "   " })).toBe("bad-chat:empty-text");
    expect(refusal(spain, fresh(), ana, { ...say("x"), to: "nobody" })).toBe("bad-chat:unknown-side");
  });

  it("opens a group for any set of sides, fixed at the start, which every member then speaks in", () => {
    const record = newGame(spain, ["republic", "north"]);
    const opened = send(spain, record, ana, {
      factionId: republic,
      kind: "chat-open-group",
      members: [republic, north, south]
    });
    const group = chatOf(opened).channels[0]?.id ?? "";
    expect(chatOf(opened).channels[0]).toMatchObject({
      kind: "group",
      members: [republic, north, south],
      messages: []
    });
    expect(group).toMatch(/^group:[0-9a-f]{10}$/u);
    const said = send(spain, opened, ben, {
      channel: group,
      factionId: north,
      kind: "chat-say",
      text: "all three of us"
    });
    expect(messages(chatOf(said), group)).toHaveLength(1);
    expect(
      refusal(spain, opened, ana, { factionId: republic, kind: "chat-open-group", members: [republic, north, south] })
    ).toBe("bad-chat:group-exists");
    expect(
      refusal(spain, record, ana, { factionId: republic, kind: "chat-open-group", members: [republic, north] })
    ).toBe("bad-chat:bad-group");
    expect(
      refusal(spain, record, ana, { factionId: republic, kind: "chat-open-group", members: [republic, north, "ghost"] })
    ).toBe("bad-chat:unknown-side");
  });

  it("mutes a person and hides their words from the muter alone; a computer cannot be muted", () => {
    let record = newGame(spain, ["republic", "north"]);
    record = send(spain, record, ben, {
      channel: "table",
      factionId: north,
      kind: "chat-say",
      text: "you are all wrong"
    });
    expect(messages(viewOf(spain, record, ana).state.chat as ChatState, "table")).toHaveLength(1);
    const muted = send(spain, record, ana, { factionId: republic, kind: "chat-mute", target: north });
    expect(messages(viewOf(spain, muted, ana).state.chat as ChatState, "table")).toEqual([]);
    expect(viewOf(spain, muted, ana).state.chat?.mutes).toEqual([{ author: north, by: republic }]);
    expect(messages(viewOf(spain, muted, ben).state.chat as ChatState, "table")).toHaveLength(1);
    expect(viewOf(spain, muted, ben).state.chat?.mutes).toEqual([]);
    expect(refusal(spain, record, ana, { factionId: republic, kind: "chat-mute", target: south })).toBe(
      "bad-chat:not-a-person"
    );
    expect(refusal(spain, record, ana, { factionId: republic, kind: "chat-mute", target: republic })).toBe(
      "bad-chat:not-a-person"
    );
    const back = send(spain, muted, ana, { factionId: republic, kind: "chat-mute", target: north, undo: true });
    expect(messages(viewOf(spain, back, ana).state.chat as ChatState, "table")).toHaveLength(1);
  });

  it("records a report for the host as ids and a reason, never the text, private to the reporter, for a person's message only", () => {
    let record = newGame(spain, ["republic", "north"]);
    record = send(spain, record, ben, {
      channel: "table",
      factionId: north,
      kind: "chat-say",
      text: "a rude message to report"
    });
    record = send(spain, record, ana, ask("fear"));
    const reported = send(spain, record, ana, {
      channel: "table",
      factionId: republic,
      id: "1",
      kind: "chat-report",
      reason: "abuse"
    });
    expect(chatOf(reported).reports).toEqual([{ by: republic, channel: "table", id: "1", reason: "abuse", turn: 1 }]);
    expect(JSON.stringify(chatOf(reported).reports)).not.toContain("rude");
    expect(viewOf(spain, reported, ben).state.chat?.reports).toEqual([]);
    expect(viewOf(spain, reported, ana).state.chat?.reports).toHaveLength(1);
    // The question and the computer's answer in the pair channel: a computer's words are not reportable.
    const answerId = replies(chatOf(record))[0]?.id ?? "";
    expect(
      refusal(spain, record, ana, {
        channel: pair,
        factionId: republic,
        id: answerId,
        kind: "chat-report",
        reason: "spam"
      })
    ).toBe("bad-chat:message-unknown");
    expect(
      refusal(spain, reported, ana, {
        channel: "table",
        factionId: republic,
        id: "1",
        kind: "chat-report",
        reason: "spam"
      })
    ).toBe("bad-chat:already-reported");
  });
});

describe("the command shapes a player may send", () => {
  const ok = (input: unknown) => parseCommand(input).ok;
  it("parses the five talk commands, drops unknown keys, caps sizes and refuses control characters", () => {
    const base = { factionId: "republic", turnNumber: 1 };
    expect(ok({ ...base, channel: "table", kind: "chat-say", text: "hello\nthere" })).toBe(true);
    expect(ok({ ...base, channel: "table", kind: "chat-say", text: "hello", to: "north" })).toBe(true);
    expect(ok({ ...base, channel: "table", kind: "chat-say", text: "bad\u0007bell" })).toBe(false);
    expect(ok({ ...base, channel: "table", kind: "chat-say", text: "x".repeat(1001) })).toBe(false);
    expect(
      ok({ ...base, channel: "pair:a:b", intent: "attack", kind: "chat-ask", subject: "south", to: "north" })
    ).toBe(true);
    expect(ok({ ...base, channel: "table", intent: "gossip", kind: "chat-ask" })).toBe(false);
    expect(ok({ ...base, kind: "chat-open-group", members: ["republic", "north", "south"] })).toBe(true);
    expect(ok({ ...base, kind: "chat-open-group", members: ["republic"] })).toBe(false);
    expect(ok({ ...base, kind: "chat-mute", target: "north", undo: true })).toBe(true);
    expect(ok({ ...base, channel: "table", id: "3", kind: "chat-report", reason: "spam" })).toBe(true);
    expect(ok({ ...base, channel: "table", id: "3", kind: "chat-report", reason: "boredom" })).toBe(false);
    const parsed = parseCommand({ ...base, channel: "table", kind: "chat-say", playerId: "evil", text: "hi" });
    expect(parsed.ok && "playerId" in parsed.command).toBe(false);
  });
});

describe("the tone of talk", () => {
  it("sways a computer's treaty score by at most 2, whatever is sent, a little each turn and fading", () => {
    let record = fresh();
    const cap = spain.voices?.limits.channelPerSeat ?? 0;
    for (let turn = 0; turn < 3; turn += 1) {
      for (let i = 0; i < cap; i += 1) record = send(spain, record, ana, say("thank you, dear friend, kind and noble"));
      expect(
        swayOf(chatOf(record), spain.voices as never, north, republic, record.state.turnNumber)
      ).toBeLessThanOrEqual(2);
      record = { ...record, state: { ...record.state, turnNumber: record.state.turnNumber + 1 } };
    }
    expect(swayOf(chatOf(record), spain.voices as never, north, republic, 3)).toBeLessThanOrEqual(2);
    expect(swayOf(chatOf(record), spain.voices as never, north, republic, 3)).toBeGreaterThan(0);
  });
});

describe("private tone is in no answer", () => {
  it("moves no number or claim of an answer at the table or in a pair: it sways only the computer's own treaty decisions", () => {
    const warm = (record: ReturnType<typeof fresh>, points: number) => ({
      ...record,
      state: { ...record.state, chat: { ...chatOf(record), tone: [{ from: republic, points, to: north, turn: 1 }] } }
    });
    let firm = 0;
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      for (const trust of [45, 70, 95]) {
        const base = fresh(seed);
        const set = { ...base, state: withTrust(base.state, { "north>republic": trust, "republic>north": trust }) };
        for (const channel of ["table", pair]) {
          for (const intent of ["pact", "take", "why"] as const) {
            const body = (record: ReturnType<typeof fresh>) =>
              JSON.stringify(
                replies(
                  chatOf(
                    send(spain, record, ana, ask(intent, { channel, ...(channel === "table" ? { to: north } : {}) }))
                  ),
                  channel
                )[0]?.body
              );
            const [cold, plain, hot] = [body(warm(set, -1)), body(set), body(warm(set, 1))];
            expect(hot, `${intent} ${channel} at trust ${String(trust)}, seed ${String(seed)}`).toBe(plain);
            expect(cold).toBe(plain);
            if (!/"claim":"(hedge|refuse)"/u.test(plain)) firm += 1;
          }
        }
      }
    }
    // Enough of them were firm answers with a number in them for the comparison to mean something.
    expect(firm).toBeGreaterThan(40);
  });
});

describe("a computer that stated an intention", () => {
  const entropyOf = entropy;
  it("that said it would not attack, truly, and then changes its mind is reported with the line it said, the same line as for a lie", () => {
    let found: ReturnType<typeof fresh> | undefined;
    for (let seed = 1; seed <= 300 && found === undefined; seed += 1) {
      const asked = send(spain, fresh(seed), ana, ask("attack"));
      if ((replies(chatOf(asked))[0]?.body as ReplyBody).claim.startsWith("no-")) found = asked;
    }
    const record = found as NonNullable<typeof found>;
    expect(record, "some entropy has north say it will not attack").toBeDefined();
    expect(chatOf(record).log?.[0]).toMatchObject({ speaker: north, truth: true });
    expect(chatOf(record).lies).toBeUndefined();
    // North then changes its mind and its orders attack the republic: the line is the same as for a lie, and it only says what was said.
    const order = attackOn(spain, record.state, north, republic);
    if (order === undefined) throw new Error("the board has no attack to make");
    const done = applyCommand(
      spain,
      withOrders(record, north, [order]),
      ana,
      {
        factionId: republic,
        kind: "end-turn",
        orders: [],
        revision: record.orders[republic]?.revision ?? 0,
        turnNumber: 1
      },
      0,
      entropyOf()
    );
    if (!done.ok) throw new Error(JSON.stringify(done.refusal));
    const broken = (done.record.turns[0]?.outcomes ?? []).filter((outcome) => outcome.kind === "statement-broken");
    expect(broken).toHaveLength(1);
    expect(broken[0]).toMatchObject({
      audience: [republic, north],
      channel: "pair",
      intent: "attack",
      speaker: north,
      to: republic
    });
  });

  it("is reported after the turn if it did the opposite, with the line it said, only to those who heard it", () => {
    let found: ReturnType<typeof fresh> | undefined;
    for (let seed = 1; seed <= 300 && found === undefined; seed += 1) {
      const base = fresh(seed);
      const order = attackOn(liar, base.state, north, republic);
      if (order === undefined) throw new Error("the board has no attack to make");
      const planned = withOrders(base, north, [order]);
      const asked = send(liar, planned, ana, ask("attack"));
      const claim = (replies(chatOf(asked))[0]?.body as ReplyBody).claim;
      if (claim.startsWith("no-")) found = asked;
    }
    expect(found, "some entropy makes north deny the attack it has ordered").toBeDefined();
    const record = found as NonNullable<typeof found>;
    expect(chatOf(record).lies).toEqual({ north: 1 });
    expect(chatOf(record).log?.[0]).toMatchObject({ speaker: north, truth: false });
    const done = applyCommand(
      liar,
      record,
      ana,
      {
        factionId: republic,
        kind: "end-turn",
        orders: [],
        revision: record.orders[republic]?.revision ?? 0,
        turnNumber: 1
      },
      0,
      entropyOf()
    );
    if (!done.ok) throw new Error(JSON.stringify(done.refusal));
    const outcomes = done.record.turns[0]?.outcomes ?? [];
    const broken = outcomes.filter((outcome) => outcome.kind === "statement-broken");
    expect(broken).toHaveLength(1);
    expect(broken[0]).toMatchObject({
      audience: [republic, north],
      channel: "pair",
      intent: "attack",
      speaker: north,
      stated: 1,
      to: republic
    });
    expect(JSON.stringify(broken)).not.toContain("truth");
    const seenBy = (id: string): number[] => [...(done.record.turns[0]?.seen.byFaction[f(id)] ?? [])];
    const index = outcomes.findIndex((outcome) => outcome.kind === "statement-broken");
    expect(seenBy("republic")).toContain(index);
    expect(seenBy("north")).toContain(index);
    expect(seenBy("south")).not.toContain(index);
    expect(done.record.report?.outcomes.some((outcome) => outcome.kind === "statement-broken")).toBe(true);
    // The judged log is done with; what was said stays on the board for the next turn.
    expect(done.record.state.chat?.log).toBeUndefined();
    expect(done.record.state.chat?.channels[0]?.messages).toHaveLength(2);
    expect(done.record.report?.finalState.chat).toBeUndefined();
  });

  it("is not reported if it did as it said", () => {
    const base = fresh();
    const asked = send(liar, withOrders(base, north, []), ana, ask("attack"));
    const done = applyCommand(
      liar,
      asked,
      ana,
      { factionId: republic, kind: "end-turn", orders: [], revision: 0, turnNumber: 1 },
      0,
      entropyOf()
    );
    if (!done.ok) throw new Error(JSON.stringify(done.refusal));
    expect(done.record.turns[0]?.outcomes.some((outcome) => outcome.kind === "statement-broken")).toBe(false);
  });
});

describe("flooding cannot make a computer contradict itself or lose a statement", () => {
  function lied(): ReturnType<typeof fresh> {
    for (let seed = 1; seed <= 300; seed += 1) {
      const base = fresh(seed);
      const order = attackOn(liar, base.state, north, republic);
      if (order === undefined) throw new Error("the board has no attack to make");
      const asked = send(liar, withOrders(base, north, [order]), ana, ask("attack"));
      if ((replies(chatOf(asked))[0]?.body as ReplyBody).claim.startsWith("no-")) return asked;
    }
    throw new Error("no lie found");
  }
  const filler = (count: number) =>
    Array.from({ length: count }, (_, at) => ({
      channel: "table",
      channelKind: "table" as const,
      claim: "yes" as const,
      intent: "attack" as const,
      message: String(at),
      side: south,
      speaker: south,
      to: north,
      truth: true,
      turn: 1
    }));

  it("asked again after others have filled the log, it gives the same claim and the lie is still judged at the turn's end", () => {
    const record = lied();
    const first = replies(chatOf(record))[0]?.body as ReplyBody;
    const flooded = {
      ...record,
      state: {
        ...record.state,
        chat: {
          ...chatOf(record),
          log: [...(chatOf(record).log ?? []), ...filler(3 * liar.voices.limits.logPerSeat - 2)]
        }
      }
    };
    const again = send(liar, flooded, ana, ask("attack"));
    const second = replies(chatOf(again))[1]?.body as ReplyBody;
    expect(second.claim).toBe(first.claim);
    expect(second.variant).toBe(first.variant);
    expect(second.number).toBe(first.number);
    const done = applyCommand(
      liar,
      again,
      ana,
      { factionId: republic, kind: "end-turn", orders: [], revision: 0, turnNumber: 1 },
      0,
      entropy()
    );
    if (!done.ok) throw new Error(JSON.stringify(done.refusal));
    expect(
      done.record.turns[0]?.outcomes.filter(
        (outcome) => outcome.kind === "statement-broken" && outcome.speaker === north
      )
    ).toHaveLength(1);
  });

  it("with the log full a computer hedges to a new asker rather than state what it could not later judge", () => {
    const record = newGame(spain, ["republic", "south"], 7);
    const full = {
      ...record,
      state: {
        ...record.state,
        chat: {
          channels: [],
          mutes: [],
          reports: [],
          log: filler(3 * (spain.voices?.limits.logPerSeat ?? 0)).map((entry) => ({
            ...entry,
            speaker: north,
            to: south
          }))
        }
      }
    };
    const asked = send(spain, full, ana, ask("attack"));
    expect(["hedge", "refuse"]).toContain((replies(chatOf(asked))[0]?.body as ReplyBody).claim);
    expect(chatOf(asked).log).toHaveLength(3 * (spain.voices?.limits.logPerSeat ?? 0));
  });

  it("said again at the table, the same claim is logged for the table, and the lie is reported to everyone who heard it, as to the pair", () => {
    const record = lied();
    const atTheTable = send(liar, record, ana, {
      channel: "table",
      factionId: republic,
      intent: "attack",
      kind: "chat-ask",
      to: north
    });
    expect(chatOf(atTheTable).log?.map((entry) => entry.channelKind)).toEqual(["pair", "table"]);
    const [first, second] = [
      replies(chatOf(atTheTable), pair)[0]?.body as ReplyBody,
      replies(chatOf(atTheTable), "table")[0]?.body as ReplyBody
    ];
    expect(second.claim).toBe(first.claim);
    const done = applyCommand(
      liar,
      atTheTable,
      ana,
      { factionId: republic, kind: "end-turn", orders: [], revision: 0, turnNumber: 1 },
      0,
      entropy()
    );
    if (!done.ok) throw new Error(JSON.stringify(done.refusal));
    const lines = (done.record.turns[0]?.outcomes ?? []).filter((outcome) => outcome.kind === "statement-broken");
    expect(lines.map((outcome) => (outcome as { channel: string }).channel).sort()).toEqual(["pair", "table"]);
    const seen = (side: string): number =>
      (done.record.turns[0]?.seen.byFaction[f(side)] ?? []).filter(
        (index) => (done.record.turns[0]?.outcomes[index] as { kind: string }).kind === "statement-broken"
      ).length;
    // The south heard only the table's, the republic and the north both.
    expect([seen("south"), seen("republic"), seen("north")]).toEqual([1, 2, 2]);
  });

  it("answers the same question in the same turn the same, whatever has been said in between", () => {
    const base = fresh(5);
    const one = replies(chatOf(send(spain, base, ana, ask("friend"))))[0]?.body;
    let chatty = send(spain, base, ana, say("hello at the start"));
    chatty = send(spain, chatty, ana, {
      channel: "table",
      factionId: republic,
      kind: "chat-say",
      text: "and a word at the table"
    });
    const two = replies(chatOf(send(spain, chatty, ana, ask("friend"))))
      .map((message) => message.body)
      .find((body) => (body as ReplyBody).intent === "friend");
    expect(two).toEqual({ ...(one as object), to: (two as ReplyBody).to });
  });
});

describe("a group that is not yours is no group", () => {
  it("answers a stranger the same whether the group exists or not, for saying, asking and reporting", () => {
    // A group of all three of Spain's sides has no stranger: use a seat outside it, in the scenario of more sides.
    const europe = europeScenario();
    let wide = newGame(europe, ["france", "austria", "russia"]);
    wide = send(europe, wide, ana, {
      factionId: f("france"),
      kind: "chat-open-group",
      members: ["france", "austria", "spain"].map(f)
    });
    const real = chatOf(wide).channels.find((channel) => channel.kind === "group")?.id ?? "";
    for (const command of [
      { factionId: f("russia"), kind: "chat-say" as const, text: "hello" },
      { factionId: f("russia"), intent: "fear" as const, kind: "chat-ask" as const, to: f("france") },
      { factionId: f("russia"), id: "1", kind: "chat-report" as const, reason: "spam" as const }
    ]) {
      const [existing, missing] = [real, "group:0000000000"].map((channel) =>
        refusal(europe, wide, cy, { ...command, channel })
      );
      expect(existing).toBe(missing);
    }
    expect(refusal(europe, wide, cy, { channel: real, factionId: f("russia"), kind: "chat-say", text: "hello" })).toBe(
      "bad-chat:bad-channel"
    );
  });
});

describe("what the later cards need", () => {
  it("refuses a question that names the asker or the computer as the side to attack or join", () => {
    expect(
      refusal(spain, fresh(), ana, {
        channel: pair,
        factionId: republic,
        intent: "join",
        kind: "chat-ask",
        subject: republic
      })
    ).toBe("bad-chat:unknown-side");
    expect(
      refusal(spain, fresh(), ana, {
        channel: pair,
        factionId: republic,
        intent: "join",
        kind: "chat-ask",
        subject: north
      })
    ).toBe("bad-chat:unknown-side");
    expect(
      refusal(spain, fresh(), ana, {
        channel: pair,
        factionId: republic,
        intent: "attack",
        kind: "chat-ask",
        subject: north
      })
    ).toBe("bad-chat:unknown-side");
    expect(
      refusal(spain, fresh(), ana, {
        channel: pair,
        factionId: republic,
        intent: "join",
        kind: "chat-ask",
        subject: south
      })
    ).toBe("accepted");
  });

  it("reads free text that names no side it knows as tone only, and a polite no as kind", () => {
    expect(replies(chatOf(send(spain, fresh(), ana, say("will you attack England?"))))[0]?.body).not.toMatchObject({
      intent: "attack"
    });
    expect(replies(chatOf(send(spain, fresh(), ana, say("will you attack me?"))))[0]?.body).toMatchObject({
      intent: "attack"
    });
    expect(replies(chatOf(send(spain, fresh(), ana, say("No, thank you, my friend"))))[0]?.body).toMatchObject({
      claim: "friendly"
    });
  });

  it("refuses invisible and direction-changing characters in free text, and lets accents and punctuation through", () => {
    const ok = (text: string) =>
      parseCommand({ channel: "table", factionId: "republic", kind: "chat-say", text, turnNumber: 1 }).ok;
    for (const bad of ["a​b", "a‮b", "a⁦b", "a­b", "a﻿b", "a\u0007b", "ab"])
      expect(ok(bad), JSON.stringify(bad)).toBe(false);
    for (const good of ["¿Qué tal, señor? «Sí» — d'accord; 5 % (ok)!", "Zürich, naïve café", "line one\nline two\tend"])
      expect(ok(good), good).toBe(true);
  });

  it("lets the host clear a report, so the reporter may report again", () => {
    let record = newGame(spain, ["republic", "north"]);
    record = send(spain, record, ben, { channel: "table", factionId: north, kind: "chat-say", text: "a rude message" });
    record = send(spain, record, ana, {
      channel: "table",
      factionId: republic,
      id: "1",
      kind: "chat-report",
      reason: "abuse"
    });
    const cleared = applyCommand(
      spain,
      record,
      "host" as never,
      { by: republic, channel: "table", id: "1", kind: "chat-clear-report", turnNumber: 1 },
      0,
      entropy()
    );
    if (!cleared.ok) throw new Error(JSON.stringify(cleared.refusal));
    expect(chatOf(cleared.record).reports).toEqual([]);
    expect(
      parseCommand({ by: "republic", channel: "table", id: "1", kind: "chat-clear-report", turnNumber: 1 }).ok
    ).toBe(false);
    const again = applyCommand(
      spain,
      cleared.record,
      "host" as never,
      { by: republic, channel: "table", id: "1", kind: "chat-clear-report", turnNumber: 1 },
      0,
      entropy()
    );
    expect(again.ok).toBe(false);
  });
});
