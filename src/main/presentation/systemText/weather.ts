import type { WeatherTurnOutcome } from "../../engine/types";
import { weatherOutcome, weatherRules } from "../../engine/weather";
import { t } from "../../i18n";
import "../../i18n/en/report";
import { describeFrostbite, describeTimeRanOut } from "../weatherText";
import type { ReportLines } from "./lines";

/**
 * T2, T4, T6: the weather outcomes as report sentences. All are public. The turn report's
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
