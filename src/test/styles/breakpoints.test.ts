// The stylesheet and the code change the screen's shape at the same width.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dockedQuery, dockedWidth } from "../../main/presentation/screens/breakpoints";

const tokens = readFileSync("src/main/styles/_tokens.scss", "utf8");
const token = (name: string): string | undefined =>
  tokens
    .split("\n")
    .find((line) => line.startsWith(`$${name}:`))
    ?.slice(name.length + 2)
    .replace(/;.*$/u, "")
    .trim()
    .replace(/^"|"$/gu, "");

describe("breakpoints", () => {
  it("dock the cards at the same width in the stylesheet and the code", () => {
    expect(token("docked-width")).toBe(`${String(dockedWidth)}px`);
    expect(token("bp-docked")).toBe(dockedQuery);
    expect(token("bp-wide")).toBe(`(min-width: ${String(dockedWidth)}px)`);
    expect(token("bp-undocked")).toBe(`(max-width: ${String(dockedWidth - 0.02)}px)`);
  });
});
