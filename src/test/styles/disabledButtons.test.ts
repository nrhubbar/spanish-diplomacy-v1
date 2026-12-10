// A disabled button reads as disabled. The test compiles the real stylesheet and
// works from what it says: the disabled colours are evaluated against each shipped scenario's palette,
// and the compiled rules are read for the look every disabled button gets.
import * as sass from "sass";
import { describe, expect, it } from "vitest";
import { shippedRegistry } from "../support/support";

type Rgb = readonly [number, number, number];

const css = sass.compile("src/main/style.scss").css;
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].map(([, selector, body]) => ({
  body: body!,
  selector: selector!.trim()
}));

/** The declarations of a compiled rule as a map. */
function declarations(body: string): ReadonlyMap<string, string> {
  return new Map(
    body.split(";").flatMap((line) => {
      const at = line.indexOf(":");
      return at < 0 ? [] : [[line.slice(0, at).trim(), line.slice(at + 1).trim()] as const];
    })
  );
}

const root = declarations(
  rules
    .filter((rule) => /(?:^|\s)(?::root)$/u.test(rule.selector))
    .map((rule) => rule.body)
    .join(";")
);

function hslaToRgb(colour: string): Rgb {
  const [h = 0, s = 0, l = 0] = (colour.match(/[\d.]+/gu) ?? []).map(Number);
  const chroma = ((1 - Math.abs((2 * l) / 100 - 1)) * s) / 100;
  const channel = (n: number): number => {
    const k = (n + h / 30) % 12;
    return l / 100 - (chroma / 2) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [channel(0), channel(8), channel(4)];
}

/** Splits `a, b, c` at the commas outside brackets. */
function split(text: string): readonly string[] {
  const parts: string[] = [];
  let depth = 0;
  let from = 0;
  for (let at = 0; at < text.length; at += 1) {
    const char = text.charAt(at);
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    if (char === "," && depth === 0) {
      parts.push(text.slice(from, at).trim());
      from = at + 1;
    }
  }
  return [...parts, text.slice(from).trim()];
}

/** A stylesheet colour: `var(--x)` (the palette's, or a stylesheet token), `hsla()`, or `color-mix(in srgb, A p%, B)`. */
function evaluate(value: string, palette: Readonly<Record<string, string>>): Rgb {
  const variable = /^var\(--([a-z-]+)\)$/u.exec(value);
  if (variable !== null) return evaluate(palette[variable[1]!] ?? root.get(`--${variable[1]!}`) ?? "", palette);
  const mixed = /^color-mix\((.*)\)$/u.exec(value);
  if (mixed !== null) {
    const [space, first, second] = split(mixed[1]!);
    expect(space).toBe("in srgb");
    const [, from, percent] = /^(.+) (\d+)%$/u.exec(first!)!;
    const [a, b] = [evaluate(from!, palette), evaluate(second!, palette)];
    return [0, 1, 2].map(
      (i) => (a[i]! * Number(percent)) / 100 + (b[i]! * (100 - Number(percent))) / 100
    ) as unknown as Rgb;
  }
  return hslaToRgb(value);
}

function contrast(a: Rgb, b: Rgb): number {
  const luminance = (colour: Rgb): number => {
    const linear = (c: number): number => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * linear(colour[0]) + 0.7152 * linear(colour[1]) + 0.0722 * linear(colour[2]);
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

describe("disabled buttons (playtest note 5)", () => {
  it("keep their label at 4.5:1 and their ground well apart from an enabled button's, in every scenario's palette", () => {
    const themes = shippedRegistry()
      .list()
      .flatMap(({ id }) => shippedRegistry().require(id).scenario.theme?.ui ?? []);
    expect(themes.length).toBeGreaterThanOrEqual(2);
    for (const ui of themes) {
      const palette = {
        canvas: ui.canvas,
        ink: ui.ink,
        "ink-soft": ui.inkSoft,
        paper: ui.paper,
        "paper-deep": ui.paperDeep,
        rule: ui.rule
      };
      const ground = evaluate("var(--disabled-bg)", palette);
      expect(contrast(evaluate("var(--disabled-ink)", palette), ground), "label on ground").toBeGreaterThanOrEqual(4.5);
      expect(contrast(evaluate("var(--disabled-rule)", palette), ground), "rule on ground").toBeGreaterThanOrEqual(1.5);
      expect(
        contrast(ground, evaluate(ui.paperDeep, palette)),
        "against an enabled secondary button"
      ).toBeGreaterThanOrEqual(1.4);
      expect(contrast(ground, evaluate(ui.paper, palette)), "against the card").toBeGreaterThanOrEqual(1.5);
      expect(contrast(ground, evaluate(ui.accent, palette)), "against an enabled main button").toBeGreaterThanOrEqual(
        1.4
      );
    }
  });

  it("gives every :disabled and [aria-disabled] button one flat, dashed, shadowless, not-allowed look", () => {
    const look = rules.filter(
      (rule) =>
        rule.selector.includes(":is(:disabled, [aria-disabled=true])") && !rule.selector.includes("[aria-pressed")
    );
    expect(look.length).toBeGreaterThanOrEqual(1);
    for (const rule of look) {
      const found = declarations(rule.body);
      expect(Object.fromEntries(found)).toMatchObject({
        background: "var(--disabled-bg)",
        "border-style": "dashed",
        "box-shadow": "none",
        color: "var(--disabled-ink)",
        cursor: "not-allowed",
        opacity: "1"
      });
    }
    // The rule also holds on hover.
    expect(look.some((rule) => rule.selector.endsWith(":hover"))).toBe(true);
  });

  it("leaves no component dimming its own disabled buttons", () => {
    const dimmed = rules
      .filter(
        (rule) =>
          /(?::disabled|\[aria-disabled=true\])$/u.test(rule.selector) && !rule.selector.includes(":not(:disabled)")
      )
      .filter((rule) => {
        const opacity = declarations(rule.body).get("opacity");
        return opacity !== undefined && opacity !== "1";
      });
    expect(dimmed.map((rule) => rule.selector)).toEqual([]);
  });
});
