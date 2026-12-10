import { evaluateVictory, victoryProgress } from "../victory";
import { draftState, type Phase } from "./draft";

/**
 * Step 12: victory, checked last, on the turn's final board. Each side's goal is judged;
 * a goal that ends the game, or the scenario's last turn, ends it. A
 * partitioned territory counts only when one faction holds all of it.
 */
export const checkVictory: Phase = (draft) => {
  const { scenario } = draft.input;
  const state = draftState(draft);
  const progress = victoryProgress(scenario, state);
  const result = evaluateVictory(scenario, state, progress);
  return { ...draft, victory: { progress, ...(result === undefined ? {} : { result }) } };
};
