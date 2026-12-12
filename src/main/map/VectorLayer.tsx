import { type JSX, memo, type ReactNode } from "react";
import type { FactionId, GameState, Scenario, TerritoryId } from "../engine/types";
import type { MapPackage, MapRect } from "../scenarios/loader";
import { requireFaction } from "../engine/lookup";
import { hasSubTerritories } from "../presentation/board/holdings";
import { territoryName } from "../presentation/words/names";
import { territoryAnchor } from "./anchors";
import { nearestCopy, type SemanticLevel } from "./camera";
import type { PreparedGeometry } from "./markup";
import { contextLabelType } from "./placement";
import { RouteLayer, type RouteForecast } from "./RouteLayer";
import { cityId } from "./ornaments";
import { routeCurve, seaLanes } from "./routes";
import { highlightedTerritoryId, type MapView } from "./view";
import { RiverLayer, WaterLabelLayer } from "./WaterLayer";
import type { VisibleWater } from "./waterLabels";
import { t } from "../i18n";
import "../i18n/en/shell";

interface VectorLayerProps {
  /** The neutral labels to draw, already checked against the screen edges and counters. */
  readonly contextLabels: MapPackage["contextLabels"];
  /** The shifts of the copies of the map in view (`worldCopies`); absent, only the map itself. */
  readonly copies?: readonly number[];
  /** Notes 1 and 6: the planned attack lines' forecast, for their colours and names. */
  readonly forecast?: RouteForecast;
  readonly game: GameState;
  readonly geometry: PreparedGeometry;
  /** Names that would cover a marker or another name (`chooseDetail`): not drawn. */
  readonly hiddenNames: ReadonlySet<TerritoryId>;
  /** City dots that give way (`chooseDetail`'s `hiddenOrnaments`). */
  readonly hiddenOrnaments: ReadonlySet<string>;
  readonly level: SemanticLevel;
  readonly map: MapPackage;
  /** The order lines layer is on; off, the route layer is not mounted. */
  readonly orderLines: boolean;
  /** Map units per screen pixel; every stroke, label, and icon is sized with it. */
  /** The small text size in pixels; territory and city names print at it. */
  readonly labelPx: number;
  readonly unit: number;
  readonly scenario: Scenario;
  /** Drawn in screen pixels over the shapes and under every name and city (the rail). */
  readonly underlay?: ReactNode;
  readonly view: MapView;
  readonly visible: MapRect;
  /** The water names to draw, already checked against the screen edges and counters. */
  readonly water: VisibleWater;
}

/** Stable region geometry; re-rendered only when the package changes, never on pan or zoom. */
const Geometry = memo(function Geometry({ markup }: { readonly markup: string }): JSX.Element {
  return <g className="map-geometry" dangerouslySetInnerHTML={{ __html: markup }} />;
});

/**
 * A copy of the map one turn of the world east or west, inert to the keyboard and to screen
 * readers; the map itself (shift 0) is drawn as it always was.
 */
function WorldCopy({ children, shift }: { readonly children: ReactNode; readonly shift: number }): JSX.Element {
  if (shift === 0) return <>{children}</>;
  return (
    <g aria-hidden="true" className="map-world-copy" transform={`translate(${String(shift)} 0)`}>
      {children}
    </g>
  );
}

const inertCopies = new WeakMap<PreparedGeometry, string>();

/**
 * The territory markup for a copy of the map: still tapped by its places (`data-territory-id`),
 * but with no ids, roles, names or tab stops to repeat the map's own.
 */
export function inertMarkup(geometry: PreparedGeometry): string {
  const cached = inertCopies.get(geometry);
  if (cached !== undefined) return cached;
  const markup = geometry.markup.replace(/\s(?:id|role|tabindex|aria-label)="[^"]*"/g, "");
  inertCopies.set(geometry, markup);
  return markup;
}

/**
 * Region borders, drawn from the same outlines as the regions but in their own layer, so rivers
 * can sit between the territory wash and the borders.
 */
const Borders = memo(function Borders({
  outlines,
  seaZones
}: {
  readonly outlines: PreparedGeometry["outlines"];
  readonly seaZones: PreparedGeometry["seaZones"];
}): JSX.Element {
  return (
    <g
      aria-hidden="true"
      className="map-borders"
      dangerouslySetInnerHTML={{
        __html: [...outlines]
          .filter(([id]) => !seaZones.has(id))
          .map(([, outline]) => outline)
          .join("")
      }}
    />
  );
});

