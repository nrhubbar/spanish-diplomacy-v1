// The Text and buttons setting, kept in the browser beside the sound settings.
import { describe, expect, it } from "vitest";
import {
  defaultDisplay,
  displayStorageKey,
  keepDisplay,
  parseDisplay,
  selectDisplaySize,
  selectReviewOrders,
  setDisplaySize,
  setReviewOrders,
  storedDisplay
} from "../../main/state/displaySlice";
import { testStore } from "../support/support";

const blocked = (): never => {
  throw new Error("SecurityError");
};

describe("the display setting", () => {
  it("starts at Standard and changes at once", () => {
    const store = testStore();
    expect(selectDisplaySize(store.getState())).toBe("standard");
    store.dispatch(setDisplaySize("large"));
    expect(selectDisplaySize(store.getState())).toBe("large");
  });

  it("reads what the browser kept, and the default for anything else", () => {
    expect(parseDisplay(null)).toEqual(defaultDisplay);
    expect(parseDisplay("{not json")).toEqual(defaultDisplay);
    expect(parseDisplay('"large"')).toEqual(defaultDisplay);
    expect(parseDisplay("null")).toEqual(defaultDisplay);
    expect(parseDisplay(JSON.stringify({ size: "huge" }))).toEqual(defaultDisplay);
    expect(parseDisplay(JSON.stringify({ size: "large" }))).toEqual({ reviewOrders: true, size: "large" });
    expect(parseDisplay(JSON.stringify({ reviewOrders: false }))).toEqual({ reviewOrders: false, size: "standard" });
    expect(parseDisplay(JSON.stringify({ reviewOrders: "no", size: "large" }))).toEqual({
      reviewOrders: true,
      size: "large"
    });
  });

  it("reviews the orders before sending by default, and can stop", () => {
    const store = testStore();
    expect(selectReviewOrders(store.getState())).toBe(true);
    store.dispatch(setReviewOrders(false));
    expect(selectReviewOrders(store.getState())).toBe(false);
  });

  it("starts the store from the browser, and from the default when storage is blocked", () => {
    const kept = new Map([[displayStorageKey, JSON.stringify({ size: "large" })]]);
    expect(storedDisplay(() => ({ getItem: (key) => kept.get(key) ?? null, setItem: () => undefined }))).toEqual({
      reviewOrders: true,
      size: "large"
    });
    expect(storedDisplay(blocked)).toEqual(defaultDisplay);
    expect(storedDisplay(() => ({ getItem: blocked, setItem: () => undefined }))).toEqual(defaultDisplay);
    const store = testStore({ display: { reviewOrders: true, size: "large" } });
    expect(selectDisplaySize(store.getState())).toBe("large");
  });

  it("keeps the setting, and lets it last the page when storage refuses", () => {
    const kept = new Map<string, string>();
    keepDisplay(
      () => ({
        getItem: () => null,
        setItem: (key, value) => {
          kept.set(key, value);
        }
      }),
      { reviewOrders: false, size: "large" }
    );
    expect(kept.get(displayStorageKey)).toBe(JSON.stringify({ reviewOrders: false, size: "large" }));
    expect(() => {
      keepDisplay(blocked, defaultDisplay);
    }).not.toThrow();
    expect(() => {
      keepDisplay(() => ({ getItem: () => null, setItem: blocked }), defaultDisplay);
    }).not.toThrow();
  });
});
