import type { ScenarioTheme } from "./engine/types";
import { themeVariableNames, themeVariables } from "./presentation/theme";
import type { ScenarioRegistry } from "./scenarios/registry";
import { type DisplayState, type DisplayStorage, keepDisplay } from "./state/displaySlice";
import { isInGame } from "./state/session";
import type { RootState } from "./state/store";

/** The parts of the document root the display settings write. */
export interface DisplayRoot {
  readonly dataset: DOMStringMap;
  readonly style: Pick<CSSStyleDeclaration, "removeProperty" | "setProperty">;
}

/**
 * U-4, U-35: the size setting as `data-size` on the root, and a theme's colours over the
 * stylesheet's own; without a theme the stylesheet's come back.
 */
export function applyDisplay(root: DisplayRoot, display: DisplayState, theme: ScenarioTheme | undefined): void {
  root.dataset["size"] = display.size;
  // Revision 3 (item 22): the docked pane's width the player dragged it to.
  if (display.paneWidth === undefined) root.style.removeProperty("--pane-width");
  else root.style.setProperty("--pane-width", `${String(display.paneWidth)}px`);
  if (theme === undefined) {
    for (const variable of Object.values(themeVariableNames)) root.style.removeProperty(variable);
    return;
  }
  for (const [variable, value] of Object.entries(themeVariables(theme))) root.style.setProperty(variable, value);
}

/** The theme of the game on screen. The start, settings and setup screens keep the game's own colours. */
export function activeTheme(state: RootState, registry: Pick<ScenarioRegistry, "require">): ScenarioTheme | undefined {
  const { session } = state.game;
  return isInGame(session) ? registry.require(session.game.scenarioId).scenario.theme : undefined;
}

export interface DisplaySources {
  readonly registry: Pick<ScenarioRegistry, "require">;
  readonly root: DisplayRoot;
  readonly storage: DisplayStorage;
  readonly store: { getState(): RootState; subscribe(listener: () => void): () => void };
}

/** Applies the display settings now and whenever they or the game change, and keeps the size in the browser. Returns a stop. */
export function startDisplay({ registry, root, storage, store }: DisplaySources): () => void {
  let { display } = store.getState();
  let theme = activeTheme(store.getState(), registry);
  applyDisplay(root, display, theme);
  return store.subscribe(() => {
    const state = store.getState();
    const nextTheme = activeTheme(state, registry);
    if (state.display === display && nextTheme === theme) return;
    if (state.display !== display) keepDisplay(storage, state.display);
    display = state.display;
    theme = nextTheme;
    applyDisplay(root, display, theme);
  });
}
