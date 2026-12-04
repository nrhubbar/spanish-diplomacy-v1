// Playtest note 5: a disabled button reads as disabled. Its ground is set well apart from an enabled
// button's, and its label keeps WCAG AA contrast (4.5:1) on that ground, in every shipped scenario's palette.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { shippedRegistry } from "./support";

type Rgb = readonly [number, number, number];

/** An opaque `hsla(h, s%, l%, 1)` colour as red, green and blue, 0 to 1. */
function rgbOf(colour: string): Rgb {
  const [h = 0, s = 0, l = 0] = (colour.match(/[\d.]+/gu) ?? []).map(Number);
  const chroma = (1 - Math.abs(2 * l / 100 - 1)) * s / 100;
  const channel = (n: number): number => {
    const k = (n + h / 30) % 12;
    return l / 100 - chroma / 2 * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [channel(0), channel(8), channel(4)];
}

/** `color-mix(in srgb, A p%, B)`: p percent of A, the rest B. */
const mix = (a: Rgb, percent: number, b: Rgb): Rgb => [0, 1, 2].map((i) => a[i]! * percent / 100 + b[i]! * (100 - percent) / 100) as unknown as Rgb;

function luminance(colour: Rgb): number {
  const linear = (c: number): number => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear(colour[0]) + 0.7152 * linear(colour[1]) + 0.0722 * linear(colour[2]);
}

function contrast(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

const base = readFileSync("src/main/styles/_base.scss", "utf8");
const token = (name: string): RegExpExecArray => {
  const found = new RegExp(`${name}:\\s*color-mix\\(in srgb, var\\(--([a-z-]+)\\) (\\d+)%, (?:var\\(--([a-z-]+)\\)|hsla\\((\\d+), (\\d+)%, (\\d+)%, 1\\))\\);`, "u").exec(base);
  if (found === null) throw new Error(`${name} is not a colour mix in _base.scss.`);
  return found;
};

describe("disabled buttons (playtest note 5)", () => {
  it("keep their label at 4.5:1 and sit well apart from an enabled button, in every scenario's palette", () => {
    const [, groundFrom, groundPercent, , hue, saturation, lightness] = token("--disabled-bg");
    const [, inkFrom, inkPercent] = token("--disabled-ink");
    expect([groundFrom, inkFrom]).toEqual(["canvas", "ink"]);
    const palettes = shippedRegistry().list().flatMap(({ id }) => shippedRegistry().require(id).scenario.theme?.ui ?? []);
    expect(palettes.length).toBeGreaterThanOrEqual(2);
    for (const ui of palettes) {
      const ground = mix(rgbOf(ui.canvas), Number(groundPercent), rgbOf(`hsla(${hue!}, ${saturation!}%, ${lightness!}%, 1)`));
      const label = mix(rgbOf(ui.ink), Number(inkPercent), ground);
      expect(contrast(label, ground)).toBeGreaterThanOrEqual(4.5);
      // An enabled secondary button is paper-deep, an enabled main one the accent; the disabled ground is neither.
      expect(contrast(ground, rgbOf(ui.paperDeep))).toBeGreaterThanOrEqual(1.4);
      expect(contrast(ground, rgbOf(ui.paper))).toBeGreaterThanOrEqual(1.5);
    }
  });

  it("is styled for :disabled and [aria-disabled] alike: flat, dashed, no shadow, not-allowed", () => {
    const mixin = readFileSync("src/main/styles/_disabled.scss", "utf8");
    for (const part of ["border-style: dashed", "box-shadow: none", "opacity: 1", "cursor: not-allowed", "background: var(--disabled-bg)", "color: var(--disabled-ink)"]) expect(mixin).toContain(part);
    expect(base).toContain('button:is(:disabled, [aria-disabled="true"])');
    // No component dims its own disabled buttons any more: the one look is the mixin's.
    for (const file of ["_base", "_cards", "_rows", "_manifest", "_diplomacy"]) {
      expect(readFileSync(`src/main/styles/${file}.scss`, "utf8"), file).not.toMatch(/(?:&:disabled|\[aria-disabled="true"\])\s*\{\s*opacity/u);
    }
  });
});
