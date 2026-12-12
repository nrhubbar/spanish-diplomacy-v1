import type { FactionId, ResourceId } from "../../ids";
import type { Breach, Clause, Mark, PactType } from "../diplomacy";
import type { DiplomacyRefusal } from "../refusals";
import type { StatementBrokenOutcome } from "../chat";
import type { Crisis } from "./battle";

/** Treaty outcomes. Codes and ids only; `presentation` words them. */

/** Why a draft did not become a treaty. */
export type TreatyFailure =
  | { readonly code: "not-signed" }
  | { readonly code: "too-many-treaties"; readonly factionId: FactionId }
  | { readonly code: "payment-short" }
  | { readonly code: "gift-cap" }
  | { readonly code: "no-longer-valid"; readonly refusal: DiplomacyRefusal };

/** A draft every party signed: a treaty in force. Its parties read all of it. */
export interface TreatySignedOutcome {
  readonly clauses: readonly Clause[];
  readonly endTurn: number;
  readonly kind: "treaty-signed";
  readonly parties: readonly FactionId[];
  readonly treatyId: string;
}

/** The public face of a signed treaty, for the factions that are not parties: public clauses only. */
export interface TreatyAnnouncedOutcome {
  readonly clauses: readonly Clause[];
  readonly endTurn: number;
  readonly kind: "treaty-announced";
  readonly parties: readonly FactionId[];
  readonly treatyId: string;
}

/** A draft that failed, with every party's mark. Only its parties see it. */
export interface TreatyFailedOutcome {
  readonly draftId: string;
  readonly kind: "treaty-failed";
  readonly marks: Readonly<Partial<Record<FactionId, Mark | "unmarked">>>;
  readonly parties: readonly FactionId[];
  readonly reason: TreatyFailure;
}

/** A payment a treaty made: a transfer, a subsidy, a trade agreement's gain or a paid-on-delivery request's release. */
export interface TreatyPaymentOutcome {
  readonly amount: number;
  readonly cause: "act-for-me" | "subsidy" | "trade-agreement" | "transfer";
  /** Absent for a trade agreement's gain, which comes from nobody. */
  readonly from?: FactionId;
  readonly kind: "treaty-payment";
  readonly resourceId: ResourceId;
  readonly to: FactionId;
  readonly treatyId: string;
}

/** A subsidy that could not be paid in full. The promise is broken; the next card reads this. */
export interface TreatyPaymentMissedOutcome {
  readonly amount: number;
  readonly from: FactionId;
  readonly kind: "treaty-payment-missed";
  readonly resourceId: ResourceId;
  readonly to: FactionId;
  readonly treatyId: string;
}

/** A tradeable item passed by treaty. */
export interface TreatyItemOutcome {
  readonly from: FactionId;
  readonly itemId: string;
  readonly kind: "treaty-item";
  readonly to: FactionId;
  readonly treatyId: string;
}

/** A paid-on-delivery request came due: delivered (the payment went to the actor) or not (it went back). */
export interface TreatyActionOutcome {
  readonly actor: FactionId;
  readonly clause: number;
  readonly delivered: boolean;
  readonly kind: "treaty-action";
  readonly payer: FactionId;
  readonly treatyId: string;
}

/** A treaty reached its end turn. */
export interface TreatyEndedOutcome {
  readonly kind: "treaty-ended";
  readonly parties: readonly FactionId[];
  readonly treatyId: string;
}

/** A pact formed, or joined by `joined`. A secret pact reaches its members alone. */
export interface PactFormedOutcome {
  readonly endTurn: number;
  readonly joined?: readonly FactionId[];
  readonly kind: "pact-formed";
  readonly members: readonly FactionId[];
  readonly pactId: string;
  readonly pactType: PactType;
  readonly secret?: true;
}

/** A member left a pact: with a turn's notice, or at once (a breach, reported beside this). */
export interface PactLeftOutcome {
  readonly cause: "notice" | "now" | "war";
  readonly kind: "pact-left";
  readonly member: FactionId;
  readonly members: readonly FactionId[];
  readonly pactId: string;
  readonly secret?: true;
}

