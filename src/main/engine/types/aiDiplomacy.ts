import type { FactionId, TerritoryId } from "../ids";
import type { Clause, DraftBody } from "./diplomacy";

/**
 * The words of the computer player's diplomacy, as codes and numbers. `presentation/aiDiplomacy.ts`
 * words them for the screens; nothing here is a sentence.
 */

/** Why a treaty scored what it did: each line is one reason and its signed share of the score, in Funds. */
export const reasonCodes = [
  "clause",
  "want",
  "promise-trust",
  "breach-risk",
  "veto-wary",
  "veto-gift-cap",
  "veto-pact",
  "veto-keep",
  "veto-poor",
  "private",
  "veto-victory",
  "veto-duty",
  "war",
  "leader-gain",
  "leader-cold",
  "leader-aimed",
  "patron",
  "margin",
  "talk",
  "war-avoided",
  "bluff-called",
  "repeat-demand",
  "repeat-refuse"
] as const;
export type ReasonCode = (typeof reasonCodes)[number];

export interface Reason {
  /** Signed, in Funds, to two places; the reasons of a score add up to it. */
  readonly amount: number;
  /** The position of the clause in the draft, for the lines about one clause. */
  readonly clause?: number;
  readonly code: ReasonCode;
  /** The kind of clause the line is about. */
  readonly kind?: Clause["type"];
  readonly place?: TerritoryId;
  /** Rests on what only the computer knows (a secret pact, its own secret treaties): never shown to anyone else as itself. */
  readonly private?: true;
  /** The other side the line is about: whose promise is doubted, who leads. */
  readonly side?: FactionId;
}

export interface Score {
  readonly reasons: readonly Reason[];
  /** The sum of the reasons. At or above the close-call band it signs; at or below its negative it refuses. */
  readonly score: number;
}

/** What a computer does with a score: sign, refuse, or (within the close-call band) let the seeded stream decide. */
export type Verdict = "close" | "refuse" | "sign";

/** One structured change to a draft that would make a computer party sign it, which a screen can apply. */
export type Edit =
  | { readonly clause: Clause; readonly kind: "add" }
  | { readonly clause: Clause; readonly index: number; readonly kind: "raise" }
  | { readonly index: number; readonly kind: "drop" }
  | { readonly kind: "lifetime"; readonly lifetime: number };

export const suggestionCodes = [
  "add-payment",
  "raise-payment",
  "drop-clause",
  "longer",
  "shorter",
  "add-promise",
  "add-trade",
  "add-books"
] as const;
export type SuggestionCode = (typeof suggestionCodes)[number];

export interface Suggestion {
  readonly body: DraftBody;
  readonly code: SuggestionCode;
  readonly edit: Edit;
  /** The score the draft would have with the edit. */
  readonly score: number;
}

/** A reason record kept on the computer's side: what it decided about an agreement and the numbers. */
export type RecordKind = "kept" | "broke" | "noticed";

export interface ReasonRecord {
  /** The trust cost it counted, in Funds. */
  readonly cost: number;
  /** What breaking would have gained, in Funds. */
  readonly gain: number;
  readonly kind: RecordKind;
  /** The agreement (pact or treaty id) the decision was about. */
  readonly ref: string;
  /** The score of staying in the agreement, in Funds. */
  readonly stay: number;
  /** The sides it would wrong (or did). */
  readonly against: readonly FactionId[];
  readonly turn: number;
  readonly place?: TerritoryId;
  /** The breach kind, for a break. */
  readonly breach?: string;
}
