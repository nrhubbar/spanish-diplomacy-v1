import { Fragment, type JSX, memo, type ReactNode } from "react";
import { requireFaction } from "../../engine/lookup";
import { hasSubTerritories } from "../../presentation/board/holdings";
import type { FactionId, GameState, Scenario, SubTerritoryDefinition, TerritoryId } from "../../engine/types";
import { glyphs } from "../../presentation/words/glyphs";
import type { MapPackage } from "../../scenarios/loader";
import type { MapLayerProps } from "./slots";
import { starId } from "../ornaments";
import { type SubTerritoryPaths, useSubTerritoryPaths } from "./subTerritoryGeometry";
import { cachedClear, nameShows } from "./subTerritoryNames";

/**
 * Sub-territories on the map. Provinces are drawn only in contested territories,
 * each washed in its holder's colour under faint diagonal lines; from the operational zoom their
 * names and every territory's capital star appear. Two layers: the wash sits under the vector
 * layer (borders, rivers, cities and names stay on top) and the labels above it. Districts are
 * never tapped on the map (they are rows in the place card). Past 250% zoom, with the
 * Sub-territories layer on, every sub-territory's border shows (
 * `showsSubTerritoryBorders`). A name shows only once it clears every other name shown with it,
 * or at the deepest zoom (`nameShows`), so a map of many small districts stays
 * readable zoomed out; the names of the territory a district is focused in always show.
 */

/** The sub-territory layers' props: the shared ones, and whether every border and name shows. */
interface SubTerritoryLayerProps extends MapLayerProps {
  readonly borders?: boolean;
}

/** The names' layer also needs their size and how far the map can zoom. */
interface SubTerritoryLabelProps extends SubTerritoryLayerProps {
  /** Capital stars that give way (`chooseDetail`'s `hiddenOrnaments`). */
  readonly hiddenOrnaments?: ReadonlySet<string>;
  /** The names' text size in pixels (`--text-small`), for how wide each one is. */
  readonly labelPx: number;
  /** Screen pixels per map unit at the deepest zoom: every name shows there. */
  readonly maxScale: number;
}

interface Partition {
  readonly contested: ReadonlySet<TerritoryId>;
  readonly map: MapPackage;
  readonly svgPath: string;
}

function partitionOf({ game, scenarioPackage }: MapLayerProps): Partition | undefined {
  const { map, scenario } = scenarioPackage;
  if (map.subTerritories === undefined || !hasSubTerritories(scenario)) return undefined;
  const contested = new Set(
    scenario.territories
      .filter((territory) => game.control[territory.id]?.kind === "contested")
      .map((territory) => territory.id)
  );
  return { contested, map, svgPath: map.subTerritories.svgPath };
}

/** The map-to-screen transform as an SVG attribute: the camera is a uniform scale plus a shift. */
function screenTransform(props: MapLayerProps): { readonly scale: number; readonly transform: string } {
  const toScreen = props.toScreenFlat ?? props.toScreen;
  const origin = toScreen({ x: 0, y: 0 });
  const scale = toScreen({ x: 1, y: 0 }).x - origin.x;
  return { scale, transform: `translate(${String(origin.x)} ${String(origin.y)}) scale(${String(scale)})` };
}

/** Map-unit drawing repeated for each copy of a whole-world map in view (`copies`). */
function EachCopy({
  children,
  copies
}: {
  readonly children: ReactNode;
  readonly copies?: readonly number[];
}): JSX.Element {
  return (
    <>
      {(copies ?? [0]).map((shift) =>
        shift === 0 ? (
          <Fragment key={shift}>{children}</Fragment>
        ) : (
          <g key={shift} transform={`translate(${String(shift)} 0)`}>
            {children}
          </g>
        )
      )}
    </>
  );
}

interface WashProps {
  readonly borders: boolean;
  readonly contested: ReadonlySet<TerritoryId>;
  readonly game: GameState;
  readonly paths: SubTerritoryPaths;
  readonly scenario: Scenario;
}

/** The provinces themselves, in map units; re-rendered when holders change, not on pan or zoom. */
const WashPaths = memo(function WashPaths({ borders, contested, game, paths, scenario }: WashProps): JSX.Element {
  const color = (id: FactionId | undefined): string =>
    id === undefined ? "hsla(41, 43%, 73%, 1)" : requireFaction(scenario, id).color;
  return (
    <>
      {scenario.subTerritories.map((sub) => {
        const d = paths.get(sub.id);
        const shown = contested.has(sub.territoryId);
        if (d === undefined || (!shown && !borders)) return null;
        return shown ? (
          <g data-holder={game.subTerritories[sub.id]?.holder} data-sub-territory-id={sub.id} key={sub.id}>
            <path
              className="sub-territory-fill"
              d={d}
              fill={color(game.subTerritories[sub.id]?.holder)}
              fillRule="evenodd"
            />
            <path className="sub-territory-hatch" d={d} fill="url(#sub-territory-hatch)" fillRule="evenodd" />
          </g>
        ) : (
          <path className="sub-territory-border" d={d} data-sub-territory-id={sub.id} fillRule="evenodd" key={sub.id} />
        );
      })}
    </>
  );
});

