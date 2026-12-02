// U-35: each scenario brings its own colours. The schema takes them as hex, Spain's are the
// stylesheet's own, every shipped palette is readable, and the variables follow the game on screen.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { activeTheme, applyDisplay, startDisplay } from "../main/display";
import { moveModes } from "../main/engine/network/reach";
import type { ScenarioId, ScenarioTheme, ThemeColour } from "../main/engine/types";
import { themeVariableNames, themeVariables } from "../main/presentation/theme";
import { themeColourNames, themeSchema } from "../main/scenarios/schema/coreSchema";
import { moveModeSchema, movementSchema } from "../main/scenarios/schema/modularSchema";
import { defaultDisplay, displayStorageKey, setDisplaySize } from "../main/state/displaySlice";
import { chooseScenario, openSetup, returnHome, startGame } from "../main/state/gameSlice";
import type { RootState } from "../main/state/store";
import { shippedRegistry, spainId, testStore, tinyId } from "./support";

const europeId = "third-coalition-1805" as ScenarioId;
const themeOf = (id: ScenarioId): ScenarioTheme | undefined => shippedRegistry().require(id).scenario.theme;
const requireTheme = (id: ScenarioId): ScenarioTheme => {
  const theme = themeOf(id);
  if (theme === undefined) throw new Error(`${id} has no theme.`);
  return theme;
};

