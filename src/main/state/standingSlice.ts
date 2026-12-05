import { createSlice } from "@reduxjs/toolkit";
import type { UnitId } from "../engine/types";
import { beginPlanning, digInUnits, endTurn, exitGame, removeFromPlan, startGame, startNextTurn } from "./gameActions";
import { timeRanOut } from "./timeout";

/**
 * U-16, U-17: the units the player told to dig in this turn. Dig in records no order (there is
 * no Hold order, so nothing reaches the host); this only keeps them out of the Orders list's
 * Still to do. The card sends only the units the engine lets dig in (its offer). It is the screen's memory, never saved, and starts empty with every turn and player.
 */
export interface StandingState {
  readonly dugIn: readonly UnitId[];
}

const initialState: StandingState = { dugIn: [] };

export const standingSlice = createSlice({
  extraReducers: (builder) => {
    builder
      .addCase(digInUnits, (state, { payload }) => ({ dugIn: [...new Set([...state.dugIn, ...payload.unitIds])] }))
      // A unit whose later order is removed is idle again, and back in Still to do.
      .addCase(removeFromPlan, (state, { payload }) => {
        const freed = new Set(payload.flatMap((key) => (key.startsWith("unit:") ? [key.slice("unit:".length)] : [])));
        return freed.size === 0 ? state : { dugIn: state.dugIn.filter((id) => !freed.has(id)) };
      })
      .addCase(beginPlanning, () => initialState)
      .addCase(endTurn, () => initialState)
      .addCase(exitGame, () => initialState)
      .addCase(startGame, () => initialState)
      .addCase(startNextTurn, () => initialState)
      .addCase(timeRanOut, () => initialState);
  },
  initialState,
  name: "standing",
  reducers: {}
});
