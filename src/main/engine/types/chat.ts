import type { FactionId, TerritoryId } from "../ids";

/**
 * Talk (Milestone 5, phase B2). Codes, numbers and ids only: the engine never stores a sentence a
 * computer said. Talk never changes the game: it moves only the chat area of the state, a
 * computer player's close-call treaty score by at most 2 (`sway`) and what a seat hides from its own screen (mutes).
 */

/** The questions a person may put to a computer player, from the fixed list a screen offers. */
export const chatIntents = ["attack", "pact", "fear", "want", "keep", "why", "friend", "take", "join"] as const;
export type ChatIntent = (typeof chatIntents)[number];

/**
 * What an answer says. Wording is chosen by claim, not by whether it is true: a lie is worded with
 * the lines of the claim it makes, so nothing in a stored message tells a lie from the truth.
 */
export const claimsOf = {
  attack: ["no-pact", "no-trust", "yes", "hedge", "refuse"],
  fear: ["named", "none", "hedge", "refuse"],
  friend: ["named", "none", "hedge", "refuse"],
  join: ["yes", "no-friend", "no-gain", "hedge", "refuse"],
  keep: ["yes", "no", "none", "hedge", "refuse"],
  pact: ["yes", "no-wary", "no-price", "hedge", "refuse"],
  take: ["price", "short", "signs", "hedge", "refuse"],
  want: ["named", "none", "hedge", "refuse"],
  why: ["margin", "wary", "war", "leader", "cap", "other", "none", "hedge", "refuse"]
} as const satisfies Record<ChatIntent, readonly string[]>;

/** The acknowledgements of free text: said at most once a turn to a person who spoke warmly or harshly. */
export const toneClaims = ["friendly", "hostile"] as const;
export type ToneClaim = (typeof toneClaims)[number];
export type AnswerClaim<I extends ChatIntent = ChatIntent> = (typeof claimsOf)[I][number];
export type Claim = AnswerClaim | ToneClaim;
/** Intents whose lines exist: the nine questions, and the acknowledgement of tone. */
export type LineIntent = ChatIntent | "talk";

/** How a computer player stands toward the person it speaks with, from its trust in them. */
export const chatBands = ["hostile", "wary", "neutral", "warm"] as const;
export type ChatBand = (typeof chatBands)[number];

/** Why a person reported a message. */
export const reportReasons = ["abuse", "spam", "threat", "other"] as const;
export type ReportReason = (typeof reportReasons)[number];

/** A question put from the fixed list. */
export interface AskBody {
  readonly intent: ChatIntent;
  /** The side the question is about: who "Will you attack ...?" or "Would you join us against ...?" names. Absent: the asker. */
  readonly subject?: FactionId;
  /** The side asked, when the channel has more than the two. */
  readonly to?: FactionId;
}

/** A computer player's answer as codes: its words are made at display time from the voice's lines. */
export interface ReplyBody {
  readonly band: ChatBand;
  readonly claim: Claim;
  readonly intent: LineIntent;
  /** The number the line carries: a trust, a count of thousands of men, a sum of Funds. */
  readonly number?: number;
  /** The territory a line names. */
  readonly place?: TerritoryId;
  /** The side a line names. */
  readonly side?: FactionId;
  /** The id of the message answered. */
  readonly to: string;
  /** The turn a line names. */
  readonly turn?: number;
  /** Which of the stock lines, as one number: the voice's lines are chosen by it. */
  readonly variant: number;
}

export type ChatMessageKind = "ask" | "reply" | "say";

export interface ChatMessage {
  /** Free text from a person (a string, never read for meaning by the engine), a question, or a computer's answer. */
  readonly author: FactionId;
  readonly body: AskBody | ReplyBody | string;
  /** A number within its channel, rising by one for each message ever posted there, so ids leak nothing of other channels. */
  readonly id: string;
  readonly kind: ChatMessageKind;
  readonly turn: number;
}

/** A message with its channel, as a screen reads it. */
export type ChatMessageIn = ChatMessage & { readonly channel: string };

export type ChatChannelKind = "group" | "pair" | "table";

export interface ChatChannel {
  readonly id: string;
  readonly kind: ChatChannelKind;
  /** Fixed when the channel is made. The table has none: every side is in it. */
  readonly members: readonly FactionId[];
  readonly messages: readonly ChatMessage[];
  /** The number the next message takes. */
  readonly next: number;
  /** Who started a pair channel, and the turn a group was opened (private to the record: a view does not carry it). */
  readonly opened?: number;
  /** Who opened a pair or a group (private to the record: a view does not carry it). */
  readonly opener?: FactionId;
}

