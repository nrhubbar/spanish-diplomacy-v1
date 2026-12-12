// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { nameBox, nameWidth } from "../../main/map/detail";
import { canvasMeasurer, measuredSize, setTextMeasurer, type TextMeasurer } from "../../main/map/textMeasure";

const fontOf = (px: number): string => `700 ${String(px)}px serif`;

afterEach(() => {
  setTextMeasurer();
});

describe("measuring names", () => {
  it("uses the injected measurer, plus the halo, and asks once for each font, size and text", () => {
    const measure = vi.fn<TextMeasurer>((text) => ({ ascent: 12, descent: 4, width: text.length * 10 }));
    setTextMeasurer(measure);
    expect(nameWidth("Madrid", 14)).toBe(64);
    expect(nameWidth("Madrid", 14)).toBe(64);
    expect(measure).toHaveBeenCalledTimes(1);
    expect(nameWidth("Madrid", 16)).toBe(64);
    expect(measure).toHaveBeenCalledTimes(2);
    expect(measure.mock.calls[0]?.[1]).toContain("14px");
    expect(measure.mock.calls[1]?.[1]).toContain("16px");
  });

  it("falls back to an estimate where nothing can measure (no canvas)", () => {
    setTextMeasurer(() => undefined);
    expect(measuredSize("Madrid", fontOf(14))).toBeUndefined();
    expect(nameBox("Belgium", 14).ascent).toBeCloseTo(14 * 0.93);
    expect(nameWidth("Belgium", 14)).toBeGreaterThan(7 * 14 * 0.6);
    expect(nameWidth("Belgium", 14)).toBeLessThan(7 * 14 * 0.9);
  });

  it("measures with a canvas context in small capitals, once it has one", () => {
    const context = {
      font: "",
      measureText: (text: string) => ({ fontBoundingBoxAscent: 11, fontBoundingBoxDescent: 3, width: text.length * 7 })
    };
    const make = vi.fn(() => context);
    const measure = canvasMeasurer(make);
    expect(measure("Spain", fontOf(12))).toEqual({ ascent: 11, descent: 3, width: 35 });
    expect(measure("Italy", fontOf(12))?.width).toBe(35);
    expect(make).toHaveBeenCalledTimes(1);
    expect(context.font).toBe(fontOf(12));
    // A browser that reports no line box gets the usual proportions of the text size.
    const bare = canvasMeasurer(() => ({ font: "", measureText: () => ({ width: 10 }) }));
    expect(bare("Spain", fontOf(10))).toEqual({ ascent: 9.3, descent: 3.7, width: 10 });
    expect(canvasMeasurer(() => undefined)("Spain", fontOf(12))).toBeUndefined();
  });

  it("tries a DOM canvas when an offscreen one gives no context", () => {
    const context = { font: "", measureText: () => ({ width: 3 }) };
    vi.stubGlobal(
      "OffscreenCanvas",
      class {
        getContext(): null {
          return null;
        }
      }
    );
    vi.stubGlobal("navigator", { userAgent: "browser" });
    vi.spyOn(document, "createElement").mockReturnValue({ getContext: () => context } as unknown as HTMLCanvasElement);
    expect(canvasMeasurer()("Spain", fontOf(10))?.width).toBe(3);
    vi.unstubAllGlobals();
  });

  it("has no canvas under jsdom-less node or jsdom, so the default measurer reports nothing", () => {
    expect(measuredSize("Madrid", fontOf(14))).toBeUndefined();
  });
});
