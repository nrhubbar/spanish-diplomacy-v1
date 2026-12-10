import type { JSX } from "react";
import { WeatherIcon } from "../../components/weather/WeatherIcon";
import type {
  FactionId,
  FrostbiteOutcome,
  Scenario,
  TimeRanOutOutcome,
  TurnResolutionResult,
  WeatherRolledOutcome
} from "../../engine/types";
import { rolledWeather } from "../../presentation/words/weather";
import { describeFrostbite, describeTimeRanOut, describeTimeRanOutFor } from "../../presentation/report/system/weather";
import "../../i18n/en/summary";
import { useT } from "../../i18n/useT";

/**
 * The turn report's conditions: whose time ran out and how many units held, the
 * weather the turn was fought in, and frostbite. Nothing renders when none of them happened.
 */
export function TurnConditions({
  result,
  scenario,
  viewer
}: {
  readonly result: TurnResolutionResult;
  readonly scenario: Scenario;
  readonly viewer?: FactionId | undefined;
}): JSX.Element | null {
  const t = useT();
  const ranOut = result.outcomes.filter((outcome): outcome is TimeRanOutOutcome => outcome.kind === "time-ran-out");
  const frostbite = result.outcomes.filter((outcome): outcome is FrostbiteOutcome => outcome.kind === "frostbite");
  const rolled = result.outcomes.find((outcome): outcome is WeatherRolledOutcome => outcome.kind === "weather-rolled");
  if (ranOut.length === 0 && frostbite.length === 0 && rolled === undefined) return null;
  return (
    <section aria-labelledby="conditions-title" className="pane-section turn-conditions">
      <h3 id="conditions-title">{t("summary.conditions")}</h3>
      {ranOut.length === 0 ? null : (
        <ul className="time-ran-out-list">
          {ranOut.map((outcome) => (
            <li key={outcome.factionId}>
              {viewer === undefined
                ? describeTimeRanOut(scenario, outcome)
                : describeTimeRanOutFor(
                    scenario,
                    outcome,
                    viewer,
                    result.submittedOrders.filter((order) => order.factionId === outcome.factionId).length
                  )}
            </li>
          ))}
        </ul>
      )}
      {rolled === undefined ? null : (
        <ul aria-label={t("summary.weather")} className="weather-report">
          {rolledWeather(scenario, rolled).map(({ text, weatherId, zoneId }) => (
            <li data-weather={weatherId} key={zoneId}>
              <WeatherIcon weatherId={weatherId} />
              <span>{text}</span>
            </li>
          ))}
        </ul>
      )}
      {frostbite.length === 0 ? null : (
        <ul className="frostbite-list">
          {frostbite.map((outcome) => (
            <li key={outcome.unitId}>{describeFrostbite(scenario, outcome)}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
