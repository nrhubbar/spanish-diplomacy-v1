import { describe, expect, it } from "vitest";
import {
  collectLicences,
  packageRootOf,
  unlicensed,
  withDependencies,
  withLicenceTexts
} from "../../../scripts/licences";

describe("the shipped software list", () => {
  it("finds a module's package, scoped or not, and none outside node_modules", () => {
    expect(packageRootOf("/w/node_modules/react/index.js")).toBe("/w/node_modules/react");
    expect(packageRootOf("/w/node_modules/@reduxjs/toolkit/dist/x.js?v=1")).toBe("/w/node_modules/@reduxjs/toolkit");
    expect(packageRootOf("/w/node_modules/.pnpm/a/node_modules/zod/lib/y.js")).toBe(
      "/w/node_modules/.pnpm/a/node_modules/zod"
    );
    expect(packageRootOf("/w/src/main/app.tsx")).toBeUndefined();
    expect(packageRootOf("/w/node_modules/")).toBeUndefined();
  });

  it("lists each library once, sorted, with its licence text, and says UNKNOWN when it does not say", () => {
    const files: Record<string, string> = {
      "/n/zod/package.json": JSON.stringify({ name: "zod", version: "4.0.0", license: "MIT", author: "Colin" }),
      "/n/zod/LICENSE.md": "zod licence",
      "/n/react/package.json": JSON.stringify({
        name: "react",
        version: "19.0.0",
        license: "MIT",
        author: { name: "Meta" }
      }),
      "/n/react/LICENCE": "react licence",
      "/n/odd/package.json": JSON.stringify({ name: "odd", version: "1.0.0" }),
      "/n/self/package.json": JSON.stringify({ name: "spanish-diplomacy", version: "1.0.0", license: "MIT" }),
      "/n/bad/package.json": "{"
    };
    const list = collectLicences(
      ["/n/zod", "/n/react", "/n/zod", "/n/odd", "/n/self", "/n/bad", "/n/missing"],
      (path) => files[path]
    );
    expect(list.map(({ name }) => name)).toEqual(["odd", "react", "zod"]);
    expect(list[0]).toEqual({ name: "odd", version: "1.0.0", licence: "UNKNOWN" });
    expect(list[1]).toMatchObject({ author: "Meta", text: "react licence" });
    expect(list[2]).toMatchObject({ author: "Colin", licence: "MIT", text: "zod licence" });
  });

  it("gives a package without a licence file the standard wording, under its author", () => {
    const list = withLicenceTexts([
      { author: "Ada", licence: "MIT", name: "a", version: "1" },
      { licence: "ISC", name: "b", version: "1" },
      { licence: "BSD-3-Clause", name: "c", version: "1" },
      { licence: "Apache-2.0", name: "d", text: "Apache License Version 2.0", version: "1" },
      { author: "Eve", licence: "Apache-2.0", name: "e", version: "1" },
      { licence: "0BSD", name: "f", version: "1" },
      { licence: "BSD-2-Clause", name: "g", version: "1" },
      { licence: "Weird", name: "h", version: "1" }
    ]);
    expect(list[0]?.text).toMatch(/^Copyright \(c\) Ada\n\nPermission is hereby granted/);
    expect(list[1]?.text).toMatch(/^Copyright \(c\) the b contributors/);
    expect(list[2]?.text).toContain("Neither the name"); // wording-ok: author or tool message, fixture or id, not player wording
    expect(list[3]?.text).toBe("Apache License Version 2.0"); // wording-ok: author or tool message, fixture or id, not player wording
    expect(list[4]?.text).toMatch(/^Copyright Eve\n\nApache License/);
    expect(list[5]?.text).not.toContain("provided that");
    expect(list[6]?.text).not.toContain("Neither the name"); // wording-ok: author or tool message, fixture or id, not player wording
    expect(unlicensed(list)).toEqual(["h@1"]);
    expect(unlicensed([{ licence: "UNKNOWN", name: "x", text: "t", version: "1" }])).toEqual(["x@1"]);
  });

  it("keeps a NOTICE file with the licence, and credits what a package depends on", () => {
    const files: Record<string, string> = {
      "/n/a/package.json": JSON.stringify({
        name: "a",
        version: "1",
        license: "Apache-2.0",
        dependencies: { b: "1", gone: "1" }
      }),
      "/n/a/LICENSE": "licence a",
      "/n/a/NOTICE": "notice a",
      "/n/b/package.json": JSON.stringify({ name: "b", version: "1", license: "MIT" }),
      "/n/c/node_modules/d/package.json": JSON.stringify({ name: "d", version: "1", license: "MIT" }),
      "/n/c/package.json": JSON.stringify({ name: "c", version: "1", license: "MIT", dependencies: { d: "1" } }),
      "/w/node_modules/c/package.json": JSON.stringify({
        name: "c",
        version: "1",
        license: "MIT",
        dependencies: { e: "1" }
      }),
      "/w/node_modules/e/package.json": JSON.stringify({ name: "e", version: "1", license: "MIT" })
    };
    const read = (path: string) => files[path];
    expect(collectLicences(["/n/a"], read)[0]?.text).toBe("licence a\n\nNOTICE\n\nnotice a"); // wording-ok: author or tool message, fixture or id, not player wording
    expect(withDependencies(["/w/node_modules/c"], read)).toEqual(["/w/node_modules/c", "/w/node_modules/e"]);
    expect(withDependencies(["/n/c", "/n/a"], read)).toEqual(["/n/c", "/n/a", "/n/c/node_modules/d"]);
  });
});