/** Under the vector layer: holder washes and diagonal lines in contested territories. */
export function SubTerritoryWash(props: SubTerritoryLayerProps): JSX.Element | null {
  const partition = partitionOf(props);
  // Districts are never tapped on the map, so only shaded ones are drawn.
  const needed = partition !== undefined && (partition.contested.size > 0 || props.borders === true);
  const paths = useSubTerritoryPaths(needed ? partition.svgPath : undefined);
  if (!needed || paths === undefined) return null;
  const { scale, transform } = screenTransform(props);
  return (
    <svg aria-hidden="true" className="map-layer sub-territory-wash">
      <defs>
        <pattern
          height={7}
          id="sub-territory-hatch"
          patternTransform={`scale(${String(1 / scale)}) rotate(45)`}
          patternUnits="userSpaceOnUse"
          width={7}
        >
          <line x1={0} x2={0} y1={0} y2={7} />
        </pattern>
      </defs>
      <g transform={transform}>
        <EachCopy {...(props.copies === undefined ? {} : { copies: props.copies })}>
          <WashPaths
            borders={props.borders ?? false}
            contested={partition.contested}
            game={props.game}
            paths={paths}
            scenario={props.scenarioPackage.scenario}
          />
        </EachCopy>
      </g>
    </svg>
  );
}

/** Above the vector layer: names and capital stars on zoom, and the focused sub-territory's outline. */
export function SubTerritoryLayer(props: SubTerritoryLabelProps): JSX.Element | null {
  const partition = partitionOf(props);
  const focused = props.view.focusedSubTerritoryId;
  const zoomed = props.level !== "overview";
  const paths = useSubTerritoryPaths(partition !== undefined && focused !== undefined ? partition.svgPath : undefined);
  if (partition === undefined || (!zoomed && focused === undefined)) return null;
  const { scenario } = props.scenarioPackage;
  const entries = partition.map.subTerritories?.entries;
  const focusedTerritory = focused === undefined ? undefined : scenario.index.subTerritories.get(focused)?.territoryId;
  const named = (sub: SubTerritoryDefinition): boolean => {
    const capital = scenario.index.territories.get(sub.territoryId)?.capitalSubTerritoryId === sub.id;
    // A capital with a city is named by its city.
    return (
      !(capital && sub.cityIds.length > 0) &&
      (props.borders === true || partition.contested.has(sub.territoryId) || sub.territoryId === focusedTerritory)
    );
  };
  const candidates = zoomed ? scenario.subTerritories.filter(named) : [];
  const clear = cachedClear(props.scenarioPackage, candidates, props.labelPx);
  // The focused district's territory is named whatever its names crowd, as it was before they could.
  const shows = (sub: SubTerritoryDefinition): boolean =>
    (sub.territoryId === focusedTerritory && clear.has(sub.id)) || nameShows(clear.get(sub.id), scale, props.maxScale);
  const focusedPath = focused === undefined ? undefined : paths?.get(focused);
  const { scale, transform } = screenTransform(props);
  return (
    <svg aria-hidden="true" className="map-layer sub-territory-labels">
      {focusedPath === undefined ? null : (
        <g transform={transform}>
          <EachCopy {...(props.copies === undefined ? {} : { copies: props.copies })}>
            <path className="sub-territory-focus-outline" d={focusedPath} fillRule="evenodd" />
          </EachCopy>
        </g>
      )}
      {!zoomed || entries === undefined
        ? null
        : scenario.subTerritories.map((sub) => {
            const entry = entries.get(sub.id);
            if (entry === undefined) return null;
            const capital = scenario.index.territories.get(sub.territoryId)?.capitalSubTerritoryId === sub.id;
            const label = props.toScreen(entry.label);
            const star = props.toScreen(entry.capital);
            const hasCity = sub.cityIds.length > 0;
            return (
              <g data-sub-territory-label={sub.id} key={sub.id}>
                {shows(sub) ? (
                  <text className="sub-territory-name" x={label.x} y={label.y}>
                    {sub.name}
                  </text>
                ) : null}
                {capital && props.hiddenOrnaments?.has(starId(sub.id)) !== true ? (
                  <text className="sub-territory-star" x={star.x} y={star.y - (hasCity ? 7 : 0)}>
                    {glyphs.star}
                  </text>
                ) : null}
              </g>
            );
          })}
    </svg>
  );
}
