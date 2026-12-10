import type { JSX } from "react";
import type { WeatherId } from "../../engine/types";
import type { FactKind } from "../../presentation/card/placeFacts";
import { IconTip } from "../IconTip";
import { LineIcon } from "../LineIcon";
import { WeatherIcon } from "../weather/WeatherIcon";

/**
 * The icons of the place card's facts grid, like a printed data card's. The icon is
 * all the grid shows of a figure's name, so each one is spoken by its `label`.
 */
const shapes: Readonly<Record<FactKind, string>> = {
  attack: "M4 4l12 12M13 19l6-6M17 17l3 3M20 4 8 16M5 13l6 6M7 17l-3 3",
  defence: "M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z",
  men: "M8 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM4 21v-6a4 4 0 0 1 8 0v6M16 5a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM14 12.5a3.5 3.5 0 0 1 6 2.5v6",
  money: "M3 20h8l-1.5-4h-5zM13 20h8l-1.5-4h-5zM8 14h8l-1.5-4h-5z",
  people: "M10 4a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM4 20v-2a6 6 0 0 1 12 0v2M19 8v6M16 11h6",
  works: "M10 3h4M12 3v9M8 12h8v3a4 4 0 0 1-8 0zM3 21h18",
  barricades: "M3 11h18M4 19l5-12M9 19 4 7M15 19l5-12M20 19l-5-12",
  resistance: "M5 21V4M5 4h11l-2 4 2 4H5",
  fort: "M4 21V9h3v2h3V9h4v2h3V9h3v12zM10 21v-4a2 2 0 0 1 4 0v4",
  pass: "M2 20l7-12 4 6 3-4 6 10z",
  weather: "M7 17.5h10a3.5 3.5 0 0 0 .4-7A5 5 0 0 0 8 9.6a4 4 0 0 0-1 7.9z",
  moves: "M4 12h13M13 7l5 5-5 5M4 7v10",
  morale: "M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z",
  general: "M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.9z",
  arms: "M3 17h12l3-3h3M6 17v3M12 17v3M5 14l4-6 4 6",
  fatigue: "M12 4v8l4 3M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18z",
  amphibious: "M3 18c2 0 2-1.5 4.5-1.5S10 18 12 18s2-1.5 4.5-1.5S19 18 21 18M7 13l5-8 5 8z",
  air: "M12 3v18M4 12l8-3 8 3M9 19h6",
  odds: "M5 19 19 5M7 5a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM17 15a2 2 0 1 1 0 4 2 2 0 0 1 0-4z"
};

/**
 * A fact's icon as a button with its meaning: a tap (or a resting pointer,
 * or focus) shows `note` under it. The icon itself is then decorative; the button names it.
 */
export function FactTip({
  kind,
  label,
  note,
  weatherId
}: {
  readonly kind: FactKind;
  readonly label: string;
  readonly note: string;
  readonly weatherId?: WeatherId;
}): JSX.Element {
  return (
    <IconTip name={label} note={note}>
      {weatherId === undefined ? (
        <LineIcon name={kind}>
          <path d={shapes[kind]} />
        </LineIcon>
      ) : (
        <span className="fact-weather">
          <WeatherIcon weatherId={weatherId} />
        </span>
      )}
    </IconTip>
  );
}

export function FactIcon({
  kind,
  label,
  weatherId
}: {
  readonly kind: FactKind;
  readonly label: string;
  readonly weatherId?: WeatherId;
}): JSX.Element {
  if (weatherId !== undefined) {
    return (
      <span aria-label={label} className="fact-weather" role="img">
        <WeatherIcon weatherId={weatherId} />
      </span>
    );
  }
  return (
    <LineIcon label={label} name={kind}>
      <path d={shapes[kind]} />
    </LineIcon>
  );
}
