import type { ScenarioTheme, ThemeColour } from "../engine/types";

/** U-35: the stylesheet variable each theme colour sets (`styles/_base.scss` holds the defaults). */
export const themeVariableNames: Readonly<Record<ThemeColour, `--${string}`>> = {
  accent: "--accent",
  accentDark: "--accent-dark",
  canvas: "--canvas",
  ink: "--ink",
  inkSoft: "--ink-soft",
  paper: "--paper",
  paperDeep: "--paper-deep",
  rule: "--rule"
};

/** The CSS variables a scenario's theme sets, by variable name. */
export function themeVariables(theme: ScenarioTheme): Readonly<Record<string, string>> {
  return Object.fromEntries(Object.entries(themeVariableNames).map(([colour, variable]) => [variable, theme.ui[colour as ThemeColour]]));
}