export function VectorLayer({
  contextLabels,
  copies,
  forecast,
  game,
  geometry,
  hiddenNames,
  hiddenOrnaments,
  labelPx,
  level,
  map,
  orderLines,
  scenario,
  underlay,
  unit,
  view,
  visible,
  water
}: VectorLayerProps): JSX.Element {
  const factionColor = (id: FactionId): string => requireFaction(scenario, id).color;
  const anchor = (id: TerritoryId) => territoryAnchor(map, id);
  const showDetail = level !== "overview";
  const highlighted = highlightedTerritoryId(view);
  const shifts = copies ?? [0];

  return (
    <svg
      aria-label={t("shell.map.territories")}
      className="map-vector"
      preserveAspectRatio="none"
      role="group"
      viewBox={`${String(visible.x)} ${String(visible.y)} ${String(visible.width)} ${String(visible.height)}`}
    >
      <defs>
        {scenario.territories.map((territory) => {
          const control = game.control[territory.id];
          if (control?.kind !== "contested") return null;
          const stripe = 6 * unit;
          return (
            <pattern
              height={stripe * control.factionIds.length}
              id={`contested-${territory.id}`}
              key={territory.id}
              patternTransform="rotate(45)"
              patternUnits="userSpaceOnUse"
              width={stripe * control.factionIds.length}
            >
              {control.factionIds.map((factionId, index) => (
                <rect
                  fill={factionColor(factionId)}
                  height={stripe * control.factionIds.length}
                  key={factionId}
                  width={stripe}
                  x={stripe * index}
                  y={0}
                />
              ))}
            </pattern>
          );
        })}
      </defs>
      <style>{territoryStyles(scenario, map, game, view, factionColor)}</style>
      {shifts.map((shift) => {
        const copy = shift !== 0;
        return (
          <WorldCopy key={shift} shift={shift}>
            {copy ? <Geometry markup={inertMarkup(geometry)} /> : <Geometry markup={geometry.markup} />}
            <g className="map-shapes">
              {[...map.territories].map(([territoryId, entry]) =>
                entry.shape === undefined ? null : (
                  <circle
                    className="map-region map-shape"
                    cx={entry.shape.x}
                    cy={entry.shape.y}
                    data-territory-id={territoryId}
                    key={territoryId}
                    r={Math.max(entry.shape.r, 9 * unit)}
                    {...(copy
                      ? {}
                      : { "aria-label": territoryName(scenario, territoryId), role: "button", tabIndex: 0 })}
                  />
                )
              )}
            </g>
            <RiverLayer level={level} rivers={map.rivers} unit={unit} />
            <Borders outlines={geometry.outlines} seaZones={geometry.seaZones} />
            <g className="map-highlights" aria-hidden="true">
              {view.changedTerritoryIds.map((id) => (
                <Highlight geometry={geometry} key={`changed-${id}`} kind="changed" map={map} territoryId={id} />
              ))}
              {view.destinationIds.map((id) => (
                <Highlight
                  geometry={geometry}
                  key={`destination-${id}`}
                  kind="destination"
                  map={map}
                  territoryId={id}
                />
              ))}
              {highlighted === undefined ? null : (
                <Highlight geometry={geometry} kind="origin" map={map} territoryId={highlighted} />
              )}
            </g>
            <g className="map-sea-lanes" aria-hidden="true">
              {seaLanes(scenario).map((connection) => {
                const [a, b] = connection.between;
                // On a whole-world map a lane across the far side runs the short way.
                const from = anchor(a);
                const to = anchor(b);
                const curve = routeCurve(from, { ...to, x: nearestCopy(to.x, from.x, map) }, 0.12);
                return (
                  <path
                    d={`M ${String(curve.start.x)} ${String(curve.start.y)} Q ${String(curve.control.x)} ${String(curve.control.y)} ${String(curve.end.x)} ${String(curve.end.y)}`}
                    key={`${a}-${b}`}
                    strokeDasharray={`${String(2 * unit)} ${String(5 * unit)}`}
                    strokeWidth={1.6 * unit}
                  />
                );
              })}
            </g>
          </WorldCopy>
        );
      })}
      {/* The screen-space underlay (rail), above the shapes and under every name. */}
      {underlay === undefined ? null : (
        <g
          className="map-underlay"
          transform={`translate(${String(visible.x)} ${String(visible.y)}) scale(${String(unit)})`}
        >
          {underlay}
        </g>
      )}
      {shifts.map((shift) => (
        <WorldCopy key={shift} shift={shift}>
          <WaterLabelLayer unit={unit} water={water} />
          <g className="map-context-labels" aria-hidden="true">
            {contextLabels.map((label) => (
              <text
                fontSize={contextLabelType.fontSize * unit}
                key={label.text}
                letterSpacing={contextLabelType.letterSpacing * unit}
                textAnchor="middle"
                x={label.x}
                y={label.y}
              >
                {label.text.toUpperCase()}
              </text>
            ))}
          </g>
          <g className="map-territory-labels" aria-hidden="true">
            {[...map.territories].map(([territoryId, entry]) => {
              if ((entry.label.tier === "detail" && !showDetail) || hiddenNames.has(territoryId)) return null;
              const name = territoryName(scenario, territoryId);
              return (
                <text
                  className={geometry.seaZones.has(territoryId) ? "map-zone-name" : undefined}
                  fontSize={labelPx * unit}
                  key={territoryId}
                  strokeWidth={3.5 * unit}
                  textAnchor="middle"
                  x={entry.label.x}
                  y={entry.label.y}
                >
                  {name}
                </text>
              );
            })}
          </g>
          <g className="map-cities" aria-hidden="true">
            {scenario.cities.map((city) => {
              const position = map.cities.get(city.id);
              if (position === undefined || hiddenOrnaments.has(cityId(city.id))) return null;
              const controller = game.cityControl[city.id];
              // A city is named only at the closest zoom, after the district names (from the operational zoom).
              const labelled = level === "detail";
              return (
                <g key={city.id}>
                  <circle
                    cx={position.x}
                    cy={position.y}
                    fill={controller === undefined ? "hsla(41, 43%, 73%, 1)" : factionColor(controller)}
                    r={3.4 * unit}
                    stroke="hsla(25, 20%, 12%, 1)"
                    strokeWidth={1.1 * unit}
                  />
                  {labelled ? (
                    <text
                      fontSize={labelPx * unit}
                      strokeWidth={3 * unit}
                      x={position.x + 5.5 * unit}
                      y={position.y + 4 * unit}
                    >
                      {city.name}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </g>
          {orderLines ? (
            <RouteLayer
              anchor={anchor}
              factionColor={factionColor}
              {...(forecast === undefined ? {} : { forecast })}
              game={game}
              scenario={scenario}
              subPoint={(id) => map.subTerritories?.entries.get(id)?.capital}
              unit={unit}
              view={view}
              {...(map.wrapWidth === undefined ? {} : { wrapWidth: map.wrapWidth })}
            />
          ) : null}
        </WorldCopy>
      ))}
    </svg>
  );
}

type HighlightKind = "changed" | "destination" | "origin";

/**
 * Stacked strokes per highlight kind, bottom first. An ink casing keeps gold readable on any
 * terrain or faction wash. Destinations add a moving glint (soft halo plus bright core) so a
 * selectable territory shimmers; the solid, glowing origin stays still.
 */
const highlightStrokes: Readonly<Record<HighlightKind, readonly string[]>> = {
  changed: ["line"],
  destination: ["casing", "line", "glint-halo", "glint"],
  origin: ["casing", "line"]
};

/** Outline drawn above all regions so a selection is never hidden by a neighbor's border. */
function Highlight({
  geometry,
  kind,
  map,
  territoryId
}: {
  readonly geometry: PreparedGeometry;
  readonly kind: HighlightKind;
  readonly map: MapPackage;
  readonly territoryId: TerritoryId;
}): JSX.Element {
  const shape = map.territories.get(territoryId)?.shape;
  const outline = geometry.outlines.get(territoryId) ?? "";
  return (
    <g className={`map-highlight map-highlight-${kind}`} data-highlight={kind} data-territory-highlight={territoryId}>
      {highlightStrokes[kind].map((stroke) => (
        <g className={`map-highlight-${stroke}`} key={stroke}>
          <g dangerouslySetInnerHTML={{ __html: outline }} />
          {shape === undefined ? null : <circle cx={shape.x} cy={shape.y} r={shape.r} />}
        </g>
      ))}
    </g>
  );
}

/** Generated per-territory CSS: control wash and contested hatch. */
export function territoryStyles(
  scenario: Scenario,
  map: MapPackage,
  game: GameState,
  view: MapView,
  factionColor: (id: FactionId) => string
): string {
  const rules: string[] = [];
  const partitioned = hasSubTerritories(scenario) && map.subTerritories !== undefined;
  for (const territory of scenario.territories) {
    const control = game.control[territory.id];
    // Only the region itself: a marker sharing the id would inherit the fill and its opacity, and hide its flags.
    const selector = `.map-region[data-territory-id="${territory.id}"]`;
    if (control?.kind === "controlled") {
      rules.push(`${selector}{fill:${factionColor(control.factionId)};}`);
    } else if (control?.kind === "contested" && partitioned) {
      // The sub-territory wash below shows each holder; the region keeps only a hover tint.
      rules.push(`${selector}{fill:hsla(0, 0%, 100%, 0.3);fill-opacity:0;}`);
    } else if (control?.kind === "contested") {
      rules.push(`${selector}{fill:url(#contested-${territory.id});fill-opacity:var(--contested-opacity);}`);
    }
  }
  for (const id of view.destinationIds) {
    rules.push(`.map-region[data-territory-id="${id}"]{fill-opacity:var(--destination-opacity);}`);
  }
  return rules.join("\n");
}
