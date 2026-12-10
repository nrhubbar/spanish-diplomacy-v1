import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { clampPaneWidth } from "./paneSize";
import type { RootState } from "./store";

/** Text and buttons together, Standard or Large (`styles/_base.scss` sizes each). */
export const displaySizes = ["standard", "large"] as const;
export type DisplaySize = (typeof displaySizes)[number];

/** The display settings, kept in the browser beside the sound settings. */
export interface DisplayState {
  /** The docked card pane's width in pixels, when the player dragged it; else the stylesheet's. */
  readonly paneWidth?: number;
  /** End turn opens the Orders list first (on), or sends the orders at once (off). */
  readonly reviewOrders: boolean;
  readonly size: DisplaySize;
}

export const displayStorageKey = "spanish-diplomacy.display.v1";

export const defaultDisplay: DisplayState = { reviewOrders: true, size: "standard" };

/** Reading the browser's storage can itself throw, so it is asked for each time. */
export type DisplayStorage = () => Pick<Storage, "getItem" | "setItem">;

const isSize = (value: unknown): value is DisplaySize => displaySizes.some((size) => size === value);

/** Settings from what the browser kept; anything missing or malformed takes its default. */
export function parseDisplay(raw: string | null): DisplayState {
  if (raw === null) return defaultDisplay;
  let saved: unknown;
  try {
    saved = JSON.parse(raw);
  } catch {
    return defaultDisplay;
  }
  const fields: Readonly<Record<string, unknown>> =
    typeof saved === "object" && saved !== null ? (saved as Readonly<Record<string, unknown>>) : {};
  // Each setting stands alone: one missing or malformed keeps its default, the other is still read.
  const { paneWidth, reviewOrders, size } = fields;
  return {
    reviewOrders: typeof reviewOrders === "boolean" ? reviewOrders : defaultDisplay.reviewOrders,
    size: isSize(size) ? size : defaultDisplay.size,
    ...(typeof paneWidth === "number" && Number.isFinite(paneWidth) ? { paneWidth: clampPaneWidth(paneWidth) } : {})
  };
}

/** The settings this browser kept, for the store to start with. */
export function storedDisplay(storage: DisplayStorage): DisplayState {
  try {
    return parseDisplay(storage().getItem(displayStorageKey));
  } catch {
    // Storage is blocked: the defaults apply.
    return defaultDisplay;
  }
}

export function keepDisplay(storage: DisplayStorage, { paneWidth, reviewOrders, size }: DisplayState): void {
  try {
    storage().setItem(
      displayStorageKey,
      JSON.stringify({ reviewOrders, size, ...(paneWidth === undefined ? {} : { paneWidth }) })
    );
  } catch {
    // Storage is full or blocked: the setting lasts until the page closes.
  }
}

export const displaySlice = createSlice({
  initialState: defaultDisplay,
  name: "display",
  reducers: {
    setDisplaySize: (state, { payload }: PayloadAction<DisplaySize>) => ({ ...state, size: payload }),
    /** The docked pane's width; undefined goes back to the stylesheet's. */
    setPaneWidth: (state, { payload }: PayloadAction<number | undefined>) =>
      payload === undefined
        ? { reviewOrders: state.reviewOrders, size: state.size }
        : { ...state, paneWidth: clampPaneWidth(payload) },
    setReviewOrders: (state, { payload }: PayloadAction<boolean>) => ({ ...state, reviewOrders: payload })
  }
});

export const { setDisplaySize, setPaneWidth, setReviewOrders } = displaySlice.actions;

/** The docked pane's width as the player left it, or undefined for the stylesheet's. */
export function selectPaneWidth(state: RootState): number | undefined {
  return state.display.paneWidth;
}

export function selectDisplaySize(state: RootState): DisplaySize {
  return state.display.size;
}

/** Whether End turn opens the Orders list before sending. */
export function selectReviewOrders(state: RootState): boolean {
  return state.display.reviewOrders;
}
