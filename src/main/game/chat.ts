import { clearReport, logStatement, mute, openGroup, post, reply, report, roomToState } from "../engine/chat/rules";
import { sha256 } from "../engine/sha256";
import { chatOf, channelNamed, inChannel, withChat } from "../engine/chat/state";
import { withTone } from "../engine/chat/tone";
import type { RandomSource } from "../engine/random";
import { entropyRolls, fromHex } from "../engine/rolls";
import type {
  AskBody,
  ChatRefusal,
  ChatState,
  FactionId,
  Order,
  Scenario,
  StatedIntention,
  VoicesRules
} from "../engine/types";
import { acknowledge, answerQuestion, type Question } from "../ai/chat/answer";
import { understandText } from "../ai/chat/understand";
import { treatyViewFor } from "../ai/diplomacy/facts";
import { checkChatCommand, type ChatCommand } from "./submission";
import type { CommandResult, FactionOrders, GameRecord } from "./types";

/**
 * Talk in the game service. A person's chat command changes only the chat area of the
 * board (and, through the tone ledger, what a computer's close-call treaty score is nudged by); it
 * never touches orders, treaties or any rule of the game. A computer player in the channel answers
 * in the same result, from its own view, with a stream drawn from the turn's planning entropy.
 */

/**
 * The stream of a computer's answer: the computer stream of the turn at an index far above any the
 * computer players use (their orders use 0..n-1, keep-or-break n+i, marks 2n+i, drafts 3n+i, with
 * `n` at most a few dozen), `1_000_000 +` a number made from the inputs the answer's plan really
 * uses. The turn and the computer and the intent always; the subject for the intents about a side
 * (attack, keep, join); the asker only for those that are about the asker's own dealings (a pact,
 * what it would take, why it refused, who is its friend), and NOT for the three that state an
 * intention. So the same question in the same turn gets the same firm answer whatever else is said
 * or dropped, an asker cannot draw again by naming other sides in unrelated questions, and several
 * askers share one underlying draw of a computer's intention (their different trust still moves
 * how candid and how crafty it is with each, so they may get different answers, but not independent ones:
 * asking through many seats does not average a lie out).
 */
export const chatStreamBase = 1_000_000;
const aboutASide: ReadonlySet<string> = new Set(["attack", "keep", "join"]);
const aboutTheAsker: ReadonlySet<string> = new Set(["friend", "pact", "take", "why"]);
export const chatStreamIndex = (
  turn: number,
  computer: FactionId,
  intent: string,
  subject: FactionId,
  asker: FactionId
): number =>
  chatStreamBase +
  Number.parseInt(
    sha256(
      `${String(turn)}|${computer}|${intent}|${aboutASide.has(intent) ? subject : ""}|${aboutTheAsker.has(intent) ? asker : ""}`
    ).slice(0, 7),
    16
  );

const refused = (refusal: ChatRefusal): CommandResult => ({ ok: false, refusal: { code: "bad-chat", refusal } });

const peopleOf = (scenario: Scenario, record: GameRecord): ReadonlySet<FactionId> =>
  new Set(scenario.factions.map((faction) => faction.id).filter((id) => record.seats[id]?.kind === "human"));

/** Who a message is put to: `to`, or the other side of a pair channel; if that is a computer, it will answer. */
function addressee(
  chat: ChatState,
  scenario: Scenario,
  channel: string,
  from: FactionId,
  to: FactionId | undefined
): FactionId | undefined {
  if (to !== undefined) return to;
  const found = channelNamed(
    chat,
    scenario.factions.map((faction) => faction.id),
    channel
  );
  return found?.kind === "pair" ? found.members.find((id) => id !== from) : undefined;
}

interface Speaker {
  readonly orders: readonly Order[];
}

const ownOf = (saved: FactionOrders | undefined): Speaker => ({ orders: saved?.orders ?? [] });

