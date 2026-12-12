import type { BuildingId, FactionId, ResourceId, TerritoryId } from "../ids";
import type { Resources } from "./economy";
import type { Crisis } from "./outcomes/battle";
import type { Order } from "./orders";

/**
 * Treaties: the data a scenario's `diplomacy` block carries, and the
 * state drafts, marks and treaties in force keep on the game record. Clauses, marks and
 * reasons are codes and ids, never sentences; `presentation` words them. Every field is kept
 * short, because the whole of it is saved with the game.
 */

/** The eleven clause types, in the order the proposal lists them. */
export const clauseTypes = [
  "transfer",
  "hand-ground",
  "give-item",
  "passage",
  "trade-agreement",
  "subsidy",
  "non-aggression",
  "joint-attack",
  "act-for-me",
  "leave-pact",
  "open-books"
] as const;
export type ClauseType = (typeof clauseTypes)[number];

/** What a party marks a draft: Signed, Refused or Abandoned. A party that has not marked it has refused it. */
export const marks = ["signed", "refused", "abandoned"] as const;
export type Mark = (typeof marks)[number];

/** The actions a paid-on-delivery request may name. */
export const requestedActions = ["attack", "raid", "stay-out"] as const;
export type RequestedActionKind = (typeof requestedActions)[number];

interface ClauseBase {
  /** Only the parties see a secret clause; absent means public. */
  readonly secret?: true;
}

/** Binding: moves an amount (Funds or Manpower, whichever the scenario has) at reveal. Cannot be broken. */
export interface TransferClause extends ClauseBase {
  readonly amount: number;
  readonly from: FactionId;
  readonly resourceId: ResourceId;
  readonly to: FactionId;
  readonly type: "transfer";
}

/** Binding: control of a whole territory passes. Giver's units left inside start a crisis (see `d20/crisis.ts`). */
export interface HandGroundClause extends ClauseBase {
  readonly from: FactionId;
  readonly territoryId: TerritoryId;
  readonly to: FactionId;
  readonly type: "hand-ground";
}

/** Binding: the receiver gains a tradeable common item, finished (the giver keeps it). */
export interface GiveItemClause extends ClauseBase {
  readonly from: FactionId;
  readonly itemId: string;
  readonly to: FactionId;
  readonly type: "give-item";
}

/** Binding permission: the grantee's marches may go through every territory the grantor holds whole, for the treaty's turns. */
export interface PassageClause extends ClauseBase {
  /** The grantor, whose ground it is. */
  readonly from: FactionId;
  /** The grantee. */
  readonly to: FactionId;
  readonly type: "passage";
}

/** Binding while it stands: both sides gain income each turn. */
export interface TradeAgreementClause extends ClauseBase {
  readonly a: FactionId;
  readonly b: FactionId;
  readonly type: "trade-agreement";
}

/** Binding payment, and a promise kept by paying: `amount` at each income step of the treaty's turns. */
export interface SubsidyClause extends ClauseBase {
  readonly amount: number;
  readonly from: FactionId;
  readonly resourceId: ResourceId;
  readonly to: FactionId;
  readonly type: "subsidy";
}

/** Promise: the members attack no one of the others, until the treaty ends. */
export interface NonAggressionClause extends ClauseBase {
  readonly members: readonly FactionId[];
  /** The kind of pact it forms: a coalition (also shares what its members see) or a defensive pact. Absent: plain non-aggression. */
  readonly pact?: "coalition" | "defensive";
  /** Joins an existing pact instead of forming one: `members` is then its whole membership after joining, and each is a party. */
  readonly pactId?: string;
  readonly type: "non-aggression";
}

/** Promise: the attackers all attack the territory on the turn. */
export interface JointAttackClause extends ClauseBase {
  readonly attackers: readonly FactionId[];
  readonly territoryId: TerritoryId;
  readonly turn: number;
  readonly type: "joint-attack";
}

/** Promise, paid on delivery: the payer's money is held until the actor is seen to do it on the turn. */
export interface ActForMeClause extends ClauseBase {
  readonly action: { readonly kind: RequestedActionKind; readonly territoryId: TerritoryId };
  readonly actor: FactionId;
  readonly amount: number;
  readonly payer: FactionId;
  readonly resourceId: ResourceId;
  readonly turn: number;
  readonly type: "act-for-me";
}

/** Promise: the party leaves the named pact. */
export interface LeavePactClause extends ClauseBase {
  readonly pactId: string;
  readonly party: FactionId;
  readonly type: "leave-pact";
}

