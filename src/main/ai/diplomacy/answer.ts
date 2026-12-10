import { atWar } from "../../engine/diplomacy/trust";
import { diplomacyOf } from "../../engine/diplomacy/state";
import { neighborsOf } from "../../engine/lookup";
import type { AiDiplomacyRules, DraftBody, FactionId, TerritoryId } from "../../engine/types";
import { groundIncome, holderOfTerritory, motivesOf, strengthOf, trustIn, wantOf, type TreatyView } from "./facts";
import { scoreTreaty, verdictOf, type ScoreOptions } from "./score";
import type { Reason, Score } from "../../engine/types";

/**
 * Answering an ultimatum: sign it, or call the threat. The demand is scored like any treaty (the
 * clauses are ordinary). Against it the computer weighs the war it would be avoiding, which is
 * only as large as the threat is credible: how much force the sender has in reach of the ground it
 * names against what stands there, made likelier when the computer has little reason to trust it.
 * A threat that comes with no army beside it is a bluff and is called. Each ultimatum the sender
 * has already had a yes to, in the public ledger, makes the next one cost more: the same demand
 * is not yielded to every turn.
 */

const round = (value: number): number => Math.round(value * 100) / 100;

/** How much force `sender` has in or beside a territory, in thousands of men. */
function forceNear(view: TreatyView, sender: FactionId, territoryId: TerritoryId): number {
  const places = [territoryId, ...neighborsOf(view.scenario, territoryId).map((neighbor) => neighbor.territoryId)];
  return (
    Object.values(view.state.units)
      .filter((unit) => unit.factionId === sender && places.includes(unit.territoryId))
      .reduce((sum, unit) => sum + unit.strength, 0) / 1000
  );
}

/**
 * The chance the computer believes a threat will be carried out, 0 to 1. It rises with the force
 * the sender has beside the named ground against what stands there (at least a thousand men), and
 * is never more than the cap: one more unit does not make it certain. A little likelier where
 * the computer has little reason to trust the sender.
 */
export function credibility(
  view: TreatyView,
  sender: FactionId,
  me: FactionId,
  threat: TerritoryId | undefined
): number {
  const { ultimatum } = view.scenario.ai.diplomacy as AiDiplomacyRules;
  const trustFactor = 1 + 0.25 * (1 - trustIn(view, me, sender) / 100);
  if (threat === undefined) {
    const mine = strengthOf(view, me);
    const theirs = strengthOf(view, sender);
    return Math.min(ultimatum.credibilityCap, 0.3 * (theirs / (theirs + mine + 1)) * trustFactor);
  }
  const reach = forceNear(view, sender, threat);
  const standing = Math.max(1, standingK(view, me, threat));
  const ratio = reach / standing;
  return Math.min(
    ultimatum.credibilityCap,
    ultimatum.credibilityCap * (ratio / (ratio + ultimatum.forceScale)) * trustFactor
  );
}

const standingK = (view: TreatyView, side: FactionId, territoryId: TerritoryId): number =>
  Object.values(view.state.units)
    .filter((unit) => unit.factionId === side && unit.territoryId === territoryId)
    .reduce((sum, unit) => sum + unit.strength, 0) / 1000;

/** Ultimatums from `sender` that the public ledger shows `me` said yes to in the last turns; none while they are at war (a refusal then writes no war line). */
export function yieldedTo(view: TreatyView, sender: FactionId | undefined, me: FactionId, within: number): number {
  const diplomacy = diplomacyOf(view.state);
  const entries = (diplomacy.trust?.entries ?? []).filter(
    (entry) =>
      entry.to === me &&
      entry.turn >= view.state.turnNumber - within &&
      (sender === undefined ? entry.from !== me : entry.from === sender)
  );
  const bySide = new Map<FactionId, number>();
  for (const entry of entries) {
    const from = entry.from;
    if (from === undefined) continue;
    bySide.set(from, (bySide.get(from) ?? 0) + (entry.kind === "ultimatum" ? 1 : entry.kind === "war" ? -1 : 0));
  }
  let total = 0;
  for (const [from, count] of bySide) if (!atWar(diplomacy, from, me)) total += Math.max(0, count);
  return total;
}

export interface Answer {
  readonly score: Score;
  readonly sign: "close" | "refuse" | "sign";
}

/** The answer of `me` to an ultimatum draft, from its own view, with the reasons. */
export function answerUltimatum(
  view: TreatyView,
  me: FactionId,
  draft: Pick<DraftBody, "clauses" | "lifetime" | "parties" | "ultimatum"> & { readonly author?: FactionId },
  options: ScoreOptions = {}
): Answer {
  const rules = view.scenario.ai.diplomacy as AiDiplomacyRules;
  const sender = draft.author ?? draft.parties.find((party) => party !== me) ?? me;
  const base = scoreTreaty(view, me, draft, options);
  const threat = draft.ultimatum?.threat;
  const reasons: Reason[] = [...base.reasons];
  const believed = credibility(view, sender, me, threat);
  const motives = motivesOf(view.scenario, me);
  // What the war could cost it is the ground the threat names, if it holds it, and what a war costs anyway: nothing the demand itself asks counts here.
  const own = threat !== undefined && holderOfTerritory(view, threat) === me;
  const stake =
    rules.ultimatum.warBase + (own ? groundIncome(view, threat) * 5 + wantOf(view.scenario, motives, me, threat) : 0);
  const add = (reason: Reason): void => {
    const amount = round(reason.amount);
    if (amount !== 0) reasons.push({ ...reason, amount });
  };
  add({
    amount: believed * stake,
    code: believed < 0.25 ? "bluff-called" : "war-avoided",
    side: sender,
    ...(threat === undefined ? {} : { place: threat })
  });
  // Each yes makes the next dearer, the more so the more they are; others' demands it gave in to count for half; after enough it refuses outright.
  const same = yieldedTo(view, sender, me, rules.ultimatum.repeatTurns);
  const all = yieldedTo(view, undefined, me, rules.ultimatum.repeatTurns);
  const pressure = same + 0.5 * (all - same);
  add({ amount: -rules.ultimatum.repeatPenalty * pressure * pressure, code: "repeat-demand", side: sender });
  if (same >= rules.ultimatum.refuseAfter || all >= 2 * rules.ultimatum.refuseAfter)
    add({ amount: -rules.scorer.veto, code: "repeat-refuse", side: sender });
  const score = round(reasons.reduce((sum, reason) => sum + reason.amount, 0));
  return { score: { reasons, score }, sign: verdictOf(view.scenario, score) };
}
