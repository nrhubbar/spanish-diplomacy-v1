import { describe, expect, it } from "vitest";
// @ts-expect-error The script is plain JavaScript with no declarations.
import { findPinnedWording, isSentence } from "../../../scripts/check-test-wording.mjs";

const lines = (source: string): number[] => findPinnedWording(source) as number[];

describe("the test wording check", () => {
  it("counts a sentence as three words or more", () => {
    expect(isSentence("Turn order")).toBe(false);
    expect(isSentence("Give the order")).toBe(true);
    expect(isSentence("12 34 56")).toBe(false);
  });

  it("flags a sentence passed to a lookup or a matcher, on its own line", () => {
    expect(lines('expect(screen.getByText("Hold the line here")).toBeVisible();')).toEqual([1]);
    expect(lines('x.getByRole("button", { name: "Hold the line" });')).toEqual([1]);
    expect(lines('expect(said()).toHaveTextContent("5 units dig in.");')).toEqual([1]);
    expect(lines("expect(a)\n  .toContain(\n    'two or more words'\n  );")).toEqual([3]);
  });

  it("leaves short names, catalog lookups and the test's own messages alone", () => {
    expect(lines('x.getByRole("button", { name: "Send it" });')).toEqual([]);
    expect(lines('expect(said()).toBe(t("feedback.dugIn", { count: 5 }));')).toEqual([]);
    expect(lines('expect(count, "how many units there are").toBe(3);')).toEqual([]);
    expect(lines('const label = "one two three"; expect(label).toBe(other);')).toEqual([]);
    expect(lines('// expect(x).toBe("a comment with words")')).toEqual([]);
  });

  it("allows a line marked as not player wording, on it or the line above", () => {
    expect(lines('expect(x).toBe("some file name here"); // wording-ok: a file name')).toEqual([]);
    expect(lines('// wording-ok: an id\nexpect(x).toBe("some id here");')).toEqual([]);
    expect(lines('// wording-ok: an id\n\nexpect(x).toBe("some id here");')).toEqual([3]);
  });

  it("does not take an apostrophe in text for a quote", () => {
    expect(lines('<p>don\'t stop</p>;\nexpect(x).toBe("three plain words");')).toEqual([2]);
  });
});
