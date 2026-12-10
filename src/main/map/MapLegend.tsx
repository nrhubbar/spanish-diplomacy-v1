import type { JSX } from "react";
import { battleResults, type GameState, type Scenario } from "../engine/types";
import { isBattle, resultKeyOf } from "../presentation/battle/grades";
import { medallionMarkup } from "../assets/outcomes/outcomeArt";
import { kindsOnBoard } from "../presentation/board/layers";
import { type OutcomeKey, outcomeKeys } from "../presentation/report/outcomeKeys";
import { outcomeText } from "../presentation/report/outcomeText";
import { retreatRoutes } from "./routes";
import type { MapView } from "./view";
import { WorksBadge } from "./WorksBadge";
import { EconomyIcon } from "../components/economy/EconomyIcon";
import { glyphs } from "../presentation/words/glyphs";
import { SiteIcon } from "../components/SiteIcons";
import { defaultLayers, type LayerId } from "./layers/layerChoice";
import { roadKinds } from "./layers/roads";
import "../i18n/en/shell";
import { useT } from "../i18n/useT";
import type { MessageKey } from "../i18n";
import type { ForecastBand, ForecastBands } from "../engine/types";
import { bandDashes, bandLegend, forecastBands, placeForecasts, plannedOf } from "./attackForecast";

/** Legend entries come from what the map is actually showing, layers included. */
export function legendEntries(
  scenario: Scenario,
  game: GameState,
  view: MapView,
  layers: readonly LayerId[] = defaultLayers
): readonly string[] {
  const controls = Object.values(game.control);
  const routeKinds = new Set(view.outcomes.map((outcome) => outcome.kind));
  const results = new Set(
    view.outcomes.flatMap((outcome) => (isBattle(outcome) ? [resultKeyOf(scenario, outcome)] : []))
  );
  const units = Object.values(game.units);
  const kinds = kindsOnBoard(scenario, game);
  const lines = layers.includes("order-lines");
  const roads = layers.includes("roads") ? roadKinds(scenario) : undefined;
  // Notes 1 and 6: the four bands, while a planned attack's line is drawn in one (joining a fight has no chance, so no band).
  const banded =
    lines &&
    scenario.theme?.forecastBands !== undefined &&
    [...placeForecasts(scenario, game, plannedOf(view)).values()].some((place) => place.chance !== undefined);
  return [
    ...(controls.some((control) => control.kind === "contested") ? ["contested"] : []),
    ...(scenario.connections.some((connection) => connection.kind === "sea") ? ["sea"] : []),
    ...(view.destinationIds.length > 0 ? ["destination"] : []),
    ...(lines && view.plannedOrders.length > 0 ? ["planned"] : []),
    ...(banded ? forecastBands.map((band) => `forecast-${band}`) : []),
    ...(lines && (routeKinds.has("successful-move") || routeKinds.has("reinforcement-arrived")) ? ["moved"] : []),
    ...(lines && routeKinds.has("bounced-move") ? ["bounced"] : []),
    ...(lines && routeKinds.has("disbanded-move") ? ["disbanded"] : []),
    ...(lines && view.outcomes.some((outcome) => retreatRoutes(outcome).length > 0) ? ["retreat"] : []),
    ...(layers.includes("battles") ? battleResults.filter((result) => results.has(result)) : []),
    ...(units.some((unit) => unit.morale.demoralized) ? ["demoralized"] : []),
    ...(Object.values(game.fortification).some((works) => works.level > 0) ? ["dug-in"] : []),
    // Rail, aircraft and generals, where the map shows them.
    ...(layers.includes("rail") && Object.values(game.subTerritories).some((site) => site.rail > 0) ? ["rail"] : []),
    // The Roads layer's kinds, where the scenario has them.
    ...(roads?.main === true ? ["main-road"] : []),
    ...(roads?.track === true ? ["track"] : []),
    ...(roads?.pass === true ? ["pass"] : []),
    ...(kinds.has("air") ? ["aircraft"] : []),
    ...(kinds.has("general") ? ["general"] : [])
  ];
}

const labels: Readonly<Partial<Record<string, MessageKey>>> = {
  bounced: "shell.legend.bounced",
  contested: "shell.legend.contested",
  destination: "shell.legend.destination",
  disbanded: "shell.legend.disbanded",
  moved: "shell.legend.moved",
  retreat: "shell.legend.retreat",
  planned: "shell.legend.planned",
  sea: "shell.legend.sea",
  demoralized: "shell.legend.demoralized",
  "dug-in": "shell.legend.dugIn",
  rail: "shell.legend.rail",
  "main-road": "shell.legend.mainRoad",
  track: "shell.legend.track",
  pass: "shell.legend.pass",
  aircraft: "shell.legend.aircraft",
  general: "shell.legend.general"
};

