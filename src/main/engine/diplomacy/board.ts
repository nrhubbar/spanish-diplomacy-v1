import { draftState, type AreaState, type TurnDraft } from "../phases/draft";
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
  const areaState = Object.fromEntries(Object.entries(board).filter(([name]) => !boardOnly.has(name))) as AreaState;
  return { ...draft, control: { cityControl, control }, areaState };
}

/** The parts of a board the draft holds apart from its area state. */
const boardOnly: ReadonlySet<string> = new Set(["cityControl", "control", "fortification", "turnNumber", "units"]);
