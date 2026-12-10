import type {
  Clause,
  FactionId,
  GameState,
  Intent,
  Mark,
  ResourceId,
  Scenario,
  TreatyDraft,
  TrustRules
} from "../engine/types";
import { trustOf } from "../engine/diplomacy/trust";
import { diplomacyOf, withDiplomacy } from "../engine/diplomacy/state";
import type { RollSource } from "../engine/rolls";
import { swayFor } from "./chat/swayedMark";
import { markWithReasons, scoredNotices } from "./diplomacy/mark";

/**
 * A computer player's marks on drafts: a first, plain policy so that a treaty with a computer
 * party can be settled. It signs when the treaty takes nothing from it that it cannot pay, gives
 * away no more than it gets back, and asks it to keep no promise of its own. The real scorer, with reasons, is the diplomacy card's;
 * it replaces `computerMark` and keeps `markForComputers`.
 */

interface Sums {
  /** What the faction pays out and takes in, in points of any resource. */
  readonly concessions: number;
  readonly gains: number;
  readonly given: number;
  readonly received: number;
}

function sumsFor(clauses: readonly Clause[], factionId: FactionId): Sums {
  let [given, received, concessions, gains] = [0, 0, 0, 0];
  for (const clause of clauses) {
    switch (clause.type) {
      case "transfer":
      case "subsidy":
        if (clause.from === factionId) given += clause.amount;
        if (clause.to === factionId) received += clause.amount;
        break;
      case "act-for-me":
        if (clause.payer === factionId) given += clause.amount;
        if (clause.actor === factionId) received += clause.amount;
        break;
      case "hand-ground":
      case "give-item":
      case "passage":
        if (clause.from === factionId) concessions += 1;
        if (clause.to === factionId) gains += 1;
        break;
      default:
        break;
    }
  }
  return { concessions, gains, given, received };
}

function payNow(state: GameState, factionId: FactionId, clauses: readonly Clause[]): boolean {
  const needed = new Map<ResourceId, number>();
  for (const clause of clauses) {
    const paid =
      clause.type === "transfer" && clause.from === factionId
        ? clause
        : clause.type === "act-for-me" && clause.payer === factionId
          ? clause
          : undefined;
    if (paid !== undefined) needed.set(paid.resourceId, (needed.get(paid.resourceId) ?? 0) + paid.amount);
  }
  return [...needed].every(([resourceId, amount]) => (state.treasuries[factionId]?.[resourceId] ?? 0) >= amount);
}

/** A promise the faction itself would be the one to keep: until the real scorer, it never makes one. */
function promisesFrom(clauses: readonly Clause[], factionId: FactionId): boolean {
  return clauses.some((clause) => {
    switch (clause.type) {
      case "open-books":
        return clause.shown === factionId;
      case "leave-pact":
        return clause.party === factionId;
      case "joint-attack":
        return clause.attackers.includes(factionId);
      case "non-aggression":
        return clause.members.includes(factionId);
      default:
        return false;
    }
  });
}

const promises: ReadonlySet<Clause["type"]> = new Set([
  "non-aggression",
  "joint-attack",
  "act-for-me",
  "leave-pact",
  "open-books",
  "subsidy"
]);

/** Whether a faction trusts a side no more than its wary line: it then makes no promises with it. */
const wary = (state: GameState, rules: TrustRules, factionId: FactionId, others: readonly FactionId[]): boolean =>
  others.some((other) => other !== factionId && trustOf(rules, state.diplomacy ?? {}, factionId, other) <= rules.wary);

/**
 * Signed when the faction can pay what it promises, makes no promise itself and does not give away
 * more than it gets; otherwise Refused. An ultimatum is yielded to when its demand can be paid. A
 * faction that is wary of a party (trust at or below the scenario's line) refuses a treaty that
 * holds a promise, and still signs one that holds only binding clauses.
 */
export function standInMark(state: GameState, factionId: FactionId, draft: TreatyDraft, rules?: TrustRules): Mark {
  if (
    rules !== undefined &&
    draft.clauses.some((clause) => promises.has(clause.type)) &&
    wary(state, rules, factionId, draft.parties)
  )
    return "refused";
  if (draft.ultimatum !== undefined) return payNow(state, factionId, draft.clauses) ? "signed" : "refused";
  const sums = sumsFor(draft.clauses, factionId);
  return !promisesFrom(draft.clauses, factionId) &&
    payNow(state, factionId, draft.clauses) &&
    sums.given <= sums.received &&
    sums.concessions <= sums.gains
    ? "signed"
    : "refused";
}

