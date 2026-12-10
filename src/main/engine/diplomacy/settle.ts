import type { Phase, TurnDraft } from "../phases/draft";
import { omit } from "../objects";
import type {
  Breach,
  DiplomacyRules,
  DiplomacyState,
  DiplomacyTurnOutcome,
  FactionId,
  GameState,
  Intent,
  PactRecord,
  SystemOutcome,
  Treaty,
  TrustRules
} from "../types";
import { actsFromOrders, intentBreaches, judge, type Acts, type CarriedOut } from "./breach";
import { diplomacyOf, opaque, withDiplomacy } from "./state";
import { treatyIncome } from "./income";
import { ordersWithUltimatums } from "./ultimatum";
import "./scratch";
import { Ledger } from "./trust";

/**
 * Step 11, income: promises are judged from the turn's orders and results, queued notices and
 * departures are carried out, agreements end, and the trust ledger moves. Runs around the
 * treaties' payments: the orders are judged on the diplomacy as the turn began (after reveal), the
 * payments are read from what they reported. Everything it writes is a result, so a mark, a
 * notice or an order stays unseen until here.
 */

/** What the sides did, read from the draft: the valid advances (less those held back before they left) and the valid raids. */
function actsOfDraft(draft: TurnDraft): Acts {
  const held = new Set(draft.events.flatMap((event) => (event.kind === "move-held-back" ? event.unitIds : [])));
  const flown = actsFromOrders(
    draft.input.scenario,
    draft.input.start,
    ordersWithUltimatums(draft.input.scenario, draft.input.start, draft.input.submissions)
  );
  return {
    advances: draft.orders.advances.filter((order) => !held.has(order.unitId)),
    raids: flown.raids.filter(
      (raid) =>
        !draft.orders.rejected.some(
          (outcome) =>
            outcome.order.kind === "air-mission" &&
            outcome.order.mission.kind === "raid" &&
            outcome.order.factionId === raid.factionId &&
            outcome.order.mission.subTerritoryId === raid.subTerritoryId
        )
    )
  };
}

const secretOf = (flag: true | undefined): { readonly secret?: true } => (flag === true ? { secret: true } : {});
const others = (list: readonly FactionId[], id: FactionId): FactionId[] => list.filter((member) => member !== id);
const memberOutcome = (pact: PactRecord) => ({ members: pact.members, pactId: pact.id, ...secretOf(pact.secret) });

/** A subsidy paid this turn, a promise kept unless it was secret. */
interface Kept {
  readonly from: FactionId;
  readonly secret: boolean;
  readonly to: FactionId;
}

/** The turn's settlement as it is worked out, step by step. */
interface Settling {
  /** The diplomacy as the turn began, after reveal. */
  readonly before: DiplomacyState;
  /** The state promises are judged against: a pact an ultimatum has since dissolved still binds this turn. */
  readonly board: GameState;
  readonly breaches: Breach[];
  readonly carried: CarriedOut[];
  readonly kept: Kept[];
  readonly ledger: Ledger;
  readonly outcomes: DiplomacyTurnOutcome[];
  pacts: PactRecord[];
  treaties: Treaty[];
  readonly trust: TrustRules;
  readonly turn: number;
}

/** No agreement, intent, war or trust yet: only the treaties' payments run. */
function nothingToSettle(before: DiplomacyState, rules: DiplomacyRules): boolean {
  return (
    before.treaties.length === 0 &&
    (before.pacts ?? []).length === 0 &&
    (before.intents ?? []).length === 0 &&
    before.trust === undefined &&
    rules.trust.start.length === 0 &&
    (before.wars ?? []).length === 0
  );
}