/** A pact is over: its end turn came, too few members were left, or war between members closed it. */
export interface PactEndedOutcome {
  readonly cause: "dissolved" | "expired" | "treaty-ended" | "war";
  readonly kind: "pact-ended";
  readonly members: readonly FactionId[];
  readonly pactId: string;
  readonly secret?: true;
}

/** A side gave a turn's notice to end a pact or a treaty. */
export interface NoticeGivenOutcome {
  readonly agreementId: string;
  readonly by: FactionId;
  /** Who is bound by it and so reads this. */
  readonly members: readonly FactionId[];
  readonly kind: "notice-given";
  /** The turn it takes effect, at the income step. */
  readonly endsTurn: number;
  readonly secret?: true;
}

/** A passage clause was revoked by its grantor (a breach, reported beside this). */
export interface PassageRevokedOutcome {
  readonly by: FactionId;
  readonly kind: "passage-revoked";
  readonly to: FactionId;
  readonly treatyId: string;
}

/** A promise was broken. Public, unless it was made in a secret clause. */
export interface PromiseBrokenOutcome {
  readonly breach: Breach;
  readonly kind: "promise-broken";
}

/** An ultimatum was answered at results: signed (the attached orders were dropped) or refused (they ran). */
export interface UltimatumAnsweredOutcome {
  readonly author: FactionId;
  readonly draftId: string;
  readonly kind: "ultimatum-answered";
  readonly parties: readonly FactionId[];
  /** The targets that refused it or left it unmarked. */
  readonly refusedBy: readonly FactionId[];
  /** Of those, the targets that signed it but whose treaty failed (they could not pay): the signature did not take effect. */
  readonly unpaid?: readonly FactionId[];
}

/**
 * What became of the orders an ultimatum carried. The author alone reads it: nothing a target reads
 * differs with or without orders attached.
 */
export interface UltimatumOrdersOutcome {
  readonly author: FactionId;
  readonly draftId: string;
  readonly kind: "ultimatum-orders";
  readonly ordersDropped: number;
  readonly ordersRun: number;
}

/** A case for war begun, made (the side may now move against the other) or dropped. Public. */
export interface WarCaseOutcome {
  readonly against: FactionId;
  readonly by: FactionId;
  readonly kind: "war-case";
  readonly step: "begun" | "dropped" | "made";
}

/** Two sides are at war, because a target refused an ultimatum. Public. */
export interface WarDeclaredOutcome {
  readonly between: readonly [FactionId, FactionId];
  readonly kind: "war-declared";
}

/** A war ended by a treaty its two sides signed. */
export interface WarEndedOutcome {
  readonly between: readonly [FactionId, FactionId];
  readonly kind: "war-ended";
}

/** A crisis began: a battle with several sides left a side in the place without the holder's Military Access. Public. */
export interface CrisisStartedOutcome {
  readonly crisis: Crisis;
  readonly kind: "crisis-started";
}

/**
 * A crisis ended. `access`: the holder granted the other Military Access, so it stays as a guest.
 * `withdrawn`: one side has no army left there (it moved them all out, or lost them). `war`: the
 * deadline came unsettled, so the two sides are at war and fight there this turn. Public.
 */
export interface CrisisEndedOutcome {
  readonly crisis: Crisis;
  /**
   * How it ended. `settled`: by Military Access given in a secret clause; every side reads this
   * outcome, so it says the two settled it without saying how.
   */
  readonly how: "access" | "settled" | "withdrawn" | "war";
  readonly kind: "crisis-ended";
}

export type DiplomacyTurnOutcome =
  | CrisisStartedOutcome
  | CrisisEndedOutcome
  | PactFormedOutcome
  | PactLeftOutcome
  | PactEndedOutcome
  | NoticeGivenOutcome
  | PassageRevokedOutcome
  | PromiseBrokenOutcome
  | UltimatumAnsweredOutcome
  | UltimatumOrdersOutcome
  | WarCaseOutcome
  | WarDeclaredOutcome
  | WarEndedOutcome
  | StatementBrokenOutcome
  | TreatySignedOutcome
  | TreatyAnnouncedOutcome
  | TreatyFailedOutcome
  | TreatyPaymentOutcome
  | TreatyPaymentMissedOutcome
  | TreatyItemOutcome
  | TreatyActionOutcome
  | TreatyEndedOutcome;