/** What a computer stated about its intention, kept on its side. `truth` is private: no view carries it. */
export interface StatedIntention {
  /**
   * Who heard it, fixed when it was said and never widened: a group's members, absent for a pair
   * (the speaker and `to`) and for the table (everyone).
   */
  readonly audience?: readonly FactionId[];
  readonly channel: string;
  /** The kind of channel it was said in. */
  readonly channelKind: ChatChannelKind;
  readonly claim: Claim;
  readonly intent: ChatIntent;
  readonly message: string;
  /** The side the statement is about: who it will not attack, who it will keep its word to. */
  readonly side: FactionId;
  readonly speaker: FactionId;
  /** Who asked. */
  readonly to: FactionId;
  readonly truth: boolean;
  readonly turn: number;
}

export interface ChatReport {
  readonly by: FactionId;
  readonly channel: string;
  /** The message's id in its channel. */
  readonly id: string;
  readonly reason: ReportReason;
  readonly turn: number;
}

export interface ChatMute {
  readonly author: FactionId;
  readonly by: FactionId;
}

/** One opening of a pair or a group channel by a seat, on a turn. */
export interface ChatOpening {
  readonly by: FactionId;
  readonly group: boolean;
  readonly turn: number;
}

/** The tone of what `from` said to `to` in a turn, in points (bounded per turn by the scenario). */
export interface ToneEntry {
  readonly from: FactionId;
  readonly points: number;
  readonly to: FactionId;
  readonly turn: number;
}

/** Counts of a turn's commands, to hold seats to their caps. */
export interface ChatActs {
  readonly channels: Readonly<Record<string, number>>;
  readonly groups: Readonly<Record<string, number>>;
  readonly reports: Readonly<Record<string, number>>;
  readonly said: Readonly<Record<string, number>>;
  /** Messages each seat has sent to the table this turn. */
  readonly tabled?: Readonly<Record<string, number>>;
  readonly turn: number;
}

/**
 * The chat area of a game state. Private by default: a seat's view (`engine/chat/view.ts`) holds
 * only the channels it is in, its own mutes and reports. `log`, `lies`, `tone` and `acts` never leave the record.
 */
export interface ChatState {
  readonly acts?: ChatActs;
  readonly channels: readonly ChatChannel[];
  /** Lies each computer has told, in all. Private. */
  readonly lies?: Readonly<Record<string, number>>;
  /** Stated intentions of the computers, awaiting the turn's results. Private. */
  readonly log?: readonly StatedIntention[];
  readonly mutes: readonly ChatMute[];
  /** The pairs and groups each seat opened lately, to count its openings over a window. Private. */
  readonly opens?: readonly ChatOpening[];
  readonly reports: readonly ChatReport[];
  readonly tone?: readonly ToneEntry[];
}

/** Why a chat command was refused. Codes only; `presentation/chatWords.ts` words them. */
export const chatRefusalCodes = [
  "already-reported",
  "bad-channel",
  "bad-group",
  "chat-unavailable",
  "empty-text",
  "group-exists",
  "message-unknown",
  "not-a-member",
  "not-a-person",
  "nobody-to-ask",
  "too-long",
  "too-many-channels",
  "too-many-groups",
  "too-many-messages",
  "too-many-mutes",
  "too-many-reports",
  "channel-busy",
  "unknown-side"
] as const;
export type ChatRefusalCode = (typeof chatRefusalCodes)[number];
export interface ChatRefusal {
  readonly code: ChatRefusalCode;
}

/** A computer player's statement that did not hold, for the report: "France told Spain it would not attack Austria." */
export interface StatementBrokenOutcome {
  /** Who heard it: the asker in a private channel, everyone at the table, the members of a group. */
  readonly audience: readonly FactionId[];
  readonly channel: "group" | "pair" | "table";
  readonly claim: Claim;
  readonly intent: ChatIntent;
  readonly kind: "statement-broken";
  readonly side?: FactionId;
  readonly speaker: FactionId;
  /** The turn it was said. */
  readonly stated: number;
  /** The one who asked. */
  readonly to: FactionId;
}

/** Stock lines by intent and claim, each a list of variants. `any` holds the lines every intent falls back on (a hedge, a refusal). */
export type LinesTable = Readonly<Partial<Record<LineIntent | "any", Readonly<Partial<Record<string, readonly string[]>>>>>>;

/**
 * One way of speaking. A line is made of a lead for the trust band, a stock line for the claim
 * (the voice's own if it has one, else the common one) and sometimes a tail; the variant number
 * a message carries picks all three.
 */
