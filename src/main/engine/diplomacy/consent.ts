import { haveFought } from "../fought";
import { subTerritoriesOf } from "../lookup";
import { hasMilitaryAccess } from "../d20/sides";
import type {
  CaseRequest,
  DiplomacyRefusal,
  DiplomacyState,
  FactionId,
  GameState,
  Order,
  ResourceId,
  Resources,
  Scenario,
  SubTerritoryId,
  TerritoryId,
  ValidationResult,
  WarCase,
  WarCaseOutcome
} from "../types";
import type { Phase } from "../phases/draft";
import { omit } from "../objects";
import { atWar } from "./trust";
import { diplomacyOf, withDiplomacy } from "./state";

/**
 * Manufacturing consent (`diplomacy.consent`). A side may not send armies into, raid, or support a
 * battle in ground held by a side it is not at war with, unless that side grants it Military Access
 * there, or it has a case for war against that side. A case is made one paid turn at a time (the
 * income step pays `cost` and counts the turn); it is public from the turn it begins. Events make
 * one at once: the two sides have fought a battle; or a side moved into, or raided, ground of
 * another on the strength of a case it paid for, which gives the victim, and every fellow member
 * of the victim's coalitions and defensive pacts, a case against it (stored with its `cause`). A
 * war already in force needs none. Without the block, every side has a case against every other,
 * and nothing changes.
 */

/** The turns `by` needs to make a case. */
export function caseTurns(scenario: Scenario, by: FactionId): number {
  const rules = scenario.diplomacy?.consent;
  return rules === undefined ? 0 : (rules.turnsByFaction?.[by] ?? rules.turns);
}

/** The case `by` is making or has made against `against`, if any. */
export function caseOf(diplomacy: DiplomacyState, by: FactionId, against: FactionId): WarCase | undefined {
  return (diplomacy.cases ?? []).find((entry) => entry.by === by && entry.against === against);
}

/** What made `by`'s case against `against`: a war, a battle between them, one against a partner, or the paid turns. */
export function caseGround(
  scenario: Scenario,
  state: Pick<GameState, "diplomacy" | "fought">,
  by: FactionId,
  against: FactionId
): "none" | "free" | "war" | "fought" | "ally" | "made" {
  if (scenario.diplomacy?.consent === undefined || by === against) return "free";
  const diplomacy = state.diplomacy ?? diplomacyOf({});
  if (atWar(diplomacy, by, against)) return "war";
  const entry = caseOf(diplomacy, by, against);
  if (entry?.cause !== undefined) return entry.cause;
  if (haveFought(state, by, against)) return "fought";
  return entry !== undefined && entry.made >= caseTurns(scenario, by) ? "made" : "none";
}

/** A side that moved into, or raided, another's ground this turn on the strength of its paid case. */
export interface Aggression {
  readonly by: FactionId;
  readonly against: FactionId;
}

/**
 * The aggressions of a turn: each valid move into ground held at the turn's start by a side the
 * mover needed its paid case against (no war, no battle between them, no Military Access), and each
 * raid on such a side's ground. Answering an attack is never an aggression.
 */
export function aggressionsOf(
  scenario: Scenario,
  start: GameState,
  moves: readonly Order[],
  raids: readonly { readonly by: FactionId; readonly subTerritoryId: SubTerritoryId }[]
): readonly Aggression[] {
  if (scenario.diplomacy?.consent === undefined) return [];
  const found = new Map<string, Aggression>();
  const note = (by: FactionId, against: FactionId): void => {
    if (by === against || hasMilitaryAccess(start, against, by)) return;
    if (caseGround(scenario, start, by, against) !== "made") return;
    found.set(`${by}|${against}`, { against, by });
  };
  for (const move of moves) {
    if (move.kind !== "move") continue;
    const stops = move.legs === undefined ? [move.to] : move.legs.map((leg) => leg.to);
    for (const stop of stops) for (const holder of holdersOf(scenario, start, stop)) note(move.factionId, holder);
  }
  for (const raid of raids) {
    const holder = start.subTerritories[raid.subTerritoryId]?.holder;
    if (holder !== undefined) note(raid.by, holder);
  }
  return [...found.values()];
}

/** Whether `by` may move against `against`. */
export function hasCase(
  scenario: Scenario,
  state: Pick<GameState, "diplomacy" | "fought">,
  by: FactionId,
  against: FactionId
): boolean {
  return caseGround(scenario, state, by, against) !== "none";
}

