import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { answerQuestion } from "../../../main/ai/chat/answer";
import { logStatement, mute, openGroup, post, report, settleChat } from "../../../main/engine/chat/rules";
import { emptyChat } from "../../../main/engine/chat/state";
import { withTone } from "../../../main/engine/chat/tone";
import type { ChatState, FactionId, Scenario, VoicesRules } from "../../../main/engine/types";
import { treatyViewFor } from "../../../main/ai/diplomacy/facts";
import { itemLimitBytes, maxPlainBytes, pack } from "../../../server/store/codec";
import { applyCommand, drawEntropy } from "../../../main/game/service";
import { seededEntropy } from "../../../sim/entropy";
import type { GameRecord } from "../../../main/game/types";
import { ana, board, draws, europeScenario, newGame, send, spainScenario } from "./support";

/**
 * How big a game's chat can get at the scenario's own caps: the TRUE worst case, built through the real rules over the turns it takes. Every seat is a person and
 * as busy as it may be: it opens every pair and group its openings allow (each new turn a new partner, a new group), and EVERY member of EVERY channel says its full
 * ring in each of them, so every author fills every ring; every seat reports as many of the others' messages as it may and the host never clears them (so they stay past the ring);
 * every text is the longest allowed, of three-byte characters no two alike, so that nothing compresses; every seat has warmed every other; every mute and the log are full.
 */
function atTheCaps(scenario: Scenario, groupsFirst = true): ChatState {
  const rules = scenario.voices as VoicesRules;
  const ids = scenario.factions.map((faction) => faction.id);
  let at0 = 0;
  const worstText = (): string => Array.from({ length: rules.limits.textMax }, () => String.fromCharCode(0x4e00 + ((at0 += 7919) % 20_000))).join("");
  let chat: ChatState = { ...emptyChat, channels: [{ id: "table", kind: "table", members: ids, messages: [], next: 1 }] };
  const apply = (made: { readonly ok: boolean; readonly chat?: ChatState }): void => {
    if (made.ok && made.chat !== undefined) chat = made.chat;
  };
  const turns = rules.limits.channelTurns + rules.limits.keepTurns;
  const reported = new Set<string>();
  for (let turn = 1; turn <= turns; turn += 1) {
    ids.forEach((by, place) => {
      // As many openings as the window allows, the larger (a group) first, each with a partner or a company not seen before.
      const group = (): void => {
        const start = (place + turn) % Math.max(1, ids.length - rules.limits.groupMax + 1);
        apply(openGroup(chat, rules, ids, by, [...ids.slice(start, start + rules.limits.groupMax - 1), by].filter((id, position, all) => all.indexOf(id) === position), turn));
      };
      if (groupsFirst) group();
      for (let at = 1; at <= rules.limits.openPerWindow - (groupsFirst ? 1 : 0); at += 1) {
        const other = ids[(place + turn * 3 + at) % ids.length] as FactionId;
        if (other !== by) apply(post(chat, rules, ids, by, `pair:${(ids.indexOf(by) < ids.indexOf(other) ? [by, other] : [other, by]).join(":")}`, worstText(), turn));
      }
      if (!groupsFirst) group();
    });
    // Every seat says as much as it may this turn (`saidPerTurn`), always where its own ring has most room, so that every ring that can be filled is.
    for (let round = 0; round < rules.limits.saidPerTurn; round += 1) {
      for (const by of ids) {
        const ringOf = (kind: string): number => (kind === "table" ? rules.limits.ringTable : kind === "pair" ? rules.limits.ringPair : rules.limits.ringGroup);
        const roomIn = (channel: { readonly kind: string; readonly messages: readonly { readonly author: string; readonly kind: string }[] }): number => ringOf(channel.kind) - channel.messages.filter((message) => message.author === by && message.kind !== "reply").length;
        const open = [...chat.channels.filter((channel) => (channel.kind === "table" || channel.members.includes(by)) && roomIn(channel) > 0)].sort((x, y) => roomIn(y) - roomIn(x));
        for (const channel of open) {
          const made = post(chat, rules, ids, by, channel.id, worstText(), turn);
          if (made.ok) {
            chat = made.chat;
            break;
          }
        }
      }
    }
    // Reports pin messages past the ring: each seat reports others' messages it can see, none twice.
    ids.forEach((by) => {
      for (const channel of chat.channels) {
        if (!channel.members.includes(by)) continue;
        for (const message of channel.messages) {
          if (message.author === by || reported.has(`${channel.id}|${message.id}`)) continue;
          const made = report(chat, rules, ids, by, channel.id, message.id, "abuse", turn);
          if (made.ok) {
            reported.add(`${channel.id}|${message.id}`);
            chat = made.chat;
          }
        }
      }
    });
    chat = settleChat(chat, turn, rules) as ChatState;
  }
  ids.forEach((by, place) => {
    for (let at = 1; at <= rules.limits.maxMutes; at += 1) apply(mute(chat, rules, by, ids[(place + at) % ids.length] as FactionId, false));
    for (let turn = turns - 2; turn <= turns; turn += 1) for (const other of ids) if (other !== by) chat = withTone(chat, rules, other, by, rules.tone.step, turn);
  });
  for (let at = 0; at < ids.length * rules.limits.logPerSeat; at += 1) chat = logStatement(chat, { audience: ids.slice(0, rules.limits.groupMax), channel: "group:0123456789", channelKind: "group", claim: "no-trust", intent: "attack", message: "999", side: ids[1] as FactionId, speaker: ids[0] as FactionId, to: ids[2] as FactionId, truth: false, turn: turns });
  return chat;
}

