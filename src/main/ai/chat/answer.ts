import type { RandomSource } from "../../engine/random";
import type {
  AskBody,
  ChatBand,
  ChatChannelKind,
  ChatIntent,
  Claim,
  FactionId,
  LineIntent,
  ReplyBody,
  StatedIntention,
  ToneClaim,
  VoicesRules
} from "../../engine/types";
import { motivesOf, trustIn, type TreatyView } from "../diplomacy/facts";
import { channelViewOf } from "./channelView";
import { choose } from "./choose";
import { planAnswer, type Own, type Plan, type Statement } from "./plan";
import { bandOf, lineCount, voiceOf } from "../../engine/chat/lines";

/**
 * A computer player's answer to a question, as codes. The question is asked from the fixed list;
 * the answer is a claim, its numbers, the band the speaker stands in and the number of the stock
 * line. Pure: the same view, question, own knowledge and stream give the same answer.
 *
 * Every statement about an intention is returned with the record to keep (`StatedIntention`): the
 * truth flag is in that record alone, never in the reply.
 */

export interface Question {
  readonly asker: FactionId;
  readonly ask: AskBody;
  /** Who may read the answer: the channel's members, or every side at the table. Fixed with the statement, never widened. */
  readonly audience: readonly FactionId[];
  /** The channel the answer goes to. */
  readonly channel: string;
  readonly channelKind: ChatChannelKind;
  /** The id of the message asked. */
  readonly message: string;
}

export interface Given {
  readonly body: ReplyBody;
  /** Present for a statement of intention that the engine will judge after the turn. */
  readonly statement?: StatedIntention;
}

/** The questions about an intention: logged whenever answered firmly, and not answered firmly once the asker has spent its share of the log. */
const intentions: ReadonlySet<ChatIntent> = new Set(["attack", "join", "keep"]);

export { bandOf };

const bodyOf = (
  question: Question,
  intent: LineIntent,
  band: ChatBand,
  statement: Statement,
  variant: number
): ReplyBody => ({
  band,
  claim: statement.claim,
  intent,
  ...(statement.number === undefined ? {} : { number: statement.number }),
  ...(statement.place === undefined ? {} : { place: statement.place }),
  ...(statement.side === undefined ? {} : { side: statement.side }),
  to: question.message,
  ...(statement.turn === undefined ? {} : { turn: statement.turn }),
  variant
});

/** What it already told this asker about the same thing this turn, in any channel: it does not contradict itself. */
function earlier(
  said: readonly StatedIntention[],
  self: FactionId,
  question: Question,
  subject: FactionId,
  turn: number
): StatedIntention | undefined {
  return said.find(
    (entry) =>
      entry.speaker === self &&
      entry.turn === turn &&
      entry.to === question.asker &&
      entry.intent === question.ask.intent &&
      entry.side === subject
  );
}

/**
 * The answer of `self` to `question`. It plans from the channel's view of its own (`channelView.ts`)
 * and nothing else: a secret agreement or a private draft is not in what it reads. `said` is its own
 * log of statements, `own` its orders (read only for the intentions). Tone moves nothing here: it sways only
 * the computer's own treaty decisions (`computerMark`), never a number or a claim in an answer.
 *
 * The three questions about an intention (attack, keep, join) are logged EVERY time they are
 * answered firmly, truth or lie alike, so how fast an asker spends its share of the log says nothing
 * of whether it was lied to; and once the share is spent every answer to that asker for those three
 * is a hedge, truths and lies alike.
 */
export function answerQuestion(
  computer: TreatyView,
  rules: VoicesRules,
  self: FactionId,
  question: Question,
  own: Own,
  said: readonly StatedIntention[],
  random: RandomSource,
  room = true
): Given {
  const view = channelViewOf(computer, question.audience, question.channelKind);
  const turn = view.state.turnNumber;
  const trust = trustIn(view, self, question.asker);
  const band = bandOf(rules, trust);
  // Four draws in all, always: three for the choice, then the one a lie's numbers are drawn from.
  const motives = motivesOf(view.scenario, self);
  const firstThree = [random(), random(), random()];
  const spread = random();
  const plan: Plan = planAnswer(view, self, question.asker, question.ask, own, { spread });
  let place = 0;
  const chosen = choose(
    rules,
    motives,
    plan,
    band,
    trust,
    trustIn(view, question.asker, self),
    () => firstThree[place++] as number
  );
  const voice = voiceOf(rules, self);
  const atTheTable = question.channelKind === "table";
  const variantOf = (intent: LineIntent, claim: Claim): number =>
    Math.min(
      lineCount(rules, voice, intent, claim, band, atTheTable) - 1,
      Math.floor(chosen.variant * lineCount(rules, voice, intent, claim, band, atTheTable))
    );
  const { intent } = question.ask;
  const plain = (claim: "hedge" | "refuse"): Given => ({
    body: bodyOf(question, intent, band, { claim, side: question.asker }, variantOf(intent, claim))
  });
  if (chosen.choice === "refuse") return plain("refuse");
  if (intentions.has(intent) && !room) return plain("hedge");
  // Repeating a question gets the same claim as before: it does not contradict itself, and its lie stays one lie.
  const subject = question.ask.subject ?? question.asker;
  const before = earlier(said, self, question, subject, turn);
  const here = said.some(
    (entry) =>
      entry.speaker === self &&
      entry.turn === turn &&
      entry.to === question.asker &&
      entry.intent === question.ask.intent &&
      entry.side === subject &&
      entry.channel === question.channel
  );
  const options = [plan.truth, ...(plan.falsehood === undefined ? [] : [plan.falsehood])];
  const repeated = before === undefined ? undefined : options.find((option) => option.claim === before.claim);
  if (chosen.choice === "hedge" && repeated === undefined) return plain("hedge");
  const stated: Statement =
    repeated ?? (chosen.choice === "lie" && plan.falsehood !== undefined ? plan.falsehood : plan.truth);
  const body = bodyOf(question, intent, band, stated, variantOf(intent, stated.claim));
  // Said again in the same channel it is the same statement; said in another channel it is a statement to that audience, and is logged for it.
  if (!intentions.has(intent) || here) return { body };
  return {
    body,
    statement: {
      ...(question.channelKind === "group" ? { audience: question.audience } : {}),
      channel: question.channel,
      channelKind: question.channelKind,
      claim: stated.claim,
      intent,
      message: question.message,
      side: stated.side as FactionId,
      speaker: self,
      to: question.asker,
      truth: stated === plan.truth,
      turn
    }
  };
}

/** A short acknowledgement of a tone, from the computer toward the speaker. */
export function acknowledge(
  view: TreatyView,
  rules: VoicesRules,
  self: FactionId,
  speaker: FactionId,
  message: string,
  tone: ToneClaim,
  random: RandomSource,
  atTheTable = false
): ReplyBody {
  const band = bandOf(rules, trustIn(view, self, speaker));
  const count = lineCount(rules, voiceOf(rules, self), "talk", tone, band, atTheTable);
  return {
    band,
    claim: tone,
    intent: "talk",
    side: speaker,
    to: message,
    variant: Math.min(count - 1, Math.floor(random() * count))
  };
}