/** The reply a computer gives to one message, applied to the chat. Silent when it has nothing to say or cannot. */
function converse(
  scenario: Scenario,
  rules: VoicesRules,
  record: GameRecord,
  chat: ChatState,
  speaker: FactionId,
  to: FactionId,
  channel: string,
  message: string,
  body: { readonly ask: AskBody } | { readonly text: string }
): ChatState {
  const seat = record.seats[to];
  const channelFound = channelNamed(
    chat,
    scenario.factions.map((faction) => faction.id),
    channel
  );
  if (
    seat?.kind !== "computer" ||
    scenario.ai.diplomacy === undefined ||
    channelFound === undefined ||
    !inChannel(channelFound, to) ||
    to === speaker
  )
    return chat;
  const factions = scenario.factions.map((faction) => faction.id);
  const view = treatyViewFor(scenario, { ...record.state, chat }, to);
  const turn = record.state.turnNumber;
  const rolls = entropyRolls(fromHex(record.planningEntropy));
  const streamFor = (intent: string, subject: FactionId): RandomSource =>
    rolls.computer(turn, chatStreamIndex(turn, to, intent, subject, speaker));
  const audience = channelFound.kind === "table" ? factions : channelFound.members;
  const own = ownOf(record.orders[to]);
  const said = (chat.log ?? []).filter((entry: StatedIntention) => entry.speaker === to);
  const ask = (question: AskBody): ChatState => {
    const questionOf: Question = {
      ask: question,
      asker: speaker,
      audience,
      channel,
      channelKind: channelFound.kind,
      message
    };
    const given = answerQuestion(
      view,
      rules,
      to,
      questionOf,
      own,
      said,
      streamFor(question.intent, question.subject ?? speaker),
      roomToState(chat, rules, speaker)
    );
    const posted = reply(chat, rules, factions, to, channel, given.body, turn);
    if (!posted.ok) return chat;
    return given.statement === undefined
      ? posted.chat
      : logStatement(posted.chat, { ...given.statement, message: posted.id });
  };
  if ("ask" in body) return ask(body.ask);
  const understood = understandText(scenario, rules, body.text, to, speaker);
  // "Would you join us against ...?" with no side named is not a question it can answer: it is tone.
  if (understood.intent !== undefined && !(understood.intent === "join" && understood.subject === undefined))
    return ask({
      intent: understood.intent,
      ...(understood.subject === undefined ? {} : { subject: understood.subject })
    });
  if (understood.tone === "neutral") return chat;
  // A warm or harsh word is acknowledged, once a turn in a channel, and moves the next treaty score a little.
  const toned = withTone(
    chat,
    rules,
    to,
    speaker,
    understood.tone === "friendly" ? rules.tone.step : -rules.tone.step,
    turn
  );
  const already = channelFound.messages.some(
    (candidate) =>
      candidate.author === to &&
      candidate.turn === turn &&
      typeof candidate.body !== "string" &&
      "intent" in candidate.body &&
      candidate.body.intent === "talk"
  );
  if (already) return toned;
  const posted = reply(
    toned,
    rules,
    factions,
    to,
    channel,
    acknowledge(
      view,
      rules,
      to,
      speaker,
      message,
      understood.tone,
      streamFor("talk", speaker),
      channelFound.kind === "table"
    ),
    turn
  );
  return posted.ok ? posted.chat : toned;
}

/** The host takes a report off its list (a host's own command, never a player's). */
export function clearChatReport(record: GameRecord, by: FactionId, channel: string, id: string): CommandResult {
  const cleared = clearReport(chatOf(record.state), by, channel, id);
  return cleared.ok
    ? { ok: true, record: { ...record, state: withChat(record.state, cleared.chat) } }
    : refused(cleared.refusal);
}

/** Applies one talk command for a seat that is the player's own and still planning. */
export function applyChat(scenario: Scenario, record: GameRecord, command: ChatCommand): CommandResult {
  const rules = scenario.voices;
  const people = peopleOf(scenario, record);
  const refusal = checkChatCommand(scenario, command, people);
  if (refusal !== undefined || rules === undefined) return refused(refusal ?? { code: "chat-unavailable" });
  const factions = scenario.factions.map((faction) => faction.id);
  const turn = record.state.turnNumber;
  const chat = chatOf(record.state);
  const done = (next: ChatState): CommandResult => ({
    ok: true,
    record: { ...record, state: withChat(record.state, next) }
  });
  // A group that is not the sender's reads as no group at all, whatever is asked of it: nothing tells whether it exists.
  if ("channel" in command) {
    const named = channelNamed(chat, factions, command.channel);
    if (command.channel.startsWith("group:") && (named === undefined || !inChannel(named, command.factionId)))
      return refused({ code: command.kind === "chat-report" ? "message-unknown" : "bad-channel" });
  }
  switch (command.kind) {
    case "chat-say":
    case "chat-ask": {
      const body =
        command.kind === "chat-say"
          ? command.text
          : {
              intent: command.intent,
              ...(command.subject === undefined ? {} : { subject: command.subject }),
              ...(command.to === undefined ? {} : { to: command.to })
            };
      const found = channelNamed(chat, factions, command.channel);
      const target = addressee(chat, scenario, command.channel, command.factionId, command.to);
      // A question is put to someone in the channel; a free text may be put to no one, and then no computer answers.
      if (command.kind === "chat-ask" && (target === undefined || (found !== undefined && !inChannel(found, target))))
        return refused({ code: "nobody-to-ask" });
      // "Would you join us against ourselves?" and "Will you attack yourself?" are no questions.
      if (
        command.kind === "chat-ask" &&
        command.subject !== undefined &&
        command.intent !== "keep" &&
        (command.subject === command.factionId || command.subject === target)
      )
        return refused({ code: "unknown-side" });
      const posted = post(chat, rules, factions, command.factionId, command.channel, body, turn);
      if (!posted.ok) return refused(posted.refusal);
      // A question to a person gets no automatic answer; it is theirs to answer in words.
      if (target === undefined) return done(posted.chat);
      return done(
        converse(
          scenario,
          rules,
          record,
          posted.chat,
          command.factionId,
          target,
          command.channel,
          posted.id,
          command.kind === "chat-say" ? { text: command.text } : { ask: body as AskBody }
        )
      );
    }
    case "chat-open-group": {
      const made = openGroup(chat, rules, factions, command.factionId, command.members, turn);
      return made.ok ? done(made.chat) : refused(made.refusal);
    }
    case "chat-mute": {
      const made = mute(chat, rules, command.factionId, command.target, command.undo === true);
      return made.ok ? done(made.chat) : refused(made.refusal);
    }
    case "chat-report": {
      const channel = channelNamed(chat, factions, command.channel);
      const author = channel?.messages.find((message) => message.id === command.id)?.author;
      // Only a person's message can be reported: a computer's words are the game's own.
      if (author !== undefined && !people.has(author)) return refused({ code: "message-unknown" });
      const made = report(chat, rules, factions, command.factionId, command.channel, command.id, command.reason, turn);
      return made.ok ? done(made.chat) : refused(made.refusal);
    }
  }
}