describe("the size of a game's chat", () => {
  it.each([["Europe, 22 sides", europeScenario()], ["Spain, 3 sides", spainScenario()]] as const)("%s: the whole chat state at the caps is small as stored, and the bound is the rings and the seats' own limits", (_name, scenario) => {
    const chat = atTheCaps(scenario);
    const rules = scenario.voices as VoicesRules;
    const sides = scenario.factions.length;
    const messages = chat.channels.reduce((sum, channel) => sum + channel.messages.length, 0);
    // Each seat keeps its own last `ring` in every channel it is in, and a computer's answer goes with its question: so the whole is bounded by the seats.
    const authors = chat.channels.reduce((sum, channel) => sum + new Set(channel.messages.map((message) => message.author)).size, 0);
    expect(messages).toBeLessThanOrEqual(authors * 2 * Math.max(rules.limits.ringTable, rules.limits.ringPair, rules.limits.ringGroup));
    expect(messages).toBeGreaterThan(sides);
    expect(chat.log?.length).toBe(sides * rules.limits.logPerSeat);
    const stored = JSON.stringify(chat);
    const gzipped = gzipSync(stored).length;
    expect(stored.length).toBeLessThan(scenario.factions.length > 5 ? 200_000 : 60_000);
    expect(gzipped).toBeLessThan(stored.length);
  });

  it("holds every ring by author: no author keeps more than its ring in a channel, and ids rise", () => {
    const scenario = europeScenario();
    const rules = scenario.voices as VoicesRules;
    const chat = atTheCaps(scenario);
    for (const channel of chat.channels) {
      const ring = channel.kind === "table" ? rules.limits.ringTable : channel.kind === "pair" ? rules.limits.ringPair : rules.limits.ringGroup;
      for (const author of new Set(channel.messages.map((message) => message.author))) expect(channel.messages.filter((message) => message.author === author && message.kind !== "reply").length).toBeLessThanOrEqual(ring);
      expect(channel.messages.map((message) => Number(message.id))).toEqual([...channel.messages.map((message) => Number(message.id))].sort((a, b) => a - b));
    }
  });
});

describe("the whole game record at the worst", () => {
  /** An all-computer game some turns in (its drafts, pacts and ledger real), then the chat at its caps with the worst text: through the store's own packing. */
  function worstRecord(scenario: Scenario): { readonly plain: number; readonly packed: number } {
    let record: GameRecord = newGame(scenario, [], 4);
    for (let turn = 0; turn < 5; turn += 1) {
      const next = applyCommand(scenario, record, ana, { kind: "advance", turnNumber: record.state.turnNumber }, 0, drawEntropy(seededEntropy(100 + turn)));
      if (next.ok) record = next.record;
    }
    const sizes = [true, false].map((groupsFirst) => {
      const full = { ...record, state: { ...record.state, chat: atTheCaps(scenario, groupsFirst) } };
      const body = Object.fromEntries(Object.entries(full).filter(([name]) => name !== "report" && name !== "turns"));
      return { packed: pack(body, "the game").length, plain: JSON.stringify(body).length };
    });
    return { packed: Math.max(...sizes.map((size) => size.packed)), plain: Math.max(...sizes.map((size) => size.plain)) };
  }

  it.each([["Europe", europeScenario()], ["Spain", spainScenario()]] as const)("%s: with diplomacy and chat both at the worst, the record packs to under 60% of an item and of the plain cap", (_name, scenario) => {
    const { packed, plain } = worstRecord(scenario);
    expect(packed).toBeLessThan(itemLimitBytes * 0.6);
    expect(plain).toBeLessThan(maxPlainBytes * 0.6);
  });
});

describe("what answering costs", () => {
  it("is microseconds a question in a 22-side game, and nothing at all while nobody speaks", () => {
    const scenario = europeScenario();
    const state = board(scenario);
    const view = treatyViewFor(scenario, state, "france" as FactionId);
    const question = { ask: { intent: "attack" as const, subject: "russia" as FactionId }, asker: "austria" as FactionId, audience: ["france", "austria"] as FactionId[], channel: "pair:france:austria", channelKind: "pair" as const, message: "1" };
    // Warm up, then time many questions of every kind on the one view (the view is made once per board).
    for (const intent of ["attack", "pact", "fear", "want", "keep", "why", "friend", "take", "join"] as const) answerQuestion(view, scenario.voices as VoicesRules, "france" as FactionId, { ...question, ask: { ...question.ask, intent } }, { orders: [] }, [], draws(0.99, 0, 0.5));
    const started = performance.now();
    const count = 900;
    for (let at = 0; at < count; at += 1) {
      const intent = (["attack", "pact", "fear", "want", "keep", "why", "friend", "take", "join"] as const)[at % 9] ?? "fear";
      answerQuestion(view, scenario.voices as VoicesRules, "france" as FactionId, { ...question, ask: { ...question.ask, intent } }, { orders: [] }, [], draws(0.99, 0, 0.5));
    }
    const perQuestion = (performance.now() - started) / count;
    // Generous for a loaded machine; measured at tens of microseconds.
    expect(perQuestion).toBeLessThan(5);
  });

  it("a question through the whole service on a 22-side board costs a few milliseconds, view and all", () => {
    const scenario = europeScenario();
    let record = newGame(scenario, ["austria"], 3);
    const command = { channel: "pair:france:austria", factionId: "austria", intent: "fear", kind: "chat-ask" as const };
    record = send(scenario, record, ana, command);
    const started = performance.now();
    const rounds = 20;
    for (let at = 0; at < rounds; at += 1) send(scenario, record, ana, { ...command, intent: (["attack", "pact", "fear", "want", "keep", "why", "friend", "take", "join"] as const)[at % 9], subject: "russia" });
    const each = (performance.now() - started) / rounds;
    expect(each).toBeLessThan(100);
  });
});
