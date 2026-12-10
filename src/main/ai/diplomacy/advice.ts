import type { DraftBody, FactionId, GameState, Reason, Scenario, Suggestion, Verdict } from "../../engine/types";
import { answerUltimatum } from "./answer";
import { treatyViewFor } from "./facts";
import { scoreTreaty, verdictOf } from "./score";
import { whatWouldItTake } from "./suggest";

/**
 * What one computer player says to a draft, from ITS OWN view of the board. This is the only way
 * a screen may show a computer's score: a client's own view lacks what the computer knows (its
 * secret pacts and treaties), so the score computed there would differ. Run it where the whole
 * game is held (the host); it returns the one computer's reasons and suggestions and nothing of
 * any other seat.
 */
export interface ComputerAdvice {
  readonly faction: FactionId;
  readonly reasons: readonly Reason[];
  readonly score: number;
  readonly suggestions: readonly Suggestion[];
  readonly verdict: Verdict;
}

export function adviseComputer(
  scenario: Scenario,
  state: GameState,
  faction: FactionId,
  body: DraftBody,
  asker: FactionId
): ComputerAdvice {
  const view = treatyViewFor(scenario, state, faction);
  const scored =
    body.ultimatum === undefined
      ? scoreTreaty(view, faction, body)
      : answerUltimatum(view, faction, { ...body, author: asker }).score;
  const verdict = verdictOf(scenario, scored.score);
  return {
    faction,
    reasons: scored.reasons,
    score: scored.score,
    suggestions:
      verdict === "sign" || body.ultimatum !== undefined ? [] : whatWouldItTake(view, faction, body, { asker }),
    verdict
  };
}

/**
 * What a person who asked is shown of a computer's answer: the band (sign, close or refuse), the
 * reasons that rest on public facts, each only for or against, and what would change it. No number
 * and nothing that rests on what only the computer knows (a secret pact, its own secret treaties):
 * such a reason is left out, and where the public reasons alone would have let it sign, one
 * generic reason takes their place ("They have their own reasons."). So the answer is the same
 * whether or not the computer holds a secret it has not told.
 */
export interface AskerAdvice {
  readonly faction: FactionId;
  readonly reasons: readonly Reason[];
  readonly suggestions: readonly Omit<Suggestion, "score">[];
  readonly verdict: Verdict;
}

export function forAsker(scenario: Scenario, advice: ComputerAdvice): AskerAdvice {
  const open = advice.reasons.filter((reason) => reason.private !== true);
  const band = scenario.ai.diplomacy?.scorer.closeCall ?? 0;
  const openScore = open.reduce((sum, reason) => sum + reason.amount, 0);
  const sayless: Reason[] = open.map((reason) => ({
    amount: reason.amount < 0 ? -1 : 1,
    code: reason.code,
    ...(reason.clause === undefined ? {} : { clause: reason.clause }),
    ...(reason.kind === undefined ? {} : { kind: reason.kind }),
    ...(reason.place === undefined ? {} : { place: reason.place }),
    ...(reason.side === undefined ? {} : { side: reason.side })
  }));
  if (advice.verdict !== "sign" && openScore >= band && openScore > 0) sayless.push({ amount: -1, code: "private" });
  return {
    faction: advice.faction,
    reasons: sayless,
    suggestions: advice.suggestions.map(({ body, code, edit }) => ({ body, code, edit })),
    verdict: advice.verdict
  };
}
