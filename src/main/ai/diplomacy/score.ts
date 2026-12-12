import { checkGiftCap } from "../../engine/diplomacy/clauses";
import { requireAiProfile } from "../../engine/lookup";
import type { AiDiplomacyRules, Clause, DraftBody, FactionId, ResourceId, TerritoryId } from "../../engine/types";
import type { VictoryProgress } from "../../engine/types";
import { goalOf, victoryProgress, victoryThresholds } from "../../engine/victory";
import { goalStandings, reachesWith } from "../alarm";
import {
  armiesBeside,
  armiesThatReach,
  breaksBy,
  holderOfTerritory,
  leaderBrake,
  motivesOf,
  neutralMotives,
  pactBetween,
  trustIn,
  warBetween,
  type TreatyView
} from "./facts";
import type { Reason, Score, Verdict } from "../../engine/types";
import { entriesFor, hostility, type Entry, type Terms } from "./value";
import { aiThresholdsOf } from "./thresholds";

/**
 * The treaty scorer: what a whole draft is worth to one computer party, in Funds, from that
 * party's own view (its own view of the board, the public trust ledger and pacts), as a list of
 * reasons that add up to the score. It is a pure function of the view and the draft: the same
 * inputs give the same score, and nothing random is drawn here. The score only says whether it
 * will sign, not whether it will keep its word; trust is a line of its own.
 *
 *   score = what each clause is worth to it
 *         + trust and breach risk on the promises made to it
 *         - the vetoes (a promise with a side it distrusts, a gift above the cap, a pact partner it would attack)
 *         - the leader brake
 *         - its margin (+ a little for the tone of talk)
 */

/** Optional inputs: the tone of recent talk with the proposer (at most 2 either way, from the chat engine). */
export interface ScoreOptions {
  readonly sway?: number;
}

const round = (value: number): number => Math.round(value * 100) / 100;

/** The promises: a clause that holds a side to what it will do, which can be broken (a passage can be abused or revoked). The one list the scorer's wary rule and the break-rate harness both read. */
export const promiseClauseTypes: readonly Clause["type"][] = [
  "non-aggression",
  "joint-attack",
  "act-for-me",
  "leave-pact",
  "open-books",
  "subsidy",
  "passage"
];
const promiseTypes: ReadonlySet<Clause["type"]> = new Set(promiseClauseTypes);

/** Who this side distrusts so far that it refuses promises with them (trust at or below the scenario's wary line). */
function wary(view: TreatyView, faction: FactionId, parties: readonly FactionId[]): readonly FactionId[] {
  const line = view.scenario.diplomacy?.trust.wary ?? 0;
  return parties.filter((party) => party !== faction && trustIn(view, faction, party) <= line);
}

