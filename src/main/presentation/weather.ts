import type { Scenario, WeatherOutcome, WeatherRolledOutcome } from "../engine/types";
import { weatherOutcome, weatherRules } from "../engine/weather";

/** T3: the weather as the chips, the pane's forecast and the turn report show it. */

/** The turn's weather rolls, "Centre: Rain", zone by zone. */
export function rolledWeather(scenario: Scenario, rolled: WeatherRolledOutcome): readonly { readonly text: string; readonly weatherId: WeatherOutcome["id"]; readonly zoneId: string }[] {
  return (weatherRules(scenario)?.zones ?? []).flatMap((zone) => {
    const id = rolled.weather.outcomes[zone.id];
    const weather = id === undefined ? undefined : weatherOutcome(scenario, id);
    return weather === undefined ? [] : [{ text: `${zone.name}: ${weather.name}`, weatherId: weather.id, zoneId: zone.id }];
  });
}