export const incomeWithPacts: Phase = (draft) => {
  const { scenario, start } = draft.input;
  const rules = scenario.diplomacy;
  if (rules === undefined) return draft;
  const before = diplomacyOf(draft.areaState);
  if (nothingToSettle(before, rules)) return treatyIncome(draft);
  const verdict = judge(scenario, start, actsOfDraft(draft));
  const paid = treatyIncome(draft);
  const now = diplomacyOf(paid.areaState);
  const ledger = new Ledger(rules.trust, now.trust);
  ledger.drift();
  const settling: Settling = {
    before,
    board: start,
    breaches: [...verdict.breaches, ...(draft.scratch.diplomacy?.breaches ?? [])],
    carried: [...verdict.carriedOut],
    kept: [],
    ledger,
    outcomes: [],
    pacts: [...(now.pacts ?? [])],
    treaties: [...now.treaties],
    trust: rules.trust,
    turn: start.turnNumber
  };
  readPayments(settling, paid.events.slice(draft.events.length));
  carryOutIntents(settling);
  endMaturedNotices(settling);
  judgeLeavePromises(settling);
  rewardKeptPromises(settling);
  endSpentPacts(settling, verdict.owed);
  const next: DiplomacyState = { ...now, pacts: settling.pacts, treaties: settling.treaties };
  const factions = scenario.factions.map((faction) => faction.id);
  for (const breach of settling.breaches) {
    ledger.breach(next, factions, breach);
    settling.outcomes.push({ breach, kind: "promise-broken" });
  }
  const saved = ledger.close();
  const areaState = withDiplomacy(paid.areaState, {
    ...omit(next, "intents", "trust"),
    ...(saved === undefined ? {} : { trust: saved })
  });
  return { ...paid, events: [...paid.events, ...settling.outcomes], areaState };
};

/** What the treaties' payments reported: missed subsidies and undelivered actions are breaches, delivered ones carried out. */
function readPayments(settling: Settling, events: readonly SystemOutcome[]): void {
  const { before, breaches, carried, kept, turn } = settling;
  const treatyOf = (id: string): Treaty | undefined => before.treaties.find((treaty) => treaty.id === id);
  const subsidyOf = (treatyId: string, from: FactionId, to: FactionId) =>
    treatyOf(treatyId)?.clauses.find(
      (candidate) => candidate.type === "subsidy" && candidate.from === from && candidate.to === to
    );
  for (const event of events) {
    if (event.kind === "treaty-payment-missed") {
      const clause = subsidyOf(event.treatyId, event.from, event.to);
      breaches.push({
        against: [event.to],
        breaker: event.from,
        kind: "payment-missed",
        ref: opaque(before.salt, event.treatyId),
        ...secretOf(clause?.secret),
        turn
      });
    } else if (event.kind === "treaty-action") {
      const clause = treatyOf(event.treatyId)?.clauses[event.clause];
      const ref = opaque(before.salt, event.treatyId);
      if (event.delivered) carried.push({ from: event.actor, ref, ...secretOf(clause?.secret), to: event.payer });
      else
        breaches.push({
          against: [event.payer],
          breaker: event.actor,
          kind: "action-undelivered",
          ref,
          ...secretOf(clause?.secret),
          turn
        });
    } else if (event.kind === "treaty-payment" && event.cause === "subsidy" && event.from !== undefined) {
      const clause = subsidyOf(event.treatyId, event.from, event.to);
      kept.push({ from: event.from, secret: clause?.secret === true, to: event.to });
    }
  }
}

/** Trust lost by every other party when one gives notice. */
function notePenalty(
  settling: Settling,
  by: FactionId,
  to: readonly FactionId[],
  ref: string,
  secret: true | undefined
): void {
  const { ledger, trust, turn } = settling;
  for (const other of to) {
    ledger.add(other, by, -trust.notice);
    ledger.note({ change: -trust.notice, from: by, kind: "notice", ref, ...secretOf(secret), to: other, turn });
  }
}

/** Queued notices and departures: leaving at once breaks promises; notice starts its run of turns. */
function carryOutIntents(settling: Settling): void {
  for (const intent of settling.before.intents ?? []) {
    const pact = settling.pacts.find(
      (candidate) => candidate.id === intent.id && candidate.members.includes(intent.by)
    );
    const treaty = settling.treaties.find(
      (candidate) => candidate.id === intent.id && candidate.parties.includes(intent.by)
    );
    if (pact !== undefined && intent.how === "now") leavePactNow(settling, pact, intent);
    else if (pact !== undefined) givePactNotice(settling, pact, intent);
    else if (treaty !== undefined && intent.how === "now") revokePassageNow(settling, treaty, intent);
    else if (treaty !== undefined && treaty.notice === undefined) giveTreatyNotice(settling, treaty, intent);
  }
}

function leavePactNow(settling: Settling, pact: PactRecord, intent: Intent): void {
  settling.breaches.push(...intentBreaches(settling.board, intent));
  settling.pacts = settling.pacts.map((candidate) =>
    candidate.id === pact.id ? { ...candidate, members: others(candidate.members, intent.by) } : candidate
  );
  settling.outcomes.push({ cause: "now", kind: "pact-left", member: intent.by, ...memberOutcome(pact) });
}