/** A faction's score for a draft, with its reasons. `view` must be that faction's own. */
export function scoreTreaty(
  view: TreatyView,
  faction: FactionId,
  draft: Pick<DraftBody, "clauses" | "lifetime" | "parties">,
  options: ScoreOptions = {}
): Score {
  if (view.self !== faction) throw new Error("A computer player scores a treaty from its own view only.");
  const rules = view.scenario.ai.diplomacy;
  if (rules === undefined) throw new Error("The scenario has no computer player diplomacy.");
  const { scorer } = rules;
  const motives = motivesOf(view.scenario, faction);
  const terms: Terms = { clauses: draft.clauses, turns: Math.min(draft.lifetime, scorer.horizon) };
  const reasons: Reason[] = [];
  const add = (reason: Reason): void => {
    const amount = round(reason.amount);
    if (amount !== 0) reasons.push({ ...reason, amount });
  };

  const own = entriesFor(view, terms, faction, motives);
  const promised = new Map<FactionId, number>();
  for (const entry of own) {
    add({
      amount: entry.amount,
      clause: entry.clause,
      code: entry.code,
      kind: entry.kind,
      ...(entry.place === undefined ? {} : { place: entry.place }),
      ...(entry.promiser === undefined ? {} : { side: entry.promiser })
    });
    if (entry.promiser !== undefined && entry.amount > 0)
      promised.set(entry.promiser, (promised.get(entry.promiser) ?? 0) + entry.amount);
  }

  // Trust: a promise made to it is worth what it believes it, scaled by its temperament; breaks in the public ledger make it worth less.
  for (const [side, worth] of promised) {
    const belief = trustIn(view, faction, side) / 100;
    add({ amount: worth * (motives.temperament.promises * belief - 1), code: "promise-trust", side });
    const risk = Math.min(scorer.riskCap, scorer.riskPerBreak * breaksBy(view, side));
    add({ amount: -worth * risk * motives.temperament.promises * belief, code: "breach-risk", side });
  }

  vetoes(view, faction, draft, rules, add);
  leader(view, faction, draft, terms, rules, add);

  const patron = motives.patron;
  if (patron !== undefined && draft.parties.includes(patron) && patron !== faction)
    add({ amount: scorer.patronBonus, code: "patron", side: patron });
  add({ amount: -motives.temperament.margin, code: "margin" });
  if (options.sway !== undefined) add({ amount: Math.max(-2, Math.min(2, options.sway)), code: "talk" });
  return { reasons, score: round(reasons.reduce((sum, reason) => sum + reason.amount, 0)) };
}

function vetoes(
  view: TreatyView,
  faction: FactionId,
  draft: Pick<DraftBody, "clauses" | "lifetime" | "parties">,
  rules: AiDiplomacyRules,
  add: (reason: Reason) => void
): void {
  const { veto, warPenalty } = rules.scorer;
  const promises = draft.clauses.some((clause) => promiseTypes.has(clause.type));
  if (promises) for (const side of wary(view, faction, draft.parties)) add({ amount: -veto, code: "veto-wary", side });
  for (const side of draft.parties) {
    if (side === faction || !warBetween(view, faction, side)) continue;
    const peace = draft.clauses.some(
      (clause) => clause.type === "non-aggression" && clause.members.includes(faction) && clause.members.includes(side)
    );
    if (!peace) add({ amount: -warPenalty, code: "war", side });
  }
  // The treaty would not stand: a gift above the cap fails at reveal, so it never signs it.
  const rulesOfScenario = view.scenario.diplomacy;
  if (
    rulesOfScenario !== undefined &&
    checkGiftCap(
      {
        lifetime: draft.lifetime,
        parties: draft.parties,
        rules: rulesOfScenario,
        scenario: view.scenario,
        state: view.state,
        viewer: undefined
      },
      draft.clauses
    ) !== undefined
  )
    add({ amount: -veto, code: "veto-gift-cap" });
  // An attack it is paid or promised to make on a side it shares a pact with is a promise it would break.
  // A secret pact is not named: the refusal says only that it will not take part.
  draft.clauses.forEach((clause, index) => {
    const aimed =
      clause.type === "joint-attack" && clause.attackers.includes(faction)
        ? clause.territoryId
        : clause.type === "act-for-me" && clause.actor === faction && clause.action.kind !== "stay-out"
          ? clause.action.territoryId
          : undefined;
    const holder = aimed === undefined ? undefined : holderOfTerritory(view, aimed);
    const pact = holder === undefined || holder === faction ? undefined : pactBetween(view, faction, holder);
    if (holder !== undefined && pact !== undefined)
      add({
        amount: -veto,
        clause: index,
        code: "veto-pact",
        kind: clause.type,
        ...(pact.secret === true ? { private: true as const } : { side: holder })
      });
  });
  cannotPay(view, faction, draft, veto, add);
  keepsWhatItMust(view, faction, draft, veto, add);
  duties(view, faction, draft, veto, add);
}

