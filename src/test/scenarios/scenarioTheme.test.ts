// @vitest-environment jsdom
// Each scenario brings its own colours. The schema takes them as
// hsla(), Spain's are the stylesheet's own, every shipped palette is readable, and the variables
// follow the game on screen.
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { activeTheme, applyDisplay, startDisplay } from "../../main/display";
import { moveModes } from "../../main/engine/network/reach";
import type { ScenarioId, ScenarioTheme, ThemeColour } from "../../main/engine/types";
import { themeVariableNames, themeVariables } from "../../main/theme";
import { loadRules } from "../../main/scenarios/loader";
import { themeColourNames, themeSchema } from "../../main/scenarios/schema/coreSchema";
import { moveModeSchema, movementSchema } from "../../main/scenarios/schema/modularSchema";
import { defaultDisplay, displayStorageKey, setDisplaySize } from "../../main/state/displaySlice";
import { chooseScenario, openSetup, returnHome, startGame } from "../../main/state/gameActions";
import type { RootState } from "../../main/state/store";
import { shippedRegistry, spainId, testStore, tinyId } from "../support/support";

const europeId = "third-coalition-1805" as ScenarioId;
const themeOf = (id: ScenarioId): ScenarioTheme | undefined => shippedRegistry().require(id).scenario.theme;
const requireTheme = (id: ScenarioId): ScenarioTheme => {
  const theme = themeOf(id);
  if (theme === undefined) throw new Error(`${id} has no theme.`);
  return theme;
};