/** Battle results and statuses draw H's medallion, with a neutral ring: they are not one faction's. */
const legendRing = "hsla(29, 17%, 30%, 1)";

/** A legend row's words: its own, or a battle result's title. */
function labelOf(
  entry: string,
  key: OutcomeKey | undefined,
  translate: (key: MessageKey, params?: Readonly<Record<string, string>>) => string
): string {
  const own = labels[entry];
  if (own !== undefined) return translate(own);
  return key === undefined ? entry : translate("shell.legend.battle", { result: outcomeText[key].title });
}

function outcomeEntry(entry: string): OutcomeKey | undefined {
  return outcomeKeys.find((key) => key === entry);
}

/** The band a legend entry names, if it is one. */
function bandOf(entry: string): ForecastBand | undefined {
  return forecastBands.find((band) => entry === `forecast-${band}`);
}

/** A band's line as the map draws it: its colour and its dash. */
function BandSwatch({ band, bands }: { readonly band: ForecastBand; readonly bands: ForecastBands }): JSX.Element {
  return (
    <span aria-hidden="true" className="legend-icon legend-band" data-forecast-band={band}>
      <svg viewBox="0 0 28 8">
        <line
          stroke={bands.colours[band]}
          strokeDasharray={bandDashes[band].join(" ")}
          strokeLinecap={band === "impossible" ? "round" : "butt"}
          strokeWidth={3}
          x1={1}
          x2={27}
          y1={4}
          y2={4}
        />
      </svg>
    </span>
  );
}

function Swatch({ entry }: { readonly entry: string }): JSX.Element {
  const key = outcomeEntry(entry);
  if (key === "dug-in")
    return (
      <span className="legend-icon">
        <WorksBadge level={2} max={3} />
      </span>
    );
  if (entry === "rail")
    return (
      <span aria-hidden="true" className="legend-icon">
        <SiteIcon kind="rail" />
      </span>
    );
  if (entry === "aircraft")
    return (
      <span aria-hidden="true" className="legend-icon">
        <EconomyIcon name="plane" />
      </span>
    );
  if (entry === "pass")
    return (
      <span aria-hidden="true" className="legend-icon legend-pass">
        <svg viewBox="-7 -7 14 14">
          <circle className="road-pass-disc" r={6} />
          <path className="road-pass-chevron" d="M-3.5 2 L0 -2 L3.5 2" />
        </svg>
      </span>
    );
  if (entry === "general")
    return (
      <span aria-hidden="true" className="legend-icon legend-glyph">
        {glyphs.star}
      </span>
    );
  return key === undefined ? (
    <span aria-hidden="true" className={`legend-swatch legend-${entry}`} />
  ) : (
    <span
      aria-hidden="true"
      className="legend-icon legend-medallion"
      dangerouslySetInnerHTML={{ __html: medallionMarkup(key, legendRing) }}
    />
  );
}

interface MapLegendProps {
  readonly game: GameState;
  /** In a card under More: the list alone, never folded. */
  readonly inCard?: boolean;
  /** The layers shown, so the legend names only what is drawn. */
  readonly layers?: readonly LayerId[];
  readonly scenario: Scenario;
  readonly view: MapView;
}

export function MapLegend({
  game,
  inCard = false,
  layers = defaultLayers,
  scenario,
  view
}: MapLegendProps): JSX.Element {
  const t = useT();
  const present = new Set(
    Object.values(game.control).flatMap((control) =>
      control.kind === "controlled" ? [control.factionId] : control.factionIds
    )
  );
  const hasArmies = Object.keys(game.units).length > 0;
  const list = (
    <ul className="map-legend-list">
      {scenario.factions
        .filter((faction) => present.has(faction.id))
        .map((faction) => (
          <li key={faction.id}>
            <span aria-hidden="true" className="legend-swatch" style={{ background: faction.color }} />
            {faction.name}
          </li>
        ))}
      {hasArmies ? (
        <li>
          <span aria-hidden="true" className="legend-counter">
            12-23
          </span>
          {t("shell.map.legendUnits")}
        </li>
      ) : null}
      {legendEntries(scenario, game, view, layers).map((entry) => {
        const key = outcomeEntry(entry);
        const band = bandOf(entry);
        const bands = scenario.theme?.forecastBands;
        return (
          <li key={entry}>
            {band === undefined || bands === undefined ? (
              <Swatch entry={entry} />
            ) : (
              <BandSwatch band={band} bands={bands} />
            )}
            {band === undefined || bands === undefined ? labelOf(entry, key, t) : bandLegend(band, bands)}
          </li>
        );
      })}
    </ul>
  );
  return inCard ? (
    list
  ) : (
    <details className="map-legend" data-map-control="">
      <summary>{t("shell.more.legend")}</summary>
      {list}
    </details>
  );
}