/** WCAG 2 contrast ratio of two `#rrggbb` colours. */
function contrast(a: string, b: string): number {
  const luminance = (hex: string): number => {
    const value = Number.parseInt(hex.slice(1), 16);
    const linear = (channel: number): number => {
      const c = channel / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * linear(value >> 16) + 0.7152 * linear((value >> 8) & 255) + 0.0722 * linear(value & 255);
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** The `:root` colour each theme colour overrides, as `_base.scss` sets it. */
function stylesheetDefaults(): Record<ThemeColour, string> {
  const scss = readFileSync("src/main/styles/_base.scss", "utf8");
  return Object.fromEntries(themeColourNames.map((name) => {
    const found = new RegExp(`\\n\\s*${themeVariableNames[name]}:\\s*(#[0-9a-f]{6});`, "i").exec(scss);
    if (found?.[1] === undefined) throw new Error(`${themeVariableNames[name]} is not set in _base.scss.`);
    return [name, found[1]];
  })) as Record<ThemeColour, string>;
}

function fakeRoot() {
  const properties = new Map<string, string>();
  return {
    dataset: {} as DOMStringMap,
    properties,
    style: {
      removeProperty: (name: string): string => { properties.delete(name); return ""; },
      setProperty: (name: string, value: string | null): void => { properties.set(name, value ?? ""); }
    }
  };
}

const rootStyle = (name: string): string => document.documentElement.style.getPropertyValue(name);

afterEach(() => {
  for (const variable of Object.values(themeVariableNames)) document.documentElement.style.removeProperty(variable);
  delete document.documentElement.dataset["size"];
});

describe("the theme block", () => {
  const spainUi = (): Record<string, unknown> => ({ ...requireTheme(spainId).ui });

  it("takes all eight colours as #rrggbb, and nothing else", () => {
    expect(themeSchema.safeParse({ ui: spainUi() }).success).toBe(true);
    expect(themeSchema.safeParse({ ui: { ...spainUi(), paper: "#fff" } }).success).toBe(false);
    expect(themeSchema.safeParse({ ui: { ...spainUi(), ink: "black" } }).success).toBe(false);
    const missing = Object.fromEntries(Object.entries(spainUi()).filter(([name]) => name !== "rule"));
    expect(themeSchema.safeParse({ ui: missing }).success).toBe(false);
    expect(themeSchema.safeParse({ ui: { ...spainUi(), gold: "#d9a520" } }).success).toBe(false);
    expect(themeSchema.safeParse({}).success).toBe(false);
  });

  it("is optional: a scenario without one keeps the game's colours", () => {
    expect(themeOf(tinyId)).toBeUndefined();
    expect(shippedRegistry().problems).toEqual([]);
  });

  it("gives Spain exactly the stylesheet's own colours", () => {
    expect(requireTheme(spainId).ui).toEqual(stylesheetDefaults());
  });

  it("gives Europe 1805 a palette of its own", () => {
    const europe = requireTheme(europeId).ui;
    expect(themeColourNames.filter((name) => europe[name] === stylesheetDefaults()[name])).toEqual([]);
  });

  it("keeps every shipped palette readable: body text 7:1 and accents 4.5:1", () => {
    for (const { id } of shippedRegistry().list()) {
      const ui = themeOf(id)?.ui;
      if (ui === undefined) continue;
      for (const text of [ui.ink, ui.inkSoft]) expect(contrast(text, ui.paper), `${id} body text`).toBeGreaterThanOrEqual(7);
      for (const ground of [ui.paperDeep, ui.canvas]) {
        expect(contrast(ui.ink, ground), `${id} ink`).toBeGreaterThanOrEqual(7);
        // Secondary text off the paper keeps the 4.5:1 floor (Spain's own inkSoft is 6.1:1 on canvas).
        expect(contrast(ui.inkSoft, ground), `${id} soft ink`).toBeGreaterThanOrEqual(4.5);
      }
      for (const accent of [ui.accent, ui.accentDark]) {
        for (const ground of [ui.paper, ui.paperDeep]) expect(contrast(accent, ground), `${id} accent`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("names a variable for each colour", () => {
    expect([...themeColourNames].sort()).toEqual(Object.keys(themeVariableNames).sort());
    expect(themeVariables(requireTheme(europeId))).toEqual({
      "--accent": "#1f5138",
      "--accent-dark": "#143826",
      "--canvas": "#ddd6c3",
      "--ink": "#1e1b26",
      "--ink-soft": "#4a4452",
      "--paper": "#f5f0e1",
      "--paper-deep": "#e8e0c9",
      "--rule": "#bfb6a0"
    });
  });
});

describe("move mode names", () => {
  it("names only the engine's modes", () => {
    expect(moveModeSchema.options).toEqual([...moveModes]);
    expect(movementSchema.safeParse({ landingsPerPortLevel: 1, modeNames: { motor: "Ride" } }).success).toBe(true);
    expect(movementSchema.safeParse({ landingsPerPortLevel: 1, modeNames: { canal: "Barge" } }).success).toBe(false);
    expect(movementSchema.safeParse({ landingsPerPortLevel: 1, modeNames: { motor: "" } }).success).toBe(false);
  });
});

describe("the theme on screen", () => {
  it("sets the variables and the size, and takes the variables away without a theme", () => {
    const root = fakeRoot();
    applyDisplay(root, { reviewOrders: true, size: "large" }, requireTheme(europeId));
    expect(root.dataset["size"]).toBe("large");
    expect(root.properties.get("--paper")).toBe("#f5f0e1");
    expect(root.properties.size).toBe(8);
    applyDisplay(root, defaultDisplay, undefined);
    expect(root.dataset["size"]).toBe("standard");
    expect(root.properties.size).toBe(0);
  });

  it("follows the game on screen: the start and setup screens keep the defaults", () => {
    const store = testStore();
    const stop = startDisplay({ registry: shippedRegistry(), root: document.documentElement, storage: () => localStorage, store });
    expect(document.documentElement.dataset["size"]).toBe("standard");
    expect(rootStyle("--paper")).toBe("");
    store.dispatch(openSetup());
    store.dispatch(chooseScenario(spainId));
    expect(rootStyle("--paper")).toBe("");
    store.dispatch(startGame("1"));
    expect(store.getState().game.session.phase).toBe("planning");
    expect(rootStyle("--accent")).toBe(requireTheme(spainId).ui.accent);
    expect(rootStyle("--paper-deep")).toBe(requireTheme(spainId).ui.paperDeep);
    store.dispatch(returnHome());
    expect(rootStyle("--accent")).toBe("");
    stop();
  });

  it("uses the theme of whichever scenario the game is", () => {
    const state = testStore().getState();
    const playing = (scenarioId: ScenarioId): RootState => ({ ...state, game: { ...state.game, session: { game: { scenarioId }, phase: "resolution" } } }) as unknown as RootState;
    expect(activeTheme(playing(europeId), shippedRegistry())).toEqual(requireTheme(europeId));
    expect(activeTheme(playing(spainId), shippedRegistry())).toEqual(requireTheme(spainId));
    expect(activeTheme(playing(tinyId), shippedRegistry())).toBeUndefined();
    expect(activeTheme(state, shippedRegistry())).toBeUndefined();
  });

  it("applies a size change at once and keeps it in the browser", () => {
    const written: string[] = [];
    const store = testStore();
    const stop = startDisplay({
      registry: shippedRegistry(),
      root: document.documentElement,
      storage: () => ({ getItem: () => null, setItem: (key, value) => { written.push(`${key}=${value}`); } }),
      store
    });
    store.dispatch(openSetup());
    expect(written).toEqual([]);
    store.dispatch(setDisplaySize("large"));
    expect(document.documentElement.dataset["size"]).toBe("large");
    expect(written).toEqual([`${displayStorageKey}={"size":"large"}`]);
    stop();
    store.dispatch(setDisplaySize("standard"));
    expect(document.documentElement.dataset["size"]).toBe("large");
  });
});
