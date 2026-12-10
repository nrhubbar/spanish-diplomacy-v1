import type { Scenario, WeatherOutcome, WeatherRolledOutcome, WeatherId } from "../../engine/types";
import { weatherOutcome, weatherRules } from "../../engine/weather";

/** The weather as the chips, the pane's forecast and the turn report show it. */

/** The turn's weather rolls, "Centre: Rain", zone by zone. */
export function rolledWeather(
  scenario: Scenario,
  rolled: WeatherRolledOutcome
): readonly { readonly text: string; readonly weatherId: WeatherOutcome["id"]; readonly zoneId: string }[] {
  return (weatherRules(scenario)?.zones ?? []).flatMap((zone) => {
    const id = rolled.weather.outcomes[zone.id];
    const weather = id === undefined ? undefined : weatherOutcome(scenario, id);
    return weather === undefined
      ? []
      : [{ text: `${zone.name}: ${weather.name}`, weatherId: weather.id, zoneId: zone.id }];
  });
}

/**
 * A weather modifier's name on a battle card or destination row, from the outcome id
 * ("severe-cold" reads "Severe cold"). The modifier carries only the id, and these lines have
 * no scenario at hand; the ids are the names written in lower kebab case.
 */
export function weatherModifierName(weatherId: WeatherId): string {
  const words = weatherId.split("-").join(" ");
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
}
