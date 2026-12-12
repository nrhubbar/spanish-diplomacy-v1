import type { AiThresholds, Scenario } from "../../engine/types";

/** The cut-offs the computer players' treaty choices turn on, when a scenario names none. */
export const DEFAULT_AI_THRESHOLDS: AiThresholds = Object.freeze({
  coldTrust: 35,
  enemyLevel: 0.7,
  fearLevel: 0.3,
  friendTrust: 55,
  hatedLevel: 0.5,
  tradeItemOdds: 0.25,
  transferCap: 30,
  ultimatumOdds: 0.35,
  warmTrust: 65
});

/** The scenario's `ai.diplomacy.thresholds`, each number falling back to its default. */
export function aiThresholdsOf(scenario: Scenario): AiThresholds {
  return { ...DEFAULT_AI_THRESHOLDS, ...scenario.ai.diplomacy?.thresholds };
}
