import { describe, expect, it } from "vitest";
import { RE2 } from "re2-wasm";

/** packages/re2-regexp stands in for re2-wasm (model/README.md): the model's patterns, tested as RE2 would. */
describe("the RE2 stand-in", () => {
  it("tests the model's patterns as RegExp does", () => {
    const handle = new RE2("^[0-9a-f]{32}$", "u");
    expect(handle.test("0123456789abcdef0123456789abcdef")).toBe(true);
    expect(handle.test("not-a-handle")).toBe(false);
    expect(new RE2("^[A-Za-z0-9_-]+$", "u").test("key_1-A")).toBe(true);
  });
});
