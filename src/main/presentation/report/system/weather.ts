import type {
  WeatherTurnOutcome,
  FactionId,
  FrostbiteOutcome,
  Scenario,
  TimeRanOutOutcome
} from "../../../engine/types";
import { weatherOutcome, weatherRules } from "../../../engine/weather";
import { t } from "../../../i18n";
import type { ReportLines } from "./lines";
import { factionName, territoryName, unitName } from "../../words/names";
import "../../../i18n/en/report";

/**
 * The weather outcomes as report sentences. All are public. The turn report's
 * Conditions section (`screens/report/TurnConditions.tsx`) shows them with icons.
 */
export const weatherLines: ReportLines<WeatherTurnOutcome> = {
  frostbite: (outcome, { scenario }) => describeFrostbite(scenario, outcome),
  "time-ran-out": (outcome, { scenario }) => describeTimeRanOut(scenario, outcome),
  "weather-rolled": (outcome, { scenario }) => {
    const zones = (weatherRules(scenario)?.zones ?? []).flatMap((zone) => {
      const id = outcome.weather.outcomes[zone.id];
      const weather = id === undefined ? undefined : weatherOutcome(scenario, id);
      return weather === undefined ? [] : [t("report.weatherZone", { weather: weather.name, zone: zone.name })];
    });
    return zones.length === 0
      ? t("report.weatherRolled", { turn: outcome.turnNumber })
      : t("report.weather", { turn: outcome.turnNumber, zones: zones.join(", ") });
  }
};

/** "Republican Government's time ran out: 3 units held." */
export function describeTimeRanOut(scenario: Scenario, outcome: TimeRanOutOutcome): string {
  return t("report.timeRanOut", { count: outcome.heldUnitCount, side: factionName(scenario, outcome.factionId) });
}

/**
 * The same, said to the person reading: you are told you did not send in time and what stood in your
 * place ("your saved orders were used", or none were saved); the others are told who did not send.
 */
export function describeTimeRanOutFor(
  scenario: Scenario,
  outcome: TimeRanOutOutcome,
  viewer: FactionId,
  savedOrders: number
): string {
  const count = outcome.heldUnitCount;
  const late =
    outcome.factionId !== viewer
      ? t("report.lateOther", { side: factionName(scenario, outcome.factionId) })
      : t(savedOrders === 0 ? "report.lateNoneSaved" : "report.lateSaved");
  return count === 0 ? late : `${late} ${t("report.lateHeld", { count })}`;
}

/** "Durruti Column lost 125 men to frostbite in Arag\u00f3n." */
export function describeFrostbite(scenario: Scenario, outcome: FrostbiteOutcome): string {
  const values = {
    men: outcome.men,
    place: territoryName(scenario, outcome.territoryId),
    unit: unitName(scenario, outcome.unitId)
  };
  return t(outcome.destroyed === true ? "report.frostbiteBroke" : "report.frostbite", values);
}