/** The sides holding any of a territory, its whole holder first. */
export function holdersOf(scenario: Scenario, state: GameState, territoryId: TerritoryId): readonly FactionId[] {
  const control = state.control[territoryId];
  const whole =
    control === undefined ? [] : control.kind === "controlled" ? [control.factionId] : [...control.factionIds];
  const parts = subTerritoriesOf(scenario, territoryId).flatMap((sub) => {
    const holder = state.subTerritories[sub.id]?.holder;
    return holder === undefined ? [] : [holder];
  });
  return [...new Set([...whole, ...parts])];
}

/** The sides in `territoryId` that `factionId` lacks a case against and that give it no Military Access. */
export function barredBy(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  territoryId: TerritoryId,
  holders: readonly FactionId[] = holdersOf(scenario, state, territoryId)
): readonly FactionId[] {
  if (scenario.diplomacy?.consent === undefined) return [];
  return holders.filter(
    (holder) =>
      holder !== factionId &&
      !hasCase(scenario, state, factionId, holder) &&
      !hasMilitaryAccess(state, holder, factionId)
  );
}

const refused = (against: FactionId): ValidationResult => ({
  ok: false,
  refusal: { against, code: "no-case-for-war" }
});

/**
 * The consent rule's verdict on an order: a move whose path enters, or an air mission that raids or
 * supports a battle in, ground held by a side the mover has no case against. Undefined: no view.
 */
export function consentVerdict(scenario: Scenario, state: GameState, order: Order): ValidationResult | undefined {
  if (scenario.diplomacy?.consent === undefined) return undefined;
  if (order.kind === "move") {
    const stops = order.legs === undefined ? [order.to] : order.legs.map((leg) => leg.to);
    for (const stop of stops) {
      const barred = barredBy(scenario, state, order.factionId, stop)[0];
      if (barred !== undefined) return refused(barred);
    }
    return undefined;
  }
  if (order.kind !== "air-mission") return undefined;
  const { mission } = order;
  if (mission.kind === "raid") {
    const sub = scenario.index.subTerritories.get(mission.subTerritoryId);
    const holder = state.subTerritories[mission.subTerritoryId]?.holder;
    if (sub === undefined || holder === undefined) return undefined;
    const barred = barredBy(scenario, state, order.factionId, sub.territoryId, [holder])[0];
    return barred === undefined ? undefined : refused(barred);
  }
  if (mission.kind !== "support") return undefined;
  const barred = barredBy(scenario, state, order.factionId, mission.territoryId)[0];
  return barred === undefined ? undefined : refused(barred);
}

/**
 * A side's request, queued during planning, to begin or to drop a case against another side. It is
 * private to the sender until the income step carries it out; sending it again replaces it, and
 * `undo` takes it back.
 */
export function requestCase(
  scenario: Scenario,
  state: GameState,
  sender: FactionId,
  against: FactionId,
  drop: boolean,
  undo: boolean
): { readonly ok: true; readonly state: GameState } | { readonly ok: false; readonly refusal: DiplomacyRefusal } {
  if (scenario.diplomacy?.consent === undefined) return { ok: false, refusal: { code: "no-consent-rule" } };
  if (!scenario.index.factions.has(against) || against === sender)
    return { ok: false, refusal: { code: "clause-party-unknown" } };
  const diplomacy = diplomacyOf(state);
  const others = (diplomacy.caseRequests ?? []).filter((entry) => !(entry.by === sender && entry.against === against));
  const request: CaseRequest = drop ? { against, by: sender, drop: true } : { against, by: sender };
  const caseRequests = undo ? others : [...others, request];
  const rest = omit(diplomacy, "caseRequests");
  return {
    ok: true,
    state: withDiplomacy(state, caseRequests.length === 0 ? rest : { ...rest, caseRequests })
  };
}

/** What the income step did with the cases: begun, made and dropped, for the turn's report. */
export interface CaseChanges {
  readonly begun: readonly WarCase[];
  readonly dropped: readonly WarCase[];
  readonly made: readonly WarCase[];
}

/**
 * The income step's part: carries out the queued requests, then each case still being made pays
 * its `cost` from its side's treasury, if it can, and counts the turn. A case already made, or one
 * the events of play have made, costs nothing more. Returns the new cases and treasuries.
 */