/** A payment due at reveal that its own treasury (it sees it) cannot meet: the treaty would fail, and a poor side must not sign a demand to be rid of a threat. */
function cannotPay(
  view: TreatyView,
  faction: FactionId,
  draft: Pick<DraftBody, "clauses">,
  veto: number,
  add: (reason: Reason) => void
): void {
  const due = new Map<ResourceId, number>();
  for (const clause of draft.clauses) {
    if (clause.type === "transfer" && clause.from === faction)
      due.set(clause.resourceId, (due.get(clause.resourceId) ?? 0) + clause.amount);
    if (clause.type === "act-for-me" && clause.payer === faction)
      due.set(clause.resourceId, (due.get(clause.resourceId) ?? 0) + clause.amount);
  }
  // An author estimating another side's answer cannot see its treasury, and does not guess at it.
  const held = view.state.treasuries[faction];
  if (held === undefined) return;
  for (const [resourceId, amount] of due)
    if ((held[resourceId] ?? 0) < amount) add({ amount: -veto, code: "veto-poor" });
}

/** The ground a side must hold: its objectives and its seat. */
const mustHold = (view: TreatyView, faction: FactionId): ReadonlySet<TerritoryId> => {
  const entry = view.scenario.index.factions.get(faction);
  return new Set([
    ...(entry?.objectiveTerritoryIds ?? []),
    ...(entry?.seatTerritoryId === undefined ? [] : [entry.seatTerritoryId])
  ]);
};

/**
 * Vetoes whatever it is paid: handing over its own objectives or its seat,
 * and handing a side the ground that would give it the victory. These are not weighed against a
 * threat or a price.
 */
function keepsWhatItMust(
  view: TreatyView,
  faction: FactionId,
  draft: Pick<DraftBody, "clauses" | "lifetime" | "parties">,
  veto: number,
  add: (reason: Reason) => void
): void {
  const held = mustHold(view, faction);
  const { territories: threshold } = victoryThresholds(view.scenario);
  const progress = victoryProgress(view.scenario, view.state);
  draft.clauses.forEach((clause, index) => {
    if (clause.type === "hand-ground" && clause.from === faction && held.has(clause.territoryId)) {
      add({ amount: -veto, clause: index, code: "veto-keep", kind: clause.type });
    }
    // Access covers every territory it holds: never to a side it counts an enemy.
    if (
      clause.type === "passage" &&
      clause.from === faction &&
      hostility(view, faction, clause.to) >= aiThresholdsOf(view.scenario).enemyLevel
    ) {
      add({ amount: -veto, clause: index, code: "veto-keep", kind: clause.type });
    }
    if (
      clause.type === "hand-ground" &&
      clause.from === faction &&
      handsVictory(view, draft, clause.to, threshold, progress)
    ) {
      add({ amount: -veto, clause: index, code: "veto-victory", kind: clause.type, side: clause.to });
    }
  });
}

/**
 * Whether the draft's ground handed to the side would give it the game: carry it to its goal
 *, or, for a side without one, to the territory share.
 */
function handsVictory(
  view: TreatyView,
  draft: Pick<DraftBody, "clauses">,
  to: FactionId,
  threshold: number,
  progress: readonly VictoryProgress[]
): boolean {
  const handed = draft.clauses.flatMap((other) =>
    other.type === "hand-ground" && other.to === to ? [other.territoryId] : []
  );
  if (goalOf(view.scenario, to) === undefined) {
    // A draft may come from a player: a territory it names is checked only when it is signed.
    const counted = handed.filter((id) => view.scenario.index.territories.get(id)?.countsForVictory === true).length;
    const have = progress.find((entry) => entry.factionId === to)?.territoriesControlled ?? 0;
    return have + counted >= threshold && have < threshold;
  }
  const standing = goalStandings(view.scenario, view.state).find((entry) => entry.factionId === to);
  return standing !== undefined && reachesWith(view.scenario, view.state, standing, handed);
}