/** Promise: the viewer sees the shown faction's treasury, queues and units in training. */
export interface OpenBooksClause extends ClauseBase {
  readonly shown: FactionId;
  readonly type: "open-books";
  readonly viewer: FactionId;
}

export type Clause =
  | TransferClause
  | HandGroundClause
  | GiveItemClause
  | PassageClause
  | TradeAgreementClause
  | SubsidyClause
  | NonAggressionClause
  | JointAttackClause
  | ActForMeClause
  | LeavePactClause
  | OpenBooksClause;

/**
 * An ultimatum: the draft's demand, and orders that run only if a target refuses it or leaves it
 * unmarked. The orders are the sender's alone to read; a target sees at most the threatened ground.
 */
export interface Ultimatum {
  /** Move and air-mission orders of the sender, validated like any orders; never read by anyone else until they run. */
  readonly orders: readonly Order[];
  /** The ground the sender names as threatened, shown to every party. */
  readonly threat?: TerritoryId;
}

/** What a player writes: a draft's body. Creating and amending both send one. */
export interface DraftBody {
  readonly clauses: readonly Clause[];
  /** Turns the treaty stays in force once signed. */
  readonly lifetime: number;
  readonly parties: readonly FactionId[];
  /** Sent as an ultimatum: every other party is a target, and the author has signed. */
  readonly ultimatum?: Ultimatum;
  /** Every faction may read the draft while it is negotiated (its secret clauses stay secret). Absent: only the parties. */
  readonly public?: true;
}

/** A draft being negotiated. It lasts until the turn resolves, then becomes a treaty or fails. */
export interface TreatyDraft extends DraftBody {
  readonly author: FactionId;
  /** Per author: `<author>-<n>`, so no id says anything about drafts a viewer is not in. */
  readonly id: string;
  /** Each party's mark, hidden from everyone else until results. No entry: not marked yet. */
  readonly marks: Readonly<Partial<Record<FactionId, Mark>>>;
  /** Rises with every change of terms. A mark or an amendment names the revision its player read; a stale one is refused. */
  readonly revision: number;
}

/** A treaty in force. */
export interface Treaty {
  readonly author: FactionId;
  readonly clauses: readonly Clause[];
  /** The last turn it is in force. */
  readonly endTurn: number;
  /** Clauses (by place) whose payment is held until the action is seen: paid-on-delivery requests not yet settled. */
  readonly held?: readonly number[];
  readonly id: string;
  /** A turn's notice given by a party: the treaty ends at the income step of the turn after `turn`. */
  readonly notice?: { readonly by: FactionId; readonly turn: number };
  readonly parties: readonly FactionId[];
  /** The turn whose results revealed it. */
  readonly signedTurn: number;
}

export const pactTypes = ["coalition", "defensive", "aggression", "non-aggression"] as const;
export type PactType = (typeof pactTypes)[number];

/** A defensive pact's debt: `by` owes an attack on `vs` (who attacked member `for`) by turn `due`. */
export interface Owed {
  readonly by: FactionId;
  readonly due: number;
  readonly for: FactionId;
  readonly vs: FactionId;
}

/**
 * A pact: one record, a type, its members and an end turn. A coalition's terms are not to attack
 * each other and shared sight; a defensive pact's, to attack whoever attacks a member within a few
 * turns; an aggression pact's, to attack a named ground on a named turn; plain non-aggression, not
 * to attack each other.
 */
export interface PactRecord {
  readonly endTurn: number;
  readonly id: string;
  readonly members: readonly FactionId[];
  /** Turns' notice given by members: each leaves at the income step of the turn after. */
  readonly notices?: readonly { readonly by: FactionId; readonly turn: number }[];
  readonly owed?: readonly Owed[];
  /** From a secret clause: only the members know of it. */
  readonly secret?: true;
  readonly signedTurn: number;
  /** An aggression pact's ground and turn. */
  readonly target?: { readonly territoryId: TerritoryId; readonly turn: number };
  /** The treaty that formed it. */
  readonly treatyId: string;
  readonly type: PactType;
}

export const breachKinds = [
  "attacked",
  "raided",
  // No longer judged (a Military Access guest stands in the ground without a battle), but kept so a
  // stored game's ledger that recorded one still reads and is told.
  "passage-abused",
  "passage-revoked",
  "joint-attack-missed",
  "defence-missed",
  "left-without-notice",
  "stayed-in-pact",
  "payment-missed",
  "action-undelivered"
] as const;
export type BreachKind = (typeof breachKinds)[number];

