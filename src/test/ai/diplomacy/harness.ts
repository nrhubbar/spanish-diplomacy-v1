import { diplomacyOf } from "../../../main/engine/diplomacy/state";
import type { Scenario } from "../../../main/engine/types";
import { promiseClauseTypes } from "../../../main/ai/diplomacy/score";
import { playComputerGame } from "../../../sim/engine";

/**
 * A deterministic fixture harness: all-computer games of a few turns, played through the real game
 * service (the simulator's own `playComputerGame`, not its script), with the diplomacy engine on,
 * measuring what the computer players did with it.
 */
export interface Tally {
  /** Distinct agreements (pacts formed, and treaties signed that hold a promise) that a computer broke. */
  readonly broken: number;
  /** The distinct broken agreements, by the kind of breach. */
  readonly kinds: Readonly<Record<string, number>>;
  readonly drafts: number;
  /** Pacts formed and treaties signed that hold a promise. */
  readonly formed: number;
  readonly milliseconds: number;
  readonly signed: number;
  readonly turns: number;
  readonly wars: number;
}

/** Promises that form a pact: counted once, as the pact. Every other promise is counted as the treaty that holds it. */
const formsPact = new Set(["non-aggression", "joint-attack"]);
const promises = new Set<string>(promiseClauseTypes);

export function play(scenario: Scenario, seeds: readonly number[], turns: number): Tally {
  const total = { broken: 0, kinds: {} as Record<string, number>, drafts: 0, formed: 0, milliseconds: 0, signed: 0, turns: 0, wars: 0 };
  for (const seed of seeds) {
    const refs = new Map<string, string>();
    const started = performance.now();
    playComputerGame(scenario, seed, turns, ({ result }) => {
      total.turns += 1;
      total.drafts += diplomacyOf(result.finalState).drafts.length;
      for (const outcome of result.outcomes) {
        if (outcome.kind === "pact-formed") total.formed += 1;
        else if (outcome.kind === "treaty-signed") {
          total.signed += 1;
          // A treaty that formed a pact is counted by its pact; a treaty with another promise (passage, subsidy, ...) once, as itself.
          if (!outcome.clauses.some((clause) => formsPact.has(clause.type)) && outcome.clauses.some((clause) => promises.has(clause.type))) total.formed += 1;
        } else if (outcome.kind === "promise-broken") refs.set(outcome.breach.ref, outcome.breach.kind);
        else if (outcome.kind === "war-declared") total.wars += 1;
      }
    });
    total.milliseconds += performance.now() - started;
    total.broken += refs.size;
    for (const kind of refs.values()) total.kinds[kind] = (total.kinds[kind] ?? 0) + 1;
  }
  return total;
}
