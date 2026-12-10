import { checkClauses, type ClauseContext } from "../../engine/diplomacy/clauses";
import type { Clause, DraftBody, FactionId } from "../../engine/types";
import type { TreatyView } from "./facts";
import { scoreTreaty, verdictOf, type ScoreOptions } from "./score";
import type { Edit, Suggestion, SuggestionCode } from "../../engine/types";

/**
 * "What would it take?": for a draft a computer party would not sign, the smallest changes, on the
 * asker's side, that make its score pass. Each is a structured edit a screen can apply, with a
 * plain code for its reason. It reads only what the computer's own scoring reads (its view, the
 * public ledger), and every edit it lists is checked by scoring the edited draft: it would sign.
 */

/** The draft with one edit applied. */
export function applyEdit(draft: DraftBody, edit: Edit): DraftBody {
  switch (edit.kind) {
    case "add":
      return { ...draft, clauses: [...draft.clauses, edit.clause] };
    case "raise":
      return { ...draft, clauses: draft.clauses.map((clause, index) => (index === edit.index ? edit.clause : clause)) };
    case "drop":
      return { ...draft, clauses: draft.clauses.filter((_, index) => index !== edit.index) };
    case "lifetime":
      return { ...draft, lifetime: edit.lifetime };
  }
}

export interface SuggestOptions extends ScoreOptions {
  /** The side that asks, whose payments and promises are suggested: the first party that is not the computer when absent. */
  readonly asker?: FactionId;
  /** The most suggestions listed. */
  readonly most?: number;
}

const order: readonly SuggestionCode[] = [
  "shorter",
  "longer",
  "drop-clause",
  "add-trade",
  "add-books",
  "add-promise",
  "raise-payment",
  "add-payment"
];

/** Whether the draft stands under the engine's own clause rules, as the computer sees the board. */
function valid(view: TreatyView, draft: DraftBody): boolean {
  const rules = view.scenario.diplomacy;
  if (rules === undefined || draft.clauses.length === 0 || draft.clauses.length > rules.limits.maxClauses) return false;
  const context: ClauseContext = {
    lifetime: draft.lifetime,
    parties: draft.parties,
    rules,
    scenario: view.scenario,
    state: view.state,
    viewer: view.self
  };
  return checkClauses(context, draft.clauses) === undefined;
}

export function whatWouldItTake(
  view: TreatyView,
  faction: FactionId,
  draft: DraftBody,
  options: SuggestOptions = {}
): readonly Suggestion[] {
  const rules = view.scenario.diplomacy;
  if (rules === undefined || view.scenario.ai.diplomacy === undefined) return [];
  // A draft outside the scenario's own limits has nothing to suggest, and no work is done on it.
  if (
    !Number.isInteger(draft.lifetime) ||
    draft.lifetime < 1 ||
    draft.lifetime > rules.limits.maxLifetime ||
    draft.clauses.length > rules.limits.maxClauses ||
    draft.parties.length > rules.limits.maxParties
  )
    return [];
  const scored = (candidate: DraftBody): number => scoreTreaty(view, faction, candidate, options).score;
  const signs = (candidate: DraftBody): boolean =>
    verdictOf(view.scenario, scored(candidate)) === "sign" && valid(view, candidate);
  if (verdictOf(view.scenario, scored(draft)) === "sign") return [];
  const asker = options.asker ?? draft.parties.find((party) => party !== faction);
  const found: Suggestion[] = [];
  const offer = (code: SuggestionCode, edit: Edit): void => {
    const next = applyEdit(draft, edit);
    if (signs(next)) found.push({ body: next, code, edit, score: scored(next) });
  };

  // Lifetime: the nearest passing length each way.
  for (const lifetime of [
    ...Array.from({ length: draft.lifetime - 1 }, (_, i) => draft.lifetime - 1 - i),
    ...Array.from({ length: rules.limits.maxLifetime - draft.lifetime }, (_, i) => draft.lifetime + 1 + i)
  ]) {
    const code = lifetime < draft.lifetime ? "shorter" : "longer";
    if (!found.some((entry) => entry.code === code)) offer(code, { kind: "lifetime", lifetime });
  }
  // Drop a clause.
  if (draft.clauses.length > 1)
    draft.clauses.forEach((_, index) => {
      offer("drop-clause", { index, kind: "drop" });
    });

  if (asker !== undefined) {
    const resourceId = rules.trade.resourceId;
    const payment = (amount: number, index?: number): Clause => {
      const old = index === undefined ? undefined : draft.clauses[index];
      return {
        amount,
        from: asker,
        resourceId: old !== undefined && "resourceId" in old ? old.resourceId : resourceId,
        to: faction,
        type: old?.type === "subsidy" ? "subsidy" : "transfer"
      };
    };
    // Raise a payment the asker already offers, or add one.
    const raised = draft.clauses.findIndex(
      (clause) =>
        (clause.type === "transfer" || clause.type === "subsidy") && clause.from === asker && clause.to === faction
    );
    const candidate = (amount: number): DraftBody =>
      applyEdit(
        draft,
        raised >= 0
          ? { clause: payment(amount, raised), index: raised, kind: "raise" }
          : { clause: payment(amount), kind: "add" }
      );
    // No more than the engine lets the asker give (the gift cap, the clause limits).
    const room = highestPassing(rules.limits.maxAmount, (amount) => valid(view, candidate(amount)));
    const lowest = room === undefined ? undefined : lowestPassing(room, (amount) => signs(candidate(amount)));
    if (lowest !== undefined) {
      const edit: Edit =
        raised >= 0
          ? { clause: payment(lowest, raised), index: raised, kind: "raise" }
          : { clause: payment(lowest), kind: "add" };
      offer(raised >= 0 ? "raise-payment" : "add-payment", edit);
    }
    // Something else the asker can add: a trade agreement, a promise of peace, an open book.
    const trade: Clause = { a: asker, b: faction, type: "trade-agreement" };
    const peace: Clause = { members: [asker, faction], type: "non-aggression" };
    const books: Clause = { shown: asker, type: "open-books", viewer: faction };
    if (!draft.clauses.some((clause) => clause.type === "trade-agreement"))
      offer("add-trade", { clause: trade, kind: "add" });
    if (!draft.clauses.some((clause) => clause.type === "non-aggression"))
      offer("add-promise", { clause: peace, kind: "add" });
    if (!draft.clauses.some((clause) => clause.type === "open-books"))
      offer("add-books", { clause: books, kind: "add" });
  }
  found.sort((a, b) => order.indexOf(a.code) - order.indexOf(b.code) || b.score - a.score);
  const seen = new Set<string>();
  return found
    .filter((entry) => {
      const key = JSON.stringify(entry.edit);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, options.most ?? 5);
}

/** The smallest whole amount from 1 to `high` that passes, searching as if more always helps (the edit is checked at the end). */
function lowestPassing(high: number, passes: (amount: number) => boolean): number | undefined {
  if (!passes(high)) return undefined;
  let [low, top] = [1, high];
  while (low < top) {
    const middle = Math.floor((low + top) / 2);
    if (passes(middle)) top = middle;
    else low = middle + 1;
  }
  return low;
}

/** The largest whole amount from 1 to `high` that passes, searching as if a smaller one always does. */
function highestPassing(high: number, passes: (amount: number) => boolean): number | undefined {
  if (!passes(1)) return undefined;
  let [low, top] = [1, high];
  while (low < top) {
    const middle = Math.ceil((low + top) / 2);
    if (passes(middle)) low = middle;
    else top = middle - 1;
  }
  return low;
}
