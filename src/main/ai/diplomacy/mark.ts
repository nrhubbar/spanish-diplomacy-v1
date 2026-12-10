import { diplomacyOf } from "../../engine/diplomacy/state";
import type { RandomSource } from "../../engine/random";
import { sha256 } from "../../engine/sha256";
import type { FactionId, GameState, Intent, Mark, Scenario, TreatyDraft } from "../../engine/types";
import { answerUltimatum } from "./answer";
import { treatyViewFor } from "./facts";
import { decide, scoreTreaty, type ScoreOptions } from "./score";
import { stayScore } from "./keep";
import type { Score } from "../../engine/types";

/**
 * A computer player's marks and notices, by the scorer. A treaty is signed when its score is
 * positive and refused otherwise; a close call is left to the seeded stream. An ultimatum is
 * answered by weighing its demand against the war (`answer.ts`). A computer that has come to
 * distrust a side, or whose agreement no longer pays, gives the notice that ends it cleanly.
 */

/** A draw from nothing but the board and the draft, for a caller with no roll stream: the same inputs give the same number. */
function hashed(state: GameState, factionId: FactionId, draft: TreatyDraft): RandomSource {
  let drawn = 0;
  return () => {
    const word = Number.parseInt(
      sha256(`${String(state.turnNumber)}|${factionId}|${draft.id}|${String(draft.revision)}|${String(drawn)}`).slice(
        0,
        8
      ),
      16
    );
    drawn += 1;
    return word / 0x100000000;
  };
}

/** The score a computer gives a draft, from its own view, and how it would mark it with a draw. */
export function markWithReasons(
  scenario: Scenario,
  state: GameState,
  factionId: FactionId,
  draft: TreatyDraft,
  random: RandomSource = hashed(state, factionId, draft),
  options: ScoreOptions = {}
): { readonly mark: Mark; readonly score: Score } {
  const view = treatyViewFor(scenario, state, factionId);
  // It reads the draft as its own view shows it: its attached orders are the author's alone.
  const seen = diplomacyOf(view.state).drafts.find((candidate) => candidate.id === draft.id) ?? draft;
  if (draft.ultimatum !== undefined) {
    const answer = answerUltimatum(view, factionId, { ...seen, author: draft.author }, options);
    return { mark: decide(scenario, answer.score.score, random), score: answer.score };
  }
  const score = scoreTreaty(view, factionId, seen, options);
  return { mark: decide(scenario, score.score, random), score };
}

/** The notices a computer gives: on an agreement with a side it distrusts, or that no longer pays it. */
export function scoredNotices(
  scenario: Scenario,
  state: GameState,
  computers: readonly FactionId[]
): readonly Intent[] {
  const rules = scenario.ai.diplomacy;
  const trust = scenario.diplomacy?.trust;
  if (rules === undefined || trust === undefined) return [];
  const found: Intent[] = [];
  for (const factionId of computers) {
    const view = treatyViewFor(scenario, state, factionId);
    const diplomacy = diplomacyOf(view.state);
    const queued = (diplomacyOf(state).intents ?? [])
      .filter((intent) => intent.by === factionId)
      .map((intent) => intent.id);
    const agreements = [
      ...(diplomacy.pacts ?? [])
        .filter(
          (pact) =>
            pact.type !== "aggression" &&
            pact.members.includes(factionId) &&
            pact.notices?.some((notice) => notice.by === factionId) !== true
        )
        .map((pact) => ({ id: pact.id, members: pact.members })),
      ...diplomacy.treaties
        .filter(
          (treaty) =>
            treaty.parties.includes(factionId) &&
            (diplomacy.pacts ?? []).every((pact) => pact.treatyId !== treaty.id) &&
            treaty.notice === undefined &&
            treaty.endTurn >= state.turnNumber &&
            treaty.clauses.some((clause) => ongoing.has(clause.type))
        )
        .map((treaty) => ({ id: treaty.id, members: treaty.parties }))
    ];
    for (const agreement of agreements) {
      if (queued.includes(agreement.id)) continue;
      const distrust = agreement.members.some(
        (other) =>
          other !== factionId &&
          (diplomacy.trust?.values[`${factionId}>${other}`] ??
            trust.start.find((entry) => entry.from === factionId && entry.to === other)?.value ??
            trust.base) <= trust.wary
      );
      if (distrust || stayScore(view, factionId, agreement.id) <= rules.breaks.noticeBelow)
        found.push({ by: factionId, how: "notice", id: agreement.id });
    }
  }
  return found;
}

/** Clauses that keep running after the reveal, so there is something to give notice of. */
const ongoing: ReadonlySet<string> = new Set(["trade-agreement", "subsidy", "non-aggression", "passage", "open-books"]);
