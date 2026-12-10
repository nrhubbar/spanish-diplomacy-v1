import { describe, expect, it } from "vitest";
import { isNonEmpty, mapNonEmpty, omit, withoutUndefined } from "../../main/engine/objects";

describe("record and list helpers", () => {
  it("omits keys and keeps the others in order", () => {
    const copy = omit({ a: 1, b: 2, c: 3 }, "b");
    expect(copy).toEqual({ a: 1, c: 3 });
    expect(Object.keys(copy)).toEqual(["a", "c"]);
  });

  it("leaves undefined fields out", () => {
    const fields: { readonly a: number | undefined; readonly b: string | undefined } = { a: 1, b: undefined };
    expect(Object.keys(withoutUndefined<{ readonly a?: number; readonly b?: string }>(fields))).toEqual(["a"]);
  });

  it("knows a non-empty list and maps it", () => {
    const items: readonly number[] = [1, 2];
    expect(isNonEmpty([])).toBe(false);
    if (!isNonEmpty(items)) throw new Error("expected entries");
    const [first] = mapNonEmpty(items, (item) => item * 10);
    expect(first).toBe(10);
  });
});
