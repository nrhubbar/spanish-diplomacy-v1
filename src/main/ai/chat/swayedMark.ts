import { swayOf } from "../../engine/chat/tone";
import type { FactionId, GameState, Scenario } from "../../engine/types";

/**
 * The tone of talk a draft's author has earned with a computer on this board, at most 2 either way
 * (0 when the scenario has no voices or no one has spoken). The computer's own scorer takes it as
 * its `sway` option (`ai/diplomacy/mark.ts`), where it is the `talk` line of the score.
 */
export function swayFor(scenario: Scenario, state: GameState, computer: FactionId, author: FactionId): number {
  return scenario.voices === undefined ? 0 : swayOf(state.chat, scenario.voices, computer, author, state.turnNumber);
}
