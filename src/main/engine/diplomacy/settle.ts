import type { Phase, TurnDraft } from "../phases/draft";
import type { Breach, DiplomacyState, DiplomacyTurnOutcome, FactionId, PactRecord, Treaty } from "../types";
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
  const flown = actsFromOrders(draft.input.scenario, draft.input.start, ordersWithUltimatums(draft.input.scenario, draft.input.start, draft.input.submissions));
  return { advances: draft.orders.advances.filter((order) => !held.has(order.unitId)), raids: flown.raids.filter((raid) => !draft.orders.rejected.some((outcome) => outcome.order.kind === "air-mission" && outcome.order.mission.kind === "raid" && outcome.order.factionId === raid.factionId && outcome.order.mission.subTerritoryId === raid.subTerritoryId)) };
}

/** A record without one of its fields. */
const omit = <Record extends object, Key extends keyof Record>(record: Record, key: Key): Omit<Record, Key> => Object.fromEntries(Object.entries(record).filter(([name]) => name !== key)) as Omit<Record, Key>;

const secretOf = (flag: true | undefined): { readonly secret?: true } => (flag === true ? { secret: true } : {});
const others = (list: readonly FactionId[], id: FactionId): FactionId[] => list.filter((member) => member !== id);

export const incomeWithPacts: Phase = (draft) => {
  const { scenario, start } = draft.input;
  const rules = scenario.diplomacy;
  if (rules === undefined) return draft;
  const before = diplomacyOf(draft.systems);
  if (before.treaties.length === 0 && (before.pacts ?? []).length === 0 && (before.intents ?? []).length === 0 && before.trust === undefined && rules.trust.start.length === 0 && (before.wars ?? []).length === 0) return treatyIncome(draft);
  const turn = start.turnNumber;
  // Promises are judged against the pacts and treaties as the turn began: a pact an ultimatum has since
  // dissolved still binds for this turn's orders, and a side that joined one at this reveal is bound from the next.
  const board = start;
  const verdict = judge(scenario, board, actsOfDraft(draft));
  const paid = treatyIncome(draft);
  const events = paid.events.slice(draft.events.length);
  const outcomes: DiplomacyTurnOutcome[] = [];
  const trust = rules.trust;
  const factions = scenario.factions.map((faction) => faction.id);
  const now = diplomacyOf(paid.systems);
  const ledger = new Ledger(trust, now.trust);
  ledger.drift();

  const breaches: Breach[] = [...verdict.breaches, ...(draft.scratch.diplomacy?.breaches ?? [])];
  const carried: CarriedOut[] = [...verdict.carriedOut];
  const treatyOf = (id: string): Treaty | undefined => before.treaties.find((treaty) => treaty.id === id);
  const kept: { readonly from: FactionId; readonly to: FactionId; readonly secret: boolean }[] = [];

  // What the payments reported.
  for (const event of events) {
    if (event.kind === "treaty-payment-missed") {
      const clause = treatyOf(event.treatyId)?.clauses.find((candidate) => candidate.type === "subsidy" && candidate.from === event.from && candidate.to === event.to);
      breaches.push({ against: [event.to], breaker: event.from, kind: "payment-missed", ref: opaque(before.salt, event.treatyId), ...secretOf(clause?.secret), turn });
    } else if (event.kind === "treaty-action") {
      const clause = treatyOf(event.treatyId)?.clauses[event.clause];
      if (event.delivered) carried.push({ from: event.actor, ref: opaque(before.salt, event.treatyId), ...secretOf(clause?.secret), to: event.payer });
      else breaches.push({ against: [event.payer], breaker: event.actor, kind: "action-undelivered", ref: opaque(before.salt, event.treatyId), ...secretOf(clause?.secret), turn });
    } else if (event.kind === "treaty-payment" && event.cause === "subsidy" && event.from !== undefined) {
      const clause = treatyOf(event.treatyId)?.clauses.find((candidate) => candidate.type === "subsidy" && candidate.from === event.from && candidate.to === event.to);
      kept.push({ from: event.from, secret: clause?.secret === true, to: event.to });
    }
  }

  let pacts: PactRecord[] = [...(now.pacts ?? [])];
  let treaties: Treaty[] = [...now.treaties];
  const memberOutcome = (pact: PactRecord) => ({ members: pact.members, pactId: pact.id, ...secretOf(pact.secret) });
  const notePenalty = (by: FactionId, to: readonly FactionId[], ref: string, secret: true | undefined): void => {
    for (const other of to) {
      ledger.add(other, by, -trust.notice);
      ledger.note({ change: -trust.notice, from: by, kind: "notice", ref, ...secretOf(secret), to: other, turn });
    }
  };

  // Queued notices and departures.
  for (const intent of before.intents ?? []) {
    const pact = pacts.find((candidate) => candidate.id === intent.id && candidate.members.includes(intent.by));
    const treaty = treaties.find((candidate) => candidate.id === intent.id && candidate.parties.includes(intent.by));
    if (pact !== undefined && intent.how === "now") {
      breaches.push(...intentBreaches(board, intent));
      pacts = pacts.map((candidate) => (candidate.id === pact.id ? { ...candidate, members: others(candidate.members, intent.by) } : candidate));
      outcomes.push({ cause: "now", kind: "pact-left", member: intent.by, ...memberOutcome(pact) });
    } else if (pact !== undefined) {
      if (pact.notices?.some((notice) => notice.by === intent.by) === true) continue;
      pacts = pacts.map((candidate) => (candidate.id === pact.id ? { ...candidate, notices: [...(candidate.notices ?? []), { by: intent.by, turn }] } : candidate));
      notePenalty(intent.by, others(pact.members, intent.by), pact.id, pact.secret);
      outcomes.push({ agreementId: pact.id, by: intent.by, endsTurn: turn + trust.noticeTurns, kind: "notice-given", members: pact.members, ...secretOf(pact.secret) });
    } else if (treaty !== undefined && intent.how === "now") {
      const revoked = treaty.clauses.filter((clause) => clause.type === "passage" && clause.from === intent.by);
      if (revoked.length === 0) continue;
      breaches.push(...intentBreaches(board, intent));
      const clauses = treaty.clauses.filter((clause) => !revoked.includes(clause));
      treaties = treaties.map((candidate) => (candidate.id === treaty.id ? { ...candidate, clauses } : candidate)).filter((candidate) => candidate.clauses.length > 0);
      for (const clause of revoked) if (clause.type === "passage") outcomes.push({ by: intent.by, kind: "passage-revoked", to: clause.to, treatyId: treaty.id });
      if (clauses.length === 0) outcomes.push({ kind: "treaty-ended", parties: treaty.parties, treatyId: treaty.id });
    } else if (treaty !== undefined && treaty.notice === undefined) {
      treaties = treaties.map((candidate) => (candidate.id === treaty.id ? { ...candidate, notice: { by: intent.by, turn } } : candidate));
      const secret = treaty.clauses.every((clause) => clause.secret === true) ? true : undefined;
      notePenalty(intent.by, others(treaty.parties, intent.by), opaque(before.salt, treaty.id), secret);
      outcomes.push({ agreementId: treaty.id, by: intent.by, endsTurn: turn + trust.noticeTurns, kind: "notice-given", members: treaty.parties, secret: true });
    }
  }

  // Notices that have run their turns.
  const matured = (notice: { readonly turn: number }): boolean => notice.turn + trust.noticeTurns <= turn;
  for (const pact of pacts) {
    for (const notice of (pact.notices ?? []).filter(matured)) outcomes.push({ cause: "notice", kind: "pact-left", member: notice.by, ...memberOutcome(pact) });
  }
  pacts = pacts.map((pact) => {
    const leaving = (pact.notices ?? []).filter(matured).map((notice) => notice.by);
    const waiting = (pact.notices ?? []).filter((notice) => !matured(notice));
    if (leaving.length === 0 && waiting.length === pact.notices?.length) return pact;
    return { ...omit(pact, "notices"), members: pact.members.filter((member) => !leaving.includes(member)), ...(waiting.length === 0 ? {} : { notices: waiting }) };
  });
  const endedTreaties = treaties.filter((treaty) => treaty.notice !== undefined && matured(treaty.notice));
  for (const treaty of endedTreaties) outcomes.push({ kind: "treaty-ended", parties: treaty.parties, treatyId: treaty.id });
  treaties = treaties.filter((treaty) => !endedTreaties.includes(treaty));
  for (const pact of pacts.filter((candidate) => endedTreaties.some((treaty) => treaty.id === candidate.treatyId))) outcomes.push({ cause: "treaty-ended", kind: "pact-ended", ...memberOutcome(pact) });
  pacts = pacts.filter((pact) => !endedTreaties.some((treaty) => treaty.id === pact.treatyId));

  // A promise to leave a pact, due when its treaty ends.
  for (const treaty of before.treaties.filter((candidate) => candidate.endTurn === turn && candidate.signedTurn < turn)) {
    treaty.clauses.forEach((clause) => {
      if (clause.type !== "leave-pact") return;
      const stays = pacts.some((pact) => pact.id === clause.pactId && pact.members.includes(clause.party)) || treaties.some((candidate) => candidate.id === clause.pactId && candidate.parties.includes(clause.party));
      const parties = others(treaty.parties, clause.party);
      if (stays) breaches.push({ against: parties, breaker: clause.party, kind: "stayed-in-pact", ref: opaque(before.salt, treaty.id), ...secretOf(clause.secret), turn });
      else parties.forEach((to) => carried.push({ from: clause.party, ref: opaque(before.salt, treaty.id), ...secretOf(clause.secret), to }));
    });
  }

  // Promises kept this turn, in pacts and passage that were in force and not broken. A pair earns the
  // reward once a turn, however many of its promises were kept (eight identical clauses pay as one).
  const rewarded = new Set<string>();
  const reward = (to: FactionId, from: FactionId, change: number, cap: number): boolean => {
    const key = `${to}>${from}`;
    if (rewarded.has(key)) return false;
    rewarded.add(key);
    ledger.add(to, from, change, cap);
    return true;
  };
  const broken = new Set(breaches.map((breach) => breach.ref));
  for (const pact of (board.diplomacy?.pacts ?? []).filter((candidate) => candidate.secret !== true && candidate.signedTurn < turn && turn <= candidate.endTurn && !broken.has(candidate.id))) {
    const paid = pact.members.flatMap((from) => others(pact.members, from).map((to) => reward(to, from, trust.kept.amount, trust.kept.cap)));
    if (paid.includes(true)) ledger.note({ change: trust.kept.amount, kind: "kept", ref: pact.id, turn });
  }
  for (const treaty of before.treaties.filter((candidate) => candidate.signedTurn < turn && turn <= candidate.endTurn && !broken.has(opaque(before.salt, candidate.id)))) {
    for (const clause of treaty.clauses) {
      if (clause.type === "passage" && clause.secret !== true) kept.push({ from: clause.to, secret: false, to: clause.from });
    }
  }
  for (const entry of kept.filter((candidate) => !candidate.secret)) {
    if (reward(entry.to, entry.from, trust.kept.amount, trust.kept.cap)) ledger.note({ change: trust.kept.amount, from: entry.from, kind: "kept", to: entry.to, turn });
  }
  const carriedPairs = new Set<string>();
  for (const entry of carried) {
    const key = `${entry.from}>${entry.to}`;
    if (carriedPairs.has(key)) continue;
    carriedPairs.add(key);
    ledger.add(entry.to, entry.from, trust.carriedOut);
    ledger.note({ change: trust.carriedOut, from: entry.from, kind: "carried-out", ref: entry.ref, ...secretOf(entry.secret), to: entry.to, turn });
  }

  // Pacts that ran out or have too few members; defensive debts carried over.
  pacts = pacts.map((pact) => {
    // A debt never outlives either side's place in the pact: a member that has left is neither owed nor owes.
    const owed = (verdict.owed.get(pact.id) ?? pact.owed)?.filter((debt) => pact.members.includes(debt.by) && pact.members.includes(debt.for));
    if (owed === undefined) return pact;
    return owed.length === 0 ? omit(pact, "owed") : { ...omit(pact, "owed"), owed };
  });
  for (const pact of pacts) {
    if (pact.endTurn <= turn) outcomes.push({ cause: "expired", kind: "pact-ended", ...memberOutcome(pact) });
    else if (pact.members.length < 2) outcomes.push({ cause: "dissolved", kind: "pact-ended", ...memberOutcome(pact) });
  }
  pacts = pacts.filter((pact) => pact.endTurn > turn && pact.members.length >= 2);

  const next: DiplomacyState = { ...now, pacts, treaties };
  for (const breach of breaches) {
    ledger.breach(next, factions, breach);
    outcomes.push({ breach, kind: "promise-broken" });
  }
  const saved = ledger.close();
  const systems = withDiplomacy(paid.systems, { ...omit(omit(next, "intents"), "trust"), ...(saved === undefined ? {} : { trust: saved }) });
  return { ...paid, events: [...paid.events, ...outcomes], systems };
};