export function advanceCases(
  scenario: Scenario,
  start: GameState,
  diplomacy: DiplomacyState,
  treasuries: GameState["treasuries"],
  aggressions: readonly Aggression[] = []
): {
  readonly cases: readonly WarCase[];
  readonly changes: CaseChanges;
  readonly treasuries: GameState["treasuries"];
} {
  const rules = scenario.diplomacy?.consent;
  const before = diplomacy.cases ?? [];
  if (rules === undefined) return { cases: before, changes: { begun: [], dropped: [], made: [] }, treasuries };
  const begun: WarCase[] = [];
  const dropped: WarCase[] = [];
  const made: WarCase[] = [];
  let cases = [...before];
  for (const request of start.diplomacy?.caseRequests ?? []) {
    const known = cases.find((entry) => entry.by === request.by && entry.against === request.against);
    if (request.drop === true) {
      if (known === undefined) continue;
      cases = cases.filter((entry) => entry !== known);
      dropped.push(known);
    } else if (known === undefined && !hasCase(scenario, start, request.by, request.against)) {
      const entry: WarCase = { against: request.against, by: request.by, made: 0 };
      cases.push(entry);
      begun.push(entry);
    }
  }
  // Each victim, and its coalition and defensive partners, have their case against the aggressor at once.
  for (const { against: victim, by: aggressor } of aggressions) {
    const partners = (start.diplomacy?.pacts ?? [])
      .filter((pact) => (pact.type === "coalition" || pact.type === "defensive") && pact.members.includes(victim))
      .flatMap((pact) => pact.members);
    const answering: readonly [FactionId, "fought" | "ally"][] = [
      [victim, "fought"],
      ...[...new Set(partners)]
        .filter((partner) => partner !== victim && partner !== aggressor)
        .map((partner): [FactionId, "ally"] => [partner, "ally"])
    ];
    for (const [by, cause] of answering) {
      if (atWar(diplomacy, by, aggressor) || caseOf({ ...diplomacy, cases }, by, aggressor)?.cause !== undefined)
        continue;
      const entry: WarCase = { against: aggressor, by, cause, made: caseTurns(scenario, by) };
      cases = [...cases.filter((known) => !(known.by === by && known.against === aggressor)), entry];
      made.push(entry);
    }
  }
  const paid: Record<FactionId, Resources> = { ...treasuries };
  const payers = new Set<FactionId>();
  cases = cases.map((entry) => {
    const turns = caseTurns(scenario, entry.by);
    if (entry.made >= turns || hasCase(scenario, start, entry.by, entry.against)) return entry;
    const purse: Resources = paid[entry.by] ?? {};
    const cost = Object.entries(rules.cost) as [ResourceId, number][];
    if (!cost.every(([id, amount]) => (purse[id] ?? 0) >= amount)) return entry;
    paid[entry.by] = { ...purse, ...Object.fromEntries(cost.map(([id, amount]) => [id, (purse[id] ?? 0) - amount])) };
    payers.add(entry.by);
    const next: WarCase = { ...entry, made: entry.made + 1 };
    if (next.made >= turns) made.push(next);
    return next;
  });
  // Nothing paid: the treasuries are handed back as they came, so a quiet turn changes nothing.
  return { cases, changes: { begun, dropped, made }, treasuries: payers.size > 0 ? paid : treasuries };
}

/**
 * The treaties module's income step, after the treaties' own: carries out the queued case
 * requests, pays for and counts the cases being made, reports each case begun, made or dropped,
 * and clears the requests. A scenario without the rule only clears stray requests.
 */
export const casesAtIncome: Phase = (draft) => {
  const { scenario, start } = draft.input;
  const diplomacy = draft.areaState.diplomacy;
  if (diplomacy === undefined) return draft;
  const raids = draft.events.flatMap((event) =>
    event.kind === "raid" ? [{ by: event.order.factionId, subTerritoryId: event.subTerritoryId }] : []
  );
  const aggressions = aggressionsOf(scenario, start, draft.orders.valid, raids);
  const settled = advanceCases(scenario, start, diplomacy, draft.areaState.treasuries, aggressions);
  const outcomes: WarCaseOutcome[] = [
    ...settled.changes.dropped.map((entry) => caseOutcome(entry, "dropped")),
    ...settled.changes.begun.map((entry) => caseOutcome(entry, "begun")),
    ...settled.changes.made.map((entry) => caseOutcome(entry, "made"))
  ];
  const rest = omit(diplomacy, "caseRequests", "cases");
  const next: DiplomacyState = settled.cases.length === 0 ? rest : { ...rest, cases: settled.cases };
  if (
    outcomes.length === 0 &&
    diplomacy.caseRequests === undefined &&
    settled.treasuries === draft.areaState.treasuries
  )
    return draft;
  return {
    ...draft,
    areaState: { ...draft.areaState, diplomacy: next, treasuries: settled.treasuries },
    events: [...draft.events, ...outcomes]
  };
};

const caseOutcome = (entry: WarCase, step: WarCaseOutcome["step"]): WarCaseOutcome => ({
  against: entry.against,
  by: entry.by,
  kind: "war-case",
  step
});