function givePactNotice(settling: Settling, pact: PactRecord, intent: Intent): void {
  const { turn } = settling;
  if (pact.notices?.some((notice) => notice.by === intent.by) === true) return;
  settling.pacts = settling.pacts.map((candidate) =>
    candidate.id === pact.id
      ? { ...candidate, notices: [...(candidate.notices ?? []), { by: intent.by, turn }] }
      : candidate
  );
  notePenalty(settling, intent.by, others(pact.members, intent.by), pact.id, pact.secret);
  settling.outcomes.push({
    agreementId: pact.id,
    by: intent.by,
    endsTurn: turn + settling.trust.noticeTurns,
    kind: "notice-given",
    members: pact.members,
    ...secretOf(pact.secret)
  });
}

/** Leaving a treaty at once revokes the passage the leaver granted; a treaty left with no clause ends. */
function revokePassageNow(settling: Settling, treaty: Treaty, intent: Intent): void {
  const revoked = treaty.clauses.filter((clause) => clause.type === "passage" && clause.from === intent.by);
  if (revoked.length === 0) return;
  settling.breaches.push(...intentBreaches(settling.board, intent));
  const clauses = treaty.clauses.filter((clause) => !revoked.includes(clause));
  settling.treaties = settling.treaties
    .map((candidate) => (candidate.id === treaty.id ? { ...candidate, clauses } : candidate))
    .filter((candidate) => candidate.clauses.length > 0);
  for (const clause of revoked)
    if (clause.type === "passage")
      settling.outcomes.push({ by: intent.by, kind: "passage-revoked", to: clause.to, treatyId: treaty.id });
  if (clauses.length === 0)
    settling.outcomes.push({ kind: "treaty-ended", parties: treaty.parties, treatyId: treaty.id });
}

function giveTreatyNotice(settling: Settling, treaty: Treaty, intent: Intent): void {
  const { before, turn } = settling;
  settling.treaties = settling.treaties.map((candidate) =>
    candidate.id === treaty.id ? { ...candidate, notice: { by: intent.by, turn } } : candidate
  );
  const secret = treaty.clauses.every((clause) => clause.secret === true) ? true : undefined;
  notePenalty(settling, intent.by, others(treaty.parties, intent.by), opaque(before.salt, treaty.id), secret);
  settling.outcomes.push({
    agreementId: treaty.id,
    by: intent.by,
    endsTurn: turn + settling.trust.noticeTurns,
    kind: "notice-given",
    members: treaty.parties,
    secret: true
  });
}

/** Notices that have run their turns: the member leaves the pact; the treaty, and the pacts it set up, end. */
function endMaturedNotices(settling: Settling): void {
  const { outcomes, trust, turn } = settling;
  const matured = (notice: { readonly turn: number }): boolean => notice.turn + trust.noticeTurns <= turn;
  for (const pact of settling.pacts) {
    for (const notice of (pact.notices ?? []).filter(matured))
      outcomes.push({ cause: "notice", kind: "pact-left", member: notice.by, ...memberOutcome(pact) });
  }
  settling.pacts = settling.pacts.map((pact) => {
    const leaving = (pact.notices ?? []).filter(matured).map((notice) => notice.by);
    const waiting = (pact.notices ?? []).filter((notice) => !matured(notice));
    if (leaving.length === 0 && waiting.length === pact.notices?.length) return pact;
    return {
      ...omit(pact, "notices"),
      members: pact.members.filter((member) => !leaving.includes(member)),
      ...(waiting.length === 0 ? {} : { notices: waiting })
    };
  });
  const ended = settling.treaties.filter((treaty) => treaty.notice !== undefined && matured(treaty.notice));
  for (const treaty of ended) outcomes.push({ kind: "treaty-ended", parties: treaty.parties, treatyId: treaty.id });
  settling.treaties = settling.treaties.filter((treaty) => !ended.includes(treaty));
  const endedWith = (pact: PactRecord): boolean => ended.some((treaty) => treaty.id === pact.treatyId);
  for (const pact of settling.pacts.filter(endedWith))
    outcomes.push({ cause: "treaty-ended", kind: "pact-ended", ...memberOutcome(pact) });
  settling.pacts = settling.pacts.filter((pact) => !endedWith(pact));
}

