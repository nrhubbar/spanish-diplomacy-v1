import type { ForceOffer, TargetOffer, TargetRequest } from "../../engine/actions";
import type { ReachableDefence } from "../../engine/d20/reach";
import type { FactionId, GameState, Refusal, Scenario, TerritoryId, UnitId } from "../../engine/types";
import type { PlanningSession } from "./draft";
import type { Plan } from "./plan";

/**
 * The engine's reach is costly and a card asks the same question several times a render (the
 * rows, the pins, the forecast): the last answers for a plan and a state are kept. Plans and states
 * are never changed in place, so a new one asks afresh.
 */

/** A question the planning screen asks the engine, by what it is about. */
export type Question =
  | { readonly kind: "targets"; readonly request: TargetRequest }
  | { readonly kind: "forces"; readonly target: TerritoryId }
  | { readonly kind: "reach"; readonly factionId: FactionId; readonly territoryId: TerritoryId }
  | { readonly kind: "blocks"; readonly target: TerritoryId };

/** What each kind of question is answered with. */
export interface Answers {
  readonly blocks: ReadonlyMap<UnitId, Refusal>;
  readonly forces: readonly ForceOffer[];
  readonly reach: ReachableDefence;
  readonly targets: readonly TargetOffer[];
}

/** One string per question, so the same question asked from two places shares its answer. */
function keyOf(question: Question): string {
  switch (question.kind) {
    case "targets": {
      const { request } = question;
      return request.kind === "fly"
        ? `targets|fly|${request.unitId}|${request.mission}`
        : `targets|${request.kind}|${request.from}|${request.unitIds.join(",")}`;
    }
    case "forces":
      return `forces|${question.target}`;
    case "reach":
      return `reach|${question.territoryId}|${question.factionId}`;
    case "blocks":
      return `blocks|${question.target}`;
  }
}

const answers = new WeakMap<Plan, { readonly found: Map<string, unknown>; readonly state: GameState }>();

/** The answer to a question for this plan and state: kept from before, or asked now and kept. */
export function remembered<Kind extends Question["kind"]>(
  scenario: Scenario,
  session: PlanningSession,
  question: Extract<Question, { readonly kind: Kind }>,
  ask: () => Answers[Kind]
): Answers[Kind] {
  const { plan } = session.draft;
  const { state } = session.game;
  let entry = answers.get(plan);
  if (entry?.state !== state) {
    entry = { found: new Map(), state };
    answers.set(plan, entry);
  }
  const key = `${session.factionId}|${scenario.id}|${keyOf(question)}`;
  if (entry.found.has(key)) return entry.found.get(key) as Answers[Kind];
  const answer = ask();
  entry.found.set(key, answer);
  return answer;
}
