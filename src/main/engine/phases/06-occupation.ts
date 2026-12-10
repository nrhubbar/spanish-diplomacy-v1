import { draftBoard } from "../d20/crisis";
import { settleDepartures } from "../retreat";
import type { Phase } from "./draft";

/** Step 6: returns, retreats and surrenders after the territory battles. The partition presets' part. */
export const settleOccupation: Phase = (draft) => {
  const departures = settleDepartures(
    draft.input.scenario,
    draft.input.start,
    draft.armies,
    draft.front.leaving,
    draftBoard(draft)
  );
  return { ...draft, armies: departures.armies, settled: [...draft.settled, ...departures.settled] };
};
