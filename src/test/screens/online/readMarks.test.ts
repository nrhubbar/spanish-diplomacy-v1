// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { purgeReadMarks, readMark, writeReadMark } from "../../../main/screens/online/joinLink";

afterEach(() => {
  window.localStorage.clear();
});
const day = 24 * 60 * 60 * 1000;

describe("the marks of reports already read", () => {
  it("remember the newest turn read, per game", () => {
    expect(readMark("g1")).toBe(0);
    writeReadMark("g1", 4, 1000);
    expect(readMark("g1")).toBe(4);
    expect(readMark("g2")).toBe(0);
  });

  it("are dropped for games not seen in 30 days, and a mark without a time", () => {
    const now = 100 * day;
    writeReadMark("old", 2, now - 31 * day);
    writeReadMark("recent", 3, now - 29 * day);
    window.localStorage.setItem("spanish-diplomacy.read.bare", "5");
    window.localStorage.setItem("something-else", "kept");
    purgeReadMarks(now);
    expect(readMark("old")).toBe(0);
    expect(readMark("bare")).toBe(0);
    expect(readMark("recent")).toBe(3);
    expect(window.localStorage.getItem("something-else")).toBe("kept");
  });
});
