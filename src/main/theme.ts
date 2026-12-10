import type { ScenarioTheme, ThemeColour } from "./engine/types";

/** `paperDeep` to `--paper-deep`. */
const variableOf = (colour: ThemeColour): `--${string}` =>
  `--${colour.replace(/[A-Z]/gu, (letter) => `-${letter.toLowerCase()}`)}`;

const themeColours: readonly ThemeColour[] = [
  "accent",
  "accentDark",
  "bounce",
  "canvas",
  "disband",
  "focus",
  "gold",
  "goldBright",
  "goldGlint",
  "goldWash",
  "ink",
  "inkSoft",
  "paper",
  "paperDeep",
  "route",
  "routeHalo",
  "rule",
  "success",
  "wood"
];

/** The stylesheet variable each theme colour sets (`styles/_base.scss` holds the defaults). */
export const themeVariableNames: Readonly<Record<ThemeColour, `--${string}`>> = Object.fromEntries(
  themeColours.map((colour) => [colour, variableOf(colour)])
) as Record<ThemeColour, `--${string}`>;

/** The CSS variables a scenario's theme sets, by variable name. */
export function themeVariables(theme: ScenarioTheme): Readonly<Record<string, string>> {
  return Object.fromEntries(
    Object.entries(themeVariableNames).map(([colour, variable]) => [variable, theme.ui[colour as ThemeColour]])
  );
}
