import { draftState, type SystemState, type TurnDraft } from "../phases/draft";
import type { GameState } from "../types";

/**
 * A turn's draft as a whole board and back, so a treaty step can change the treasuries, the
 * holders and the control as one state and hand the change on to the steps that follow.
 */
export function boardOf(draft: TurnDraft): GameState {
  return draftState(draft);
}

export function withBoard(draft: TurnDraft, board: GameState): TurnDraft {
  const { cityControl, control } = board;
  const systems = Object.fromEntries(Object.entries(board).filter(([name]) => !boardOnly.has(name))) as SystemState;
  return { ...draft, control: { cityControl, control }, systems };
}

/** The parts of a board that are not the draft's systems. */
const boardOnly: ReadonlySet<string> = new Set(["cityControl", "control", "fortification", "turnNumber", "units"]);