/** A promise broken: who broke what, against whom, on which turn. `ref` is the treaty or pact it was made in. */
export interface Breach {
  /** The side or sides wronged. */
  readonly against: readonly FactionId[];
  readonly breaker: FactionId;
  readonly kind: BreachKind;
  readonly ref: string;
  /** Broken in a secret clause: reported to the parties alone, and it moves only the victims' trust. */
  readonly secret?: true;
  readonly territoryId?: TerritoryId;
  readonly turn: number;
}

export const ledgerKinds = ["kept", "carried-out", "notice", "broke", "ultimatum", "war", "manifest"] as const;
export type LedgerKind = (typeof ledgerKinds)[number];

/**
 * One named line of the trust ledger. `from` is the side whose conduct it names and `to` the side
 * whose trust in `from` moved by `change` (absent for a promise kept by a whole pact, where every
 * member's trust in every other moved). Public, except an entry about a secret clause.
 */
export interface LedgerEntry {
  readonly breach?: BreachKind;
  readonly change: number;
  readonly from?: FactionId;
  readonly kind: LedgerKind;
  readonly ref?: string;
  readonly secret?: true;
  readonly to?: FactionId;
  readonly turn: number;
}

/** The public trust ledger: every pair's trust, each way (`truster>trusted`), kept only where it differs from its start, and the latest named entries. */
export interface TrustLedger {
  readonly entries: readonly LedgerEntry[];
  readonly values: Readonly<Record<string, number>>;
}

/** What a seat has queued for the income step: a turn's notice, or leaving a pact at once (a breach) or revoking passage (a breach). */
export interface Intent {
  readonly by: FactionId;
  /** A pact or a treaty. */
  readonly id: string;
  readonly how: "notice" | "now";
}

/** The numbers of the consent rule. */
export interface ConsentRules {
  /** Turns of paid work before a case is made. */
  readonly turns: number;
  /** Paid at each income step while a case is being made. */
  readonly cost: Resources;
  /** A side's own number of turns, where it is not `turns`. */
  readonly turnsByFaction?: Readonly<Partial<Record<FactionId, number>>>;
}

/**
 * A case for war: `by` makes it against `against`, one paid turn at a time, and may then move against
 * it. Public: every side sees the newspapers. `made` is the turns paid so far; a case made by
 * events (`cause`) is complete at once.
 */
export interface WarCase {
  readonly by: FactionId;
  readonly against: FactionId;
  readonly made: number;
  /** Complete at once: `against` fought `by`, or fought one of `by`'s pact partners. */
  readonly cause?: "fought" | "ally";
}

/** A side's request to begin or drop a case, queued during planning: private to it until the income step. */
export interface CaseRequest {
  readonly by: FactionId;
  readonly against: FactionId;
  readonly drop?: true;
}

/** Everything diplomacy keeps on the game state. Absent without a `diplomacy` block, and until a draft is made. */
export interface DiplomacyState {
  /** Cases for war, made and in the making. Public. */
  readonly cases?: readonly WarCase[];
  /** Requests to begin or drop a case, private to their giver until the income step. */
  readonly caseRequests?: readonly CaseRequest[];
  /** Crises not yet settled, in the order they began. Public. */
  readonly crises?: readonly Crisis[];
  readonly drafts: readonly TreatyDraft[];
  /** What seats have queued; each is private to its giver until the income step carries it out. */
  readonly intents?: readonly Intent[];
  /** The next draft number for each author (a treaty takes its draft's number). Never reused. */
  readonly next: Readonly<Partial<Record<FactionId, number>>>;
  readonly pacts?: readonly PactRecord[];
  /**
   * A secret drawn from the game's entropy when the first treaty is signed, which salts pact ids
   * and breach references so they cannot be worked back to a treaty id and its author. Private: no
   * view or report carries it.
   */
  readonly salt?: string;
  readonly treaties: readonly Treaty[];
  readonly trust?: TrustLedger;
  /** Pairs at war, each in id order. Public. */
  readonly wars?: readonly (readonly [FactionId, FactionId])[];
}

/** A clause a scenario may start in force: one that stands for the treaty's turns, never one that acts once or names a pact of play. */
export type StartClause =
  PassageClause | TradeAgreementClause | SubsidyClause | Omit<NonAggressionClause, "pactId"> | OpenBooksClause;