/** An opaque `hsla(h, s%, l%, 1)` colour's red, green and blue, 0 to 1. */
function rgbOf(colour: string): readonly [number, number, number] {
  const [h = 0, s = 0, l = 0] = (colour.match(/[\d.]+/gu) ?? []).map(Number);
  const chroma = ((1 - Math.abs((2 * l) / 100 - 1)) * s) / 100;
  const channel = (n: number): number => {
    const k = (n + h / 30) % 12;
    return l / 100 - (chroma / 2) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [channel(0), channel(8), channel(4)];
}

/** WCAG 2 contrast ratio of two opaque `hsla()` colours. */
function contrast(a: string, b: string): number {
  const luminance = (colour: string): number => {
    const linear = (c: number): number => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const [red, green, blue] = rgbOf(colour);
    return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
  };
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** The `:root` colour each theme colour overrides, as `_base.scss` sets it. */
function stylesheetDefaults(): Record<ThemeColour, string> {
  const scss = readFileSync("src/main/styles/_base.scss", "utf8");
  return Object.fromEntries(
    themeColourNames.map((name) => {
      const found = new RegExp(`\\n\\s*${themeVariableNames[name]}:\\s*(hsla\\([^)]*\\));`, "i").exec(scss);
      if (found?.[1] === undefined) throw new Error(`${themeVariableNames[name]} is not set in _base.scss.`);
      return [name, found[1]];
    })
  ) as Record<ThemeColour, string>;
}

function fakeRoot() {
  const properties = new Map<string, string>();
  return {
    dataset: {} as DOMStringMap,
    properties,
    style: {
      removeProperty: (name: string): string => {
        properties.delete(name);
        return "";
      },
      setProperty: (name: string, value: string | null): void => {
        properties.set(name, value ?? "");
      }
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

  it("takes every colour as hsla(), and nothing else", () => {
    expect(themeSchema.safeParse({ ui: spainUi() }).success).toBe(true);
    expect(themeSchema.safeParse({ ui: { ...spainUi(), paper: "#fbf6ea" } }).success).toBe(false);
    expect(themeSchema.safeParse({ ui: { ...spainUi(), paper: "hsla(42, 68%, 95%)" } }).success).toBe(false);
    expect(themeSchema.safeParse({ ui: { ...spainUi(), paper: "hsla(400, 68%, 95%, 1)" } }).success).toBe(false);
    expect(themeSchema.safeParse({ ui: { ...spainUi(), paper: "hsla(42, 168%, 95%, 1)" } }).success).toBe(false);
    expect(themeSchema.safeParse({ ui: { ...spainUi(), paper: "hsla(42, 68%, 95%, 1.5)" } }).success).toBe(false);
    expect(themeSchema.safeParse({ ui: { ...spainUi(), paper: "hsla(42.5, 68%, 95%, 0.5)" } }).success).toBe(true);
    expect(themeSchema.safeParse({ ui: { ...spainUi(), ink: "black" } }).success).toBe(false);
    const missing = Object.fromEntries(Object.entries(spainUi()).filter(([name]) => name !== "rule"));
    expect(themeSchema.safeParse({ ui: missing }).success).toBe(false);
    expect(themeSchema.safeParse({ ui: { ...spainUi(), shadow: "hsla(0, 0%, 0%, 1)" } }).success).toBe(false);
    expect(themeSchema.safeParse({}).success).toBe(false);
  });

  it("is optional: a scenario without one keeps the game's colours", () => {
    expect(themeOf(tinyId)).toBeUndefined();
    expect(shippedRegistry().problems).toEqual([]);
  });

  it("gives Spain exactly the stylesheet's own colours", () => {
    expect(requireTheme(spainId).ui).toEqual(stylesheetDefaults());
  });

  it("gives Europe 1805 panels of its own, slightly blue", () => {
    const europe = requireTheme(europeId).ui;
    const panels = ["canvas", "paper", "paperDeep", "ink", "inkSoft", "rule", "accent", "accentDark"] as const;
    expect(panels.filter((name) => europe[name] === stylesheetDefaults()[name])).toEqual([]);
    for (const name of ["canvas", "paper", "paperDeep", "rule"] as const) {
      const [red, , blue] = rgbOf(europe[name]);
      expect(blue, name).toBeGreaterThan(red);
    }
  });

  it("keeps every shipped palette readable: body text 7:1 and accents 4.5:1", () => {
    for (const { id } of shippedRegistry().list()) {
      const ui = themeOf(id)?.ui;
      if (ui === undefined) continue;
      for (const text of [ui.ink, ui.inkSoft])
        expect(contrast(text, ui.paper), `${id} body text`).toBeGreaterThanOrEqual(7);
      for (const ground of [ui.paperDeep, ui.canvas]) {
        expect(contrast(ui.ink, ground), `${id} ink`).toBeGreaterThanOrEqual(7);
        // Secondary text off the paper keeps the 4.5:1 floor (Spain's own inkSoft is 6.1:1 on canvas).
        expect(contrast(ui.inkSoft, ground), `${id} soft ink`).toBeGreaterThanOrEqual(4.5);
      }
      for (const accent of [ui.accent, ui.accentDark]) {
        for (const ground of [ui.paper, ui.paperDeep])
          expect(contrast(accent, ground), `${id} accent`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("keeps every attack line band 3:1 against the paper its halo is, and the canvas", () => {
    for (const id of [spainId, europeId]) {
      const theme = requireTheme(id);
      const colours = theme.forecastBands?.colours;
      expect(colours, id).toBeDefined();
      for (const [band, colour] of Object.entries(colours ?? {})) {
        for (const ground of [theme.ui.paper, theme.ui.canvas])
          expect(contrast(colour, ground), `${id} ${band}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("loads a theme without attack line bands, which keep the route colour", () => {
    const path = "src/scenarios/spanish-civil-war-1936/scenario.json";
    const document = JSON.parse(readFileSync(path, "utf8")) as { theme: { forecastBands?: unknown; ui: unknown } };
    const { forecastBands, ...plain } = document.theme;
    expect(forecastBands).toBeDefined();
    const { scenario } = loadRules({ scenarioDocument: { ...document, theme: plain }, scenarioPath: path });
    expect(scenario.theme).toEqual({ ui: requireTheme(spainId).ui });
    expect(scenario.theme && "forecastBands" in scenario.theme).toBe(false);
  });

  it("names a variable for each colour", () => {
    expect([...themeColourNames].sort()).toEqual(Object.keys(themeVariableNames).sort());
    expect(themeVariables(requireTheme(europeId))).toMatchObject({
      "--accent": "hsla(150, 45%, 22%, 1)",
      "--accent-dark": "hsla(150, 47%, 15%, 1)",
      "--canvas": "hsla(214, 26%, 84%, 1)",
      "--gold-bright": "hsla(45, 87%, 62%, 1)",
      "--ink": "hsla(226, 24%, 13%, 1)",
      "--ink-soft": "hsla(224, 12%, 32%, 1)",
      "--paper": "hsla(210, 45%, 96%, 1)",
      "--paper-deep": "hsla(213, 32%, 89%, 1)",
      "--route-halo": "hsla(210, 45%, 96%, 0.88)",
      "--rule": "hsla(214, 20%, 72%, 1)"
    });
    expect(Object.keys(themeVariables(requireTheme(europeId)))).toHaveLength(themeColourNames.length);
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
    expect(root.properties.get("--paper")).toBe("hsla(210, 45%, 96%, 1)");
    expect(root.properties.size).toBe(themeColourNames.length);
    applyDisplay(root, defaultDisplay, undefined);
    expect(root.dataset["size"]).toBe("standard");
    expect(root.properties.size).toBe(0);
    // The pane width the player dragged to, and back to the stylesheet's.
    applyDisplay(root, { ...defaultDisplay, paneWidth: 480 }, undefined);
    expect(root.properties.get("--pane-width")).toBe("480px");
    applyDisplay(root, defaultDisplay, undefined);
    expect(root.properties.has("--pane-width")).toBe(false);
  });

  it("follows the game on screen: the start and setup screens keep the defaults", () => {
    const store = testStore();
    const stop = startDisplay({
      registry: shippedRegistry(),
      root: document.documentElement,
      storage: () => localStorage,
      store
    });
    expect(document.documentElement.dataset["size"]).toBe("standard");
    expect(rootStyle("--paper")).toBe("");
    store.dispatch(openSetup());
    store.dispatch(chooseScenario(spainId));
    expect(rootStyle("--paper")).toBe("");
    store.dispatch(startGame());
    expect(store.getState().game.session.phase).toBe("planning");
    expect(rootStyle("--accent")).toBe(requireTheme(spainId).ui.accent);
    expect(rootStyle("--paper-deep")).toBe(requireTheme(spainId).ui.paperDeep);
    store.dispatch(returnHome());
    expect(rootStyle("--accent")).toBe("");
    stop();
  });

  it("uses the theme of whichever scenario the game is", () => {
    const state = testStore().getState();
    const playing = (scenarioId: ScenarioId): RootState =>
      ({
        ...state,
        game: { ...state.game, session: { game: { scenarioId }, phase: "resolution" } }
      }) as unknown as RootState;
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
      storage: () => ({
        getItem: () => null,
        setItem: (key, value) => {
          written.push(`${key}=${value}`);
        }
      }),
      store
    });
    store.dispatch(openSetup());
    expect(written).toEqual([]);
    store.dispatch(setDisplaySize("large"));
    expect(document.documentElement.dataset["size"]).toBe("large");
    expect(written).toEqual([`${displayStorageKey}={"reviewOrders":true,"size":"large"}`]);
    stop();
    store.dispatch(setDisplaySize("standard"));
    expect(document.documentElement.dataset["size"]).toBe("large");
  });
});