/** A duty it could not carry out it does not take: a promised attack needs two armies that can march there, a defensive pact two beside its members' ground. */
function duties(
  view: TreatyView,
  faction: FactionId,
  draft: Pick<DraftBody, "clauses" | "lifetime" | "parties">,
  veto: number,
  add: (reason: Reason) => void
): void {
  // A side that holds (`stance: "hold"`) never attacks or raids, so it takes no such duty on.
  const holds = requireAiProfile(view.scenario, faction).stance === "hold";
  draft.clauses.forEach((clause, index) => {
    const short =
      (clause.type === "joint-attack" &&
        clause.attackers.includes(faction) &&
        (holds || armiesThatReach(view, faction, clause.territoryId) < dutyMargin)) ||
      (clause.type === "act-for-me" &&
        clause.actor === faction &&
        clause.action.kind !== "stay-out" &&
        (holds || armiesThatReach(view, faction, clause.action.territoryId) < 1)) ||
      (clause.type === "non-aggression" &&
        clause.pact === "defensive" &&
        clause.members.includes(faction) &&
        armiesBeside(view, faction, clause.members) < dutyMargin);
    if (short) add({ amount: -veto, clause: index, code: "veto-duty", kind: clause.type });
  });
}

/** Armies a duty needs: one to carry it out and one spare. */
export const dutyMargin = 2;

/** The brake on whoever is far ahead: its gain from the treaty, its place at the table, and a bonus for aiming at it. */
function leader(
  view: TreatyView,
  faction: FactionId,
  draft: Pick<DraftBody, "clauses" | "lifetime" | "parties">,
  terms: Terms,
  rules: AiDiplomacyRules,
  add: (reason: Reason) => void
): void {
  const brake = leaderBrake(view, faction);
  if (brake === undefined) return;
  const { factionId: leading, strength } = brake;
  if (draft.parties.includes(leading)) {
    const gained = entriesFor(view, terms, leading, neutralMotives)
      .filter((entry: Entry) => entry.amount > 0)
      .reduce((sum, entry) => sum + entry.amount, 0);
    add({ amount: -rules.leader.gain * strength * gained, code: "leader-gain", side: leading });
    add({ amount: -rules.leader.coldness * strength, code: "leader-cold", side: leading });
  }
  draft.clauses.forEach((clause, index) => {
    const aimed =
      clause.type === "joint-attack" && clause.attackers.includes(faction)
        ? clause.territoryId
        : clause.type === "act-for-me" && clause.payer === faction && clause.action.kind !== "stay-out"
          ? clause.action.territoryId
          : undefined;
    if (aimed !== undefined && holderOfTerritory(view, aimed) === leading)
      add({
        amount: rules.leader.aimed * strength,
        clause: index,
        code: "leader-aimed",
        kind: clause.type,
        side: leading
      });
  });
}

/** What a score means: sign, refuse, or too close to call (decided by the seeded stream). */
export function verdictOf(scenario: TreatyView["scenario"], score: number): Verdict {
  const band = scenario.ai.diplomacy?.scorer.closeCall ?? 0;
  return score >= band && score > 0 ? "sign" : score <= -band ? "refuse" : "close";
}

/** Signs or refuses: the verdict, with a close call decided by one draw from the seeded stream (the more it scores, the likelier a yes). */
export function decide(scenario: TreatyView["scenario"], score: number, random: () => number): "refused" | "signed" {
  const verdict = verdictOf(scenario, score);
  if (verdict !== "close") return verdict === "sign" ? "signed" : "refused";
  const band = scenario.ai.diplomacy?.scorer.closeCall ?? 1;
  return random() < 0.5 + score / (2 * Math.max(band, 1e-9)) ? "signed" : "refused";
}

/**
 * What an author thinks another side would score a draft at, from the author's own view and the
 * other side's motives (which are scenario data). An estimate only: the side marks by its own view.
 */
export function estimateTreaty(
  view: TreatyView,
  other: FactionId,
  draft: Pick<DraftBody, "clauses" | "lifetime" | "parties">,
  options: ScoreOptions = {}
): Score {
  return scoreTreaty({ ...view, self: other }, other, draft, options);
}