/** A treaty in force on turn 1, as the scenario's data gives it. It counts as signed before turn 1. */
export interface StartTreaty {
  readonly clauses: readonly StartClause[];
  /** The last turn it is in force. */
  readonly endTurn: number;
  /** The data's id, unique among the starting treaties; the treaty in play is `start-<id>`. */
  readonly id: string;
  /** The first party stands as its author. */
  readonly parties: readonly FactionId[];
}

/** The wars and treaties a scenario starts with. */
export interface DiplomacyStart {
  readonly treaties: readonly StartTreaty[];
  /** Pairs at war on turn 1, in any order. */
  readonly wars: readonly (readonly [FactionId, FactionId])[];
}

/** The numbers a scenario's `diplomacy` block sets: what may be drafted, how big, and the guards. */
export interface DiplomacyRules {
  /** The clause types a draft may use. */
  readonly clauses: readonly ClauseType[];
  /** A one-sided transfer may not exceed this many turns of the giver's income. */
  readonly giftCap: { readonly turnsOfIncome: number };
  /**
   * Turns two sides have to settle a crisis (Military Access granted, or one side gone from the
   * place) before they are at war there: 1 means by the end of the next turn.
   */
  readonly crisisTurns: number;
  readonly limits: {
    readonly maxAmount: number;
    /** Orders an ultimatum may carry. */
    readonly maxAttachedOrders: number;
    /** Pacts one faction may be a member of at once. */
    readonly maxPacts: number;
    /** Ultimatums one faction may have open at once (one per target). */
    readonly maxUltimatums: number;
    readonly maxClauses: number;
    readonly maxLifetime: number;
    /** Bytes (as JSON) all of one author's open drafts may take together. */
    readonly maxDraftBytes: number;
    /** Open drafts that may name one side as a party, from all authors. */
    readonly maxDraftsNamingSide: number;
    /** Drafts one faction may have open at once, as author. */
    readonly maxOpenDrafts: number;
    readonly maxParties: number;
    /** Bytes (as JSON) all the treaties in force one side is party to may take together. */
    readonly maxTreatyBytes: number;
    /** Treaties in force a side may be party to at once. */
    readonly maxTreatiesPerSide: number;
  };
  /**
   * Manufacturing consent: no army may enter, raid or support a battle in ground held by a side its
   * side is not at war with, until it has made a case for war against that side. Absent: no case is needed.
   */
  readonly consent?: ConsentRules;
  /** The wars and treaties in force on turn 1. Absent: none. */
  readonly start?: DiplomacyStart;
  /** The trust ledger's numbers and what stance reads. */
  readonly trust: TrustRules;
  readonly trade: {
    /** How trade agreements link two sides. */
    readonly link: "any" | "border-or-port";
    readonly maxPerFaction: number;
    /** Whole percent of the partner's income each side gains a turn. */
    readonly percent: number;
    /** Sea trade through a commercial port: a side holding `buildingId` in a port sub-territory earns `percent` of a partner that holds any port. */
    readonly commercial?: { readonly buildingId: BuildingId; readonly percent: number };
    readonly resourceId: ResourceId;
  };
}

/** The ledger's numbers: all scenario data. Amounts are changes to a pair's trust, in points of 0 to 100. */
export interface TrustRules {
  /** What a pair trusts each other when nothing says otherwise, and what each turn's drift moves toward. */
  readonly base: number;
  /** A side that breaks a promise: the victim's trust in it falls by `victim`; every other side's by `others` times its stance toward the victim. */
  readonly broke: { readonly others: number; readonly victim: number };
  /** A joint attack, a paid action or a promised departure carried out. */
  readonly carriedOut: number;
  /** Turns a defensive pact's members have to answer an attack on a member. */
  readonly defenceTurns: number;
  /** Points each turn moves a pair toward `base`. */
  readonly drift: number;
  /** Named entries kept; older ones are dropped (the numbers stay). */
  readonly keepEntries: number;
  /** A promise kept for a turn raises trust by `amount`, up to `cap`. */
  readonly kept: { readonly amount: number; readonly cap: number };
  /** Ending a pact or treaty with notice. */
  readonly notice: number;
  /** Turns of notice an ending needs. */
  readonly noticeTurns: number;
  /** Sides that are each other's rivals, which makes each hostile to the other's friends. */
  readonly rivals: readonly (readonly [FactionId, FactionId])[];
  /** Starting trust where it is not `base`: `from`'s trust in `to`. */
  readonly start: readonly { readonly from: FactionId; readonly to: FactionId; readonly value: number }[];
  /** The target's trust in the sender of an ultimatum. */
  readonly ultimatum: number;
  /** At or below this a computer player refuses promises. */
  readonly wary: number;
}