export interface Voice {
  readonly leads: Readonly<Record<ChatBand, readonly string[]>>;
  readonly lines?: LinesTable;
  readonly name: string;
  /** What the voice sounds like, for whoever writes more lines. Not shown in play. */
  readonly character: string;
  /** The leads used at the table instead, for a band that has them: nothing said in confidence before everyone. */
  readonly tableLeads?: Readonly<Partial<Record<ChatBand, readonly string[]>>>;
  readonly tails: readonly string[];
}

/** The scenario's `voices` block: who speaks with which voice, what they may say, and how many words a person may send. */
export interface VoicesRules {
  /** The voice each faction speaks with. */
  readonly assign: Readonly<Record<FactionId, string>>;
  /** Trust below `hostile` is hostile, below `wary` wary, below `neutral` neutral, else warm. */
  readonly bands: { readonly hostile: number; readonly neutral: number; readonly wary: number };
  readonly choice: {
    /** Of the answers a not wholly frank computer would not give a hostile asker, the share it refuses outright. */
    readonly refuseShare: number;
    /** How much more rarely it states a falsehood where it has nothing to hide (a bluff). */
    readonly bluffShare: number;
    /** A persona with deception below this never states a falsehood. */
    readonly lieFrom: number;
    /**
     * Whether a computer may state a falsehood at all. OFF in both shipped scenarios: a firm answer is true. The lie machinery stays, and its adversary tests
     * (`secrets.test.ts`) run on a fixture world with this on, as the gate a later design of lies must pass before the data turns it on.
     */
    readonly lies: boolean;
  };
  /** Words in a free text message that make a question, and how sure the match must be. */
  readonly keywordConfidence: number;
  readonly limits: {
    /** Messages one seat may send to one channel in a turn. The cap is the seat's own, so no coalition of fewer than all the seats can use up a channel's turn. */
    readonly channelPerSeat: number;
    readonly groupMax: number;
    readonly groupMin: number;
    readonly groupsPerTurn: number;
    /** New group channels one seat may open in `windowTurns` turns (its openings count, not the channels still alive: nothing another seat does lowers it). */
    readonly groupsPerWindow: number;
    /** Turns a message is kept without a reply to it, a report or a new word in its channel; older ones go, in every channel alike. */
    readonly keepTurns: number;
    /** Statements a computer may log for one asker in a turn, and the log holds that many for every side in the game: so no coalition short of all the seats fills it. When it is full a computer hedges rather than state what it could not judge. */
    readonly logPerSeat: number;
    readonly maxMutes: number;
    /** New pair and group channels one seat may open in `windowTurns` turns. Only its own openings count. */
    readonly openPerWindow: number;
    /** The turns a seat's openings are counted over. */
    readonly windowTurns: number;
    /** A pair or a group is dropped this many turns after it was opened, whoever is speaking in it: so the channels a seat has open are bounded by its openings. */
    readonly channelTurns: number;
    /** Reports one seat may have waiting for the host. */
    readonly reportsPerSeat: number;
    readonly reportsPerTurn: number;
    /** How many of its own messages each author keeps in a group, a pair and at the table: retention is by author, so nobody's words push another's off. */
    readonly ringGroup: number;
    readonly ringPair: number;
    readonly ringTable: number;
    readonly saidPerTurn: number;
    readonly tablePerTurn: number;
    readonly textMax: number;
    /** Tone records kept for one speaker (its oldest go first). Nobody's tone evicts another speaker's. */
    readonly tonePerSeat: number;
  };
  readonly lines: LinesTable;
  /** Each side's name as it reads in a sentence ("the Papal States"); the scenario's formal name is for lists. */
  readonly names: Readonly<Record<FactionId, string>>;
  /** What a free text is read against: a small table of phrases and words, and the words of a kind or a harsh tone. */
  readonly understand: {
    readonly friendly: readonly string[];
    readonly hostile: readonly string[];
    readonly keywords: Readonly<Record<ChatIntent, { readonly strong: readonly string[]; readonly weak: readonly string[] }>>;
    readonly negations: readonly string[];
    /** Words by which a speaker means themselves or their own side ("me", "us"). */
    readonly self: readonly string[];
  };
  /** Tone moves a treaty score by at most `perTurn` for each of the turns in `fade`, weighted by it. */
  readonly tone: { readonly fade: readonly number[]; readonly perTurn: number; readonly step: number };
  readonly voices: Readonly<Record<string, Voice>>;
}
