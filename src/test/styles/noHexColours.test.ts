// Every colour is hsla(), never hex: in the app's stylesheets, code and
// images, and in the scenarios' colour fields (faction colours and themes).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { colorSchema } from "../../main/scenarios/schema/coreSchema";

const hex = /(?<![&\w])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/gu;
/** The other colour notations: rgb(), rgba() and hsl() (never hsla(); `color-mix(in srgb, ...)` is a mix, not a colour). */
const otherNotation = /\b(?:rgba?|hsl)\(/gu;

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

/** Every hex colour in a text, with its line. */
function hexIn(path: string): string[] {
  return readFileSync(path, "utf8")
    .split("\n")
    .flatMap((line, at) => (line.match(hex) ?? []).map((found) => `${path}:${String(at + 1)} ${found}`));
}

const scenarioDirs = [
  "src/scenarios/spanish-civil-war-1936",
  "src/scenarios/third-coalition-1805",
  "src/test/fixtures/scenarios/tiny-front"
];

describe("colours are hsla()", () => {
  it("finds no hex colour in src/main's stylesheets, code or images", () => {
    const sources = filesUnder("src/main").filter(
      (path) => /\.(?:scss|css|ts|tsx|svg)$/u.test(path) && !/\.test\.tsx?$/u.test(path)
    );
    expect(sources.length).toBeGreaterThan(50);
    expect(sources.flatMap(hexIn)).toEqual([]);
  });

  it("finds no rgb(), rgba() or hsl() colour in src/main either", () => {
    const sources = filesUnder("src/main").filter(
      (path) => /\.(?:scss|css|ts|tsx|svg)$/u.test(path) && !/\.test\.tsx?$/u.test(path)
    );
    const found = sources.flatMap((path) =>
      readFileSync(path, "utf8")
        .split("\n")
        .flatMap((line, at) => (line.match(otherNotation) === null ? [] : [`${path}:${String(at + 1)} ${line.trim()}`]))
    );
    expect(found).toEqual([]);
  });

  it("finds no hex colour in a map package's background", () => {
    for (const dir of scenarioDirs) {
      const map = JSON.parse(readFileSync(join(dir, "map.json"), "utf8")) as { background: string };
      expect(colorSchema.safeParse(map.background).success, `${dir} ${map.background}`).toBe(true);
      expect(hexIn(join(dir, "map.json")), dir).toEqual([]);
    }
  });

  it("finds no hex colour in a scenario's faction colours or theme", () => {
    for (const dir of scenarioDirs) {
      const scenario = JSON.parse(readFileSync(join(dir, "scenario.json"), "utf8")) as {
        factions: { color: string }[];
        theme?: { ui: Record<string, string> };
      };
      const colours = [
        ...scenario.factions.map((faction) => faction.color),
        ...Object.values(scenario.theme?.ui ?? {})
      ];
      expect(colours.length, dir).toBeGreaterThan(0);
      for (const colour of colours) expect(colorSchema.safeParse(colour).success, `${dir} ${colour}`).toBe(true);
    }
  });

  it("would catch one", () => {
    expect("a { color: #fff; } b { fill: #12345678 }".match(hex)).toEqual(["#fff", "#12345678"]); // wording-ok: author or tool message, fixture or id, not player wording
    expect("&#160; #map-id url(#a)".match(hex)).toBeNull();
    expect(colorSchema.safeParse("#b1493f").success).toBe(false);
    // wording-ok: CSS fixture, not player wording
    expect("a { color: rgb(1 2 3); b: rgba(0, 0, 0, 0.5); c: hsl(4deg 5% 6%) }".match(otherNotation)).toEqual([
      // wording-ok: author or tool message, fixture or id, not player wording
      "rgb(",
      "rgba(",
      "hsl("
    ]);
    expect("hsla(4, 5%, 6%, 1) color-mix(in srgb, var(--ink) 20%, white)".match(otherNotation)).toBeNull(); // wording-ok: author or tool message, fixture or id, not player wording
  });
});
