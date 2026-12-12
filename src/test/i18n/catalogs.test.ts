import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/** Every English area catalog, by area name ("report" for `en/report.ts`). */
const areas: Readonly<Record<string, Readonly<Record<string, string>>>> = Object.fromEntries(
  Object.entries(
    import.meta.glob<Record<string, Readonly<Record<string, string>>>>("../../main/i18n/en/*.ts", { eager: true })
  )
    .filter(([path]) => !path.endsWith("/index.ts"))
    .map(([path, module]) => {
      const area = path.replace(/^.*\/(\w+)\.ts$/u, "$1");
      return [area, module[area] ?? {}];
    })
);
const keys = new Map(
  Object.entries(areas).flatMap(([area, catalog]) => Object.keys(catalog).map((key) => [key, area] as const))
);

function sources(dir: string): readonly string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sources(path) : /\.tsx?$/u.test(name) ? [path] : [];
  });
}

describe("English catalogs", () => {
  it("are listed in the type that keys come from", () => {
    const index = readFileSync("src/main/i18n/en/index.ts", "utf8");
    expect(Object.keys(areas).length).toBeGreaterThanOrEqual(5);
    for (const area of Object.keys(areas)) expect(index, area).toContain(`typeof ${area}`);
  });

  it("prefix every key with its area, so no two areas share a key", () => {
    for (const [area, catalog] of Object.entries(areas)) {
      for (const key of Object.keys(catalog)) expect(key, key).toMatch(new RegExp(`^${area}\\.[A-Za-z0-9.]+$`, "u"));
    }
  });

  it("balance their braces and give every plural an other branch", () => {
    for (const [key, area] of keys) {
      const message = areas[area]?.[key] ?? "";
      const depth = (message.match(/[{}]/gu) ?? []).reduce(
        (level, brace) => (level < 0 ? level : level + (brace === "{" ? 1 : -1)),
        0
      );
      expect(depth, key).toBe(0);
      for (const plural of message.matchAll(/\{\s*\w+\s*,\s*plural\s*,/gu))
        expect(message.slice(plural.index), key).toMatch(/other\s*\{/u);
    }
  });

  it("use the glossary's words: district, unit, faction, British spelling, no device words", () => {
    const banned =
      /sub-territor|\barm(y|ies)\b|\bqueue|\bd20\b|\bclick|\bhover|\bkeyboard|neighbor|defense\b|\bcolor|;/iu;
    for (const [key, area] of keys) expect(areas[area]?.[key], key).not.toMatch(banned);
  });

  it("say faction for a player, and side only for the two sides of a battle", () => {
    const side = /(?<!\{)\bsides?\b(?![}]|\s+bonus)/iu;
    for (const [key, area] of keys)
      if (!["battle", "battleStory", "card"].includes(area)) expect(areas[area]?.[key], key).not.toMatch(side);
  });

  it("are imported by every module that uses their keys, so the words load with the code", () => {
    const missing = sources("src/main")
      .filter((path) => !path.includes(join("src", "main", "i18n")))
      .flatMap((path) => {
        const text = readFileSync(path, "utf8");
        const used = new Set(
          [...text.matchAll(/["'`]([a-z]+\.[A-Za-z0-9.]+)["'`]/gu)].flatMap(([, key]) => {
            const area = key === undefined ? undefined : keys.get(key);
            return area === undefined ? [] : [area];
          })
        );
        return [...used]
          .filter((area) => !text.includes(`i18n/en/${area}"`))
          .map((area) => `${relative("src/main", path)} uses ${area}`);
      });
    expect(missing).toEqual([]);
  });
});