/** A promise to leave a pact, due when its treaty ends: kept if the party has left, broken if it stays. */
function judgeLeavePromises(settling: Settling): void {
  const { before, turn } = settling;
  const due = before.treaties.filter((candidate) => candidate.endTurn === turn && candidate.signedTurn < turn);
  for (const treaty of due) {
    for (const clause of treaty.clauses) {
      if (clause.type !== "leave-pact") continue;
      const stays =
        settling.pacts.some((pact) => pact.id === clause.pactId && pact.members.includes(clause.party)) ||
        settling.treaties.some(
          (candidate) => candidate.id === clause.pactId && candidate.parties.includes(clause.party)
        );
      const parties = others(treaty.parties, clause.party);
      const ref = opaque(before.salt, treaty.id);
      if (stays)
        settling.breaches.push({
          against: parties,
          breaker: clause.party,
          kind: "stayed-in-pact",
          ref,
          ...secretOf(clause.secret),
          turn
        });
      else for (const to of parties) settling.carried.push({ from: clause.party, ref, ...secretOf(clause.secret), to });
    }
  }
}

/**
 * Promises kept this turn, in pacts and passage that were in force and not broken, then actions
 * carried out. A pair earns the reward once a turn, however many of its promises were kept
 * (eight identical clauses pay as one).
 */
function rewardKeptPromises(settling: Settling): void {
  const { before, board, breaches, carried, kept, ledger, trust, turn } = settling;
  const rewarded = new Set<string>();
  const reward = (to: FactionId, from: FactionId): boolean => {
    const key = `${to}>${from}`;
    if (rewarded.has(key)) return false;
    rewarded.add(key);
    ledger.add(to, from, trust.kept.amount, trust.kept.cap);
    return true;
  };
  const broken = new Set(breaches.map((breach) => breach.ref));
  const inForce = (agreement: { readonly signedTurn: number; readonly endTurn: number }): boolean =>
    agreement.signedTurn < turn && turn <= agreement.endTurn;
  for (const pact of (board.diplomacy?.pacts ?? []).filter(
    (candidate) => candidate.secret !== true && inForce(candidate) && !broken.has(candidate.id)
  )) {
    const paid = pact.members.flatMap((from) => others(pact.members, from).map((to) => reward(to, from)));
    if (paid.includes(true)) ledger.note({ change: trust.kept.amount, kind: "kept", ref: pact.id, turn });
  }
  for (const treaty of before.treaties.filter(
    (candidate) => inForce(candidate) && !broken.has(opaque(before.salt, candidate.id))
  )) {
    for (const clause of treaty.clauses) {
      if (clause.type === "passage" && clause.secret !== true)
        kept.push({ from: clause.to, secret: false, to: clause.from });
    }
  }
  for (const entry of kept.filter((candidate) => !candidate.secret)) {
    if (reward(entry.to, entry.from))
      ledger.note({ change: trust.kept.amount, from: entry.from, kind: "kept", to: entry.to, turn });
  }
  const carriedPairs = new Set<string>();
  for (const entry of carried) {
    const key = `${entry.from}>${entry.to}`;
    if (carriedPairs.has(key)) continue;
    carriedPairs.add(key);
    ledger.add(entry.to, entry.from, trust.carriedOut);
    ledger.note({
      change: trust.carriedOut,
      from: entry.from,
      kind: "carried-out",
      ref: entry.ref,
      ...secretOf(entry.secret),
      to: entry.to,
      turn
    });
  }
}

/** Defensive debts carried over, then pacts that ran out or have too few members end. */
function endSpentPacts(settling: Settling, owedNow: ReadonlyMap<string, NonNullable<PactRecord["owed"]>>): void {
  const { outcomes, turn } = settling;
  const pacts = settling.pacts.map((pact) => {
    // A debt never outlives either side's place in the pact: a member that has left is neither owed nor owes.
    const owed = (owedNow.get(pact.id) ?? pact.owed)?.filter(
      (debt) => pact.members.includes(debt.by) && pact.members.includes(debt.for)
    );
    if (owed === undefined) return pact;
    return owed.length === 0 ? omit(pact, "owed") : { ...omit(pact, "owed"), owed };
  });
  for (const pact of pacts) {
    if (pact.endTurn <= turn) outcomes.push({ cause: "expired", kind: "pact-ended", ...memberOutcome(pact) });
    else if (pact.members.length < 2) outcomes.push({ cause: "dissolved", kind: "pact-ended", ...memberOutcome(pact) });
  }
  settling.pacts = pacts.filter((pact) => pact.endTurn > turn && pact.members.length >= 2);
}