/** The notices a computer player gives: it ends any pact or treaty with a side it has come to distrust (a first, plain policy). */
export function standInNotices(
  state: GameState,
  rules: TrustRules,
  computers: readonly FactionId[]
): readonly Intent[] {
  const diplomacy = state.diplomacy ?? { drafts: [], next: {}, treaties: [] };
  const found: Intent[] = [];
  for (const factionId of computers) {
    const agreements = [
      ...(diplomacy.pacts ?? []).map((pact) => ({ id: pact.id, members: pact.members })),
      ...diplomacy.treaties.map((treaty) => ({ id: treaty.id, members: treaty.parties }))
    ];
    for (const agreement of agreements) {
      const queued = (diplomacy.intents ?? []).some((intent) => intent.by === factionId && intent.id === agreement.id);
      if (agreement.members.includes(factionId) && !queued && wary(state, rules, factionId, agreement.members))
        found.push({ by: factionId, how: "notice", id: agreement.id });
    }
  }
  return found;
}

/**
 * A computer's mark on a draft: by the scorer when the scenario gives the computer players
 * diplomacy data (`ai.diplomacy`), else by the plain stand-in rule above.
 */
export function computerMark(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  draft: TreatyDraft,
  random?: () => number
): Mark {
  if (scenario.ai.diplomacy === undefined) return standInMark(state, factionId, draft, scenario.diplomacy?.trust);
  // Talk: the tone of what the draft's author said to this computer shifts its SCORE by up to 2 Funds, either way. The close-call band is 1, so it is
  // not only a close call that can tip: a firm decision within 2 points of the line can, too (a score of -1.5 with +2 signs three times in four; +1 with -2 never signs).
  // A veto cannot be tipped, and the shift is never more than 2.
  const sway = swayFor(scenario, state, factionId, draft.author);
  if (sway === 0) return markWithReasons(scenario, state, factionId, draft, random).mark;
  // Never a veto: a draft the computer would refuse outright (a promise with a side it distrusts, a gift above the cap, a pact partner to attack) is not tipped by talk.
  // The first reading takes no draw from the stream, so the stream stays where it would have been.
  const vetoed = markWithReasons(scenario, state, factionId, draft, () => 0.5).score.reasons.some((reason) =>
    reason.code.startsWith("veto-")
  );
  return markWithReasons(scenario, state, factionId, draft, random, vetoed ? {} : { sway }).mark;
}

/** The notices the computer players give: with a side they distrust, or where staying no longer pays. */
export function computerNotices(
  scenario: Scenario,
  state: GameState,
  computers: readonly FactionId[]
): readonly Intent[] {
  if (scenario.ai.diplomacy !== undefined) return scoredNotices(scenario, state, computers);
  const rules = scenario.diplomacy?.trust;
  return rules === undefined ? [] : standInNotices(state, rules, computers);
}

/**
 * The board with every unmarked draft party that a computer plays marked, and the notices it gives
 * queued. Drafts and marks a human made stay as they were. A close call is decided by the turn's
 * seeded stream when `rolls` is given (the service gives the resolution's), else by a draw that
 * depends on the board and the draft alone.
 */
export function markForComputers(
  scenario: Scenario,
  state: GameState,
  computers: readonly FactionId[],
  rolls?: RollSource
): GameState {
  const diplomacy = diplomacyOf(state);
  const notices = computerNotices(scenario, state, computers);
  if (diplomacy.drafts.length === 0 && notices.length === 0) return state;
  const index = (id: FactionId): number => scenario.factions.findIndex((faction) => faction.id === id);
  const streams = new Map<FactionId, () => number>();
  const streamOf = (id: FactionId): (() => number) | undefined => {
    if (rolls === undefined) return undefined;
    const known = streams.get(id) ?? rolls.computer(state.turnNumber, scenario.factions.length * 2 + index(id));
    streams.set(id, known);
    return known;
  };
  const drafts = diplomacy.drafts.map((draft): TreatyDraft => {
    const marks = { ...draft.marks };
    for (const id of draft.parties)
      if (computers.includes(id) && marks[id] === undefined)
        marks[id] = computerMark(scenario, state, id, draft, streamOf(id));
    return { ...draft, marks };
  });
  return withDiplomacy(state, { ...diplomacy, drafts, intents: [...(diplomacy.intents ?? []), ...notices] });
}
