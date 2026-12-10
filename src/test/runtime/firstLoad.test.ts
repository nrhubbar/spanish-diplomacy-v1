import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The first load is the shell only (bundle-split). This walks the static imports of the entry the
 * way the bundler does (type-only imports are erased, dynamic `import()` is a seam) and fails when a
 * module of the game is reachable. `scripts/check-budgets.mjs` checks the same thing on the built
 * chunk's module list; this one names the importing file, so the fix is easy to find.
 */
const root = "src/main";
const forbidden = [
  /^src\/main\/engine\//,
  /^src\/main\/ai\//,
  /^src\/main\/scenarios\/(schema\/|loader)/,
  /^src\/main\/presentation\//,
  /^src\/main\/map\//,
  /^src\/main\/remote\//,
  /^src\/main\/tutorial\/(?!eligibility\.ts$|memory\.ts$|slice\.ts$)/,
  /^src\/main\/runtime\/install/,
  /^src\/main\/state\/(store|gameSlice|commands|planning\/)/
];

function resolve(from: string, specifier: string): string | undefined {
  const base = join(dirname(from), specifier);
  for (const candidate of [`${base}.ts`, `${base}.tsx`, join(base, "index.ts"), base]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return undefined;
}

/** The modules a file loads when it runs: its value imports and re-exports, not `import type` and not `import()`. */
function staticImports(file: string): readonly string[] {
  const text = readFileSync(file, "utf8");
  const found = [...text.matchAll(/^(?:import|export)\s+(?!type\b)(?:[^;]*?\sfrom\s+)?["'](\.[^"']+)["']/gmu)].map(
    (match) => match[1] ?? ""
  );
  // `import { type A } from` is erased whole when every name is a type: those are the ones to skip.
  return found.flatMap((specifier) => {
    const line =
      [...text.matchAll(/^(?:import|export)\s+([^;]*?)\sfrom\s+["']([^"']+)["']/gmu)].find(
        (match) => match[2] === specifier
      )?.[1] ?? "";
    const names = /^\{([^}]*)\}$/u.exec(line.trim())?.[1];
    if (
      names !== undefined &&
      names
        .split(",")
        .map((name) => name.trim())
        .filter((name) => name !== "")
        .every((name) => name.startsWith("type "))
    )
      return [];
    const resolved = resolve(file, specifier);
    return resolved === undefined ? [] : [resolved];
  });
}

function reachable(entry: string): ReadonlyMap<string, string> {
  const via = new Map<string, string>([[entry, ""]]);
  const queue = [entry];
  for (let file = queue.shift(); file !== undefined; file = queue.shift()) {
    for (const next of staticImports(file)) {
      if (via.has(next)) continue;
      via.set(next, file);
      queue.push(next);
    }
  }
  return via;
}

describe("the first load", () => {
  const via = reachable(join(root, "main.tsx"));

  it("reaches none of the game by a static import", () => {
    const hits = [...via.keys()]
      .filter((file) => forbidden.some((pattern) => pattern.test(file)))
      .map((file) => `${file} (from ${via.get(file) ?? ""})`);
    expect(hits).toEqual([]);
  });

  it("is a real walk, not an empty one", () => {
    expect(via.size).toBeGreaterThan(40);
    expect(via.has(join(root, "runtime/seam.ts"))).toBe(true);
  });

  it("would see the game if it were imported (the walk follows the whole store)", () => {
    const whole = reachable(join(root, "state/store.ts"));
    expect([...whole.keys()].some((file) => file.startsWith(join(root, "engine/")))).toBe(true);
    expect([...whole.keys()].some((file) => forbidden.some((pattern) => pattern.test(file)))).toBe(true);
  });

  it("uses only the catalogs that load with it", () => {
    const shell = new Set(["home", "shell", "pwa"]);
    const areas = new Map<string, string>();
    for (const path of [...via.keys()].filter(
      (file) => file.startsWith(join(root, "i18n/en/")) && !file.endsWith("index.ts")
    ))
      areas.set(relative(join(root, "i18n/en"), path).replace(/\.ts$/u, ""), path);
    expect([...areas.keys()].filter((area) => !shell.has(area))).toEqual([]);
  });
});
