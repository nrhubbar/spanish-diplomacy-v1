import type { RollStreams } from "../dice";
import type { TurnDraft } from "../phases/draft";
import type { AirMissionOrder, UnitId, UnitState } from "../types";

/**
 * The air area's turn-only data (`TurnDraft.scratch.air`), passed between its own parts and to
 * the `combatModifiers` hook.
 */
export interface AirScratch {
  /**
   * Aircraft held out of the ground steps (3 to 8), as they stood after reveal. They come
   * back at step 9.
   */
  readonly aside: Readonly<Record<UnitId, UnitState>>;
  /** Fighters that flew Patrol, set at step 2; they join the air battles over their territory. */
  readonly patrols: readonly AirMissionOrder[];
  /** The turn's roll streams, set at step 2, so a battle's air battle rolls on the `air-battle` stream of its index. */
  readonly streams?: RollStreams;
  /** Aircraft that flew Air Support, set at step 2 and read by the battle hooks at step 5. */
  readonly support: readonly AirMissionOrder[];
}

export const emptyAirScratch: AirScratch = { aside: {}, patrols: [], support: [] };

/** The turn's air scratch, empty before step 1's part. */
export function airScratch(draft: TurnDraft): AirScratch {
  return draft.scratch.air ?? emptyAirScratch;
}
