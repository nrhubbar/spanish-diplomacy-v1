import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { defaultLayers, toggleLayer, type LayerId } from "../presentation/board/layers";
import { startGame } from "./gameActions";

export interface MapLayersState {
  /** The player's choice of map layers, kept while the map screens come and go. */
  readonly chosen: readonly LayerId[];
}

/** The chosen layers with Units switched on, in Settings' order. */
const layerIdsWith = (chosen: readonly LayerId[]): readonly LayerId[] => toggleLayer(chosen, "units");

const initialState: MapLayersState = { chosen: defaultLayers };

/** The Map Layers toolbar's choice, so it survives the map remounting between turns and screens. */
export const mapLayersSlice = createSlice({
  extraReducers: (builder) => {
    // A new game (or the tutorial) never starts with the units hidden.
    builder.addCase(startGame, (state) =>
      state.chosen.includes("units") ? state : { chosen: layerIdsWith(state.chosen) }
    );
  },
  initialState,
  name: "mapLayers",
  reducers: {
    mapLayersChosen: (_state, { payload }: PayloadAction<readonly LayerId[]>) => ({ chosen: payload })
  }
});

export const { mapLayersChosen } = mapLayersSlice.actions;
