import { type JSX, useCallback, useMemo } from "react";
import type { FactionId, GameState, TerritoryId, UnitId } from "../engine/types";
import { territoryName } from "../presentation/text";
import type { MapRect, ScenarioPackage } from "../scenarios/loader";
import type { MapAssets } from "../scenarios/registry";
import { DestinationPinLayer } from "./DestinationPinLayer";
import { AirLayer } from "./layers/AirLayer";
import { BattleIconLayer, battleIconRects } from "./BattleIconLayer";
import { battleMarkPoints } from "./RouteLayer";
import { RailLayer } from "./layers/RailLayer";
import { type LayerId, showsSubTerritoryBorders } from "./layers/layerChoice";
import { RoadLayer } from "./layers/RoadLayer";
import type { MapLayerProps } from "./layers/slots";
import { SubTerritoryLayer, SubTerritoryWash } from "./layers/SubTerritoryLayer";
import { defaultCalloutRings, foldHidden, type MarkerRequest, placeMarkers } from "./callouts";
import type { MapFit } from "./mapFit";
import { type MarkerMetrics, markerSize, type TerritoryMarker, territoryMarkers } from "./markers";
import { MarkerLayer, screenBox } from "./MarkerLayer";
import { openStacks, stackColumns } from "./stacks";
import { markerDragUnits, stackCardOf } from "../presentation/unitCard";
import { UnitStackLayer } from "./UnitStackLayer";
import { TerrainLayer } from "./TerrainLayer";
import { VectorLayer } from "./VectorLayer";
import { mapTerritory, territoryAnchor } from "./anchors";
import { type Camera, type CameraBounds, type Viewport, mapToScreen, maxZoomFor, pixelsPerUnit, semanticLevel, visibleRect } from "./camera";
import type { PreparedGeometry } from "./markup";
import { type ScreenRect, visibleContextLabels } from "./placement";
import { highlightedTerritoryId, type MapView } from "./view";
import { visibleWater } from "./waterLabels";

interface MapLayersProps {
  readonly assets: MapAssets;
  readonly bounds: CameraBounds;
  readonly camera: Camera;
  /** The marker's spoken text, worded by the screen. */
  readonly describeMarker: (marker: TerritoryMarker) => string;
  readonly describeFold: (count: number) => string;
  /** An opened stack's spoken name, and each of its units'. */
  readonly describeStack: (territoryId: TerritoryId) => string;
  readonly describeUnit: (unitId: UnitId) => string;
  /** How a card or marker that can be dragged is used (Revision 3, item 1). */
  readonly dragHint: { readonly card: string; readonly marker: string };
  readonly fit: MapFit;
  readonly game: GameState;
  readonly geometry: PreparedGeometry;
  /** U13: the layers shown (the player's choice plus what the order in progress needs). Layers off are not mounted. */
  readonly layers: readonly LayerId[];
  readonly level: ReturnType<typeof semanticLevel>;
  readonly markerMetrics: MarkerMetrics;
  readonly onTerrainFallback: ((reason: string) => void) | undefined;
  readonly scenarioPackage: ScenarioPackage;
  /** The player at the screen, whose markers are placed first. */
  readonly viewer: FactionId | undefined;
  readonly view: MapView;
  readonly viewport: Viewport;
}

/** Scales differing by less than this share one marker layout, so a pinch does not re-place markers every frame. */
const scaleStep = 1.02;

export function MapLayers({ assets, bounds, camera, describeFold, describeMarker, describeStack, describeUnit, dragHint, fit, game, geometry, layers, level, markerMetrics, onTerrainFallback, scenarioPackage, view, viewer, viewport }: MapLayersProps): JSX.Element {
  const { map, scenario } = scenarioPackage;
  const scale = pixelsPerUnit(camera, viewport, bounds);
  const visible = visibleRect(camera, viewport, bounds);
  const toScreen = (point: { readonly x: number; readonly y: number }) => mapToScreen(point, camera, viewport, bounds);
  const place = (rect: MapRect): MapRect => ({ ...toScreen(rect), height: rect.height * scale, width: rect.width * scale });
  const landLabels = labelObstacles(scenarioPackage, level, toScreen);
  const borders = showsSubTerritoryBorders(camera.zoom, layers);
  const battleMarks = layers.includes("battles")
    ? battleMarkPoints(view, scenario, (id) => territoryAnchor(map, id), 1 / scale, { game, subPoint: (id) => map.subTerritories?.entries.get(id)?.capital })
    : [];
  const layerProps: MapLayerProps = { game, level, scenarioPackage, toScreen, unitSymbols: assets.unitSymbols, view };

  const markers = useMemo(() => markersFirst(territoryMarkers(scenario, game), viewer), [game, scenario, viewer]);
  const steppedScale = scaleStep ** Math.round(Math.log(scale) / Math.log(scaleStep));
  const requests = useMemo(() => markers.list.map((marker): MarkerRequest => ({
    size: markerSize(marker, markerMetrics),
    spot: fit.territories.get(marker.territoryId)?.spot ?? { point: mapTerritory(map, marker.territoryId).unitAnchor, room: 0 },
    territoryId: marker.territoryId
  })), [fit, map, markerMetrics, markers]);
  const layout = useMemo(
    () => placeMarkers(requests, steppedScale, { aspect: fit.aspect, focus: map.focus, gap: 4, land: fit.land, rings: defaultCalloutRings }),
    [fit, map, requests, steppedScale]
  );
  // Recounted as the map pans, so a count never rides on a marker off screen.
  const folds = layout.hidden.length === 0 ? layout.folds : foldHidden(requests, layout.hidden, layout.placements, visible);
  const markerRects = layout.placements.map((placement) => screenBox(placement.box, toScreen));
  const stacks = openStacks(scenario, game, view, viewer);
  const spotOf = useCallback((territoryId: TerritoryId) => fit.territories.get(territoryId)?.spot.point ?? mapTerritory(map, territoryId).unitAnchor, [fit, map]);
  const stackKey = stacks.map((stack) => `${stack.territoryId}:${String(stack.sides.reduce((sum, side) => sum + side.units.length, 0))}`).join(" ");
  // Keyed by the stacks' places and sizes, so a tick (which changes neither) never moves a column.
  const columnsInMap = useMemo(
    () => stackColumns(stacks, spotOf, steppedScale, { avoid: layout.placements.map((placement) => placement.box), focus: map.focus, gap: 6, land: fit.land }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `stacks` is read through `stackKey`.
    [fit.land, layout, map.focus, spotOf, stackKey, steppedScale]
  );
  const columns = new Map([...columnsInMap].map(([territoryId, column]) => [territoryId, {
    box: screenBox(column.box, toScreen),
    leader: { from: toScreen(column.leader.from), to: toScreen(column.leader.to) }
  }]));
  const cardOf = (unitId: UnitId) => stackCardOf(scenario, game, unitId);
  // Item 1: a press on a marker of a place holding the viewer's ground units drags them, on a screen that plans.
  const dragsFrom = view.onToggleUnit === undefined || viewer === undefined ? undefined : (territoryId: TerritoryId): readonly UnitId[] => markerDragUnits(scenario, game, viewer, territoryId);

  return (
    <>
      {assets.terrain === undefined ? null : (
        <TerrainLayer
          layers={assets.terrain.layers}
          onFallback={(reason) => { onTerrainFallback?.(reason); }}
          place={place}
          visible={visible}
        />
      )}
      {/* X2: the sub-territory wash sits under the vector layer's borders, rivers, cities and names. */}
      <SubTerritoryWash {...layerProps} borders={borders} />
      <VectorLayer
        contextLabels={visibleContextLabels(map.contextLabels, toScreen, viewport, markerRects)}
        game={game}
        geometry={geometry}
        level={level}
        map={map}
        orderLines={layers.includes("order-lines")}
        scenario={scenario}
        underlay={(
          <>
            {layers.includes("roads") ? <RoadLayer scenarioPackage={scenarioPackage} toScreen={toScreen} /> : null}
            {layers.includes("rail") || layers.includes("order-lines")
              ? <RailLayer {...layerProps} narrow={viewport.width < 900} rail={layers.includes("rail")} routes={layers.includes("order-lines")} />
              : null}
          </>
        )}
        labelPx={markerMetrics.text}
        unit={1 / scale}
        view={view}
        visible={visible}
        water={visibleWater(map, {
          level,
          obstacles: [...markerRects, ...landLabels],
          scale,
          toScreen,
          viewport: { height: viewport.height, width: viewport.width }
        })}
      />
      {layers.includes("sub-territories") ? <SubTerritoryLayer {...layerProps} borders={borders} labelPx={markerMetrics.text} maxScale={pixelsPerUnit({ ...camera, zoom: maxZoomFor(viewport, bounds) }, viewport, bounds)} /> : null}
      {layers.includes("order-lines") ? <AirLayer {...layerProps} /> : null}
      <BattleIconLayer marks={battleMarks} scenario={scenario} toScreen={toScreen} />
      <MarkerLayer
        describe={describeMarker}
        describeFold={describeFold}
        {...(dragsFrom === undefined ? {} : { drag: { hint: dragHint.marker, unitIds: dragsFrom } })}
        folds={folds}
        markers={markers.byTerritory}
        metrics={markerMetrics}
        placements={layout.placements}
        selectedTerritoryId={highlightedTerritoryId(view)}
        toScreen={toScreen}
        viewport={viewport}
      />
      <UnitStackLayer card={cardOf} columns={columns} describe={describeStack} hint={dragHint.card} name={describeUnit} stacks={stacks} />
      {view.destinationPins === undefined ? null : (
        <DestinationPinLayer
          counters={[...markerRects, ...battleIconRects(battleMarks, toScreen)]}
          labelAt={(id) => toScreen(mapTerritory(map, id).label)}
          pins={view.destinationPins}
          viewport={{ height: viewport.height, width: viewport.width }}
        />
      )}
    </>
  );
}

/**
 * The markers, the viewer's own first (their callouts take the best room), each group in the
 * scenario's territory order, and a lookup by territory.
 */
function markersFirst(list: readonly TerritoryMarker[], viewer: FactionId | undefined): { readonly byTerritory: ReadonlyMap<TerritoryMarker["territoryId"], TerritoryMarker>; readonly list: readonly TerritoryMarker[] } {
  const own = (marker: TerritoryMarker) => marker.rows.some((row) => row.factionId === viewer);
  return { byTerritory: new Map(list.map((marker) => [marker.territoryId, marker])), list: [...list.filter(own), ...list.filter((marker) => !own(marker))] };
}

/** Screen rectangles of the visible names, for water names and context labels to keep clear of. */
function labelObstacles(
  { map, scenario }: ScenarioPackage,
  level: ReturnType<typeof semanticLevel>,
  toScreen: (point: { readonly x: number; readonly y: number }) => { readonly x: number; readonly y: number }
): readonly ScreenRect[] {
  const rects: ScreenRect[] = [];
  for (const city of scenario.cities) {
    const position = map.cities.get(city.id);
    if (position === undefined || (position.tier === "detail" && level === "overview")) continue;
    const point = toScreen(position);
    rects.push({ height: 17, width: city.name.length * 7.8 + 10, x: point.x - 4, y: point.y - 11 });
  }
  for (const [territoryId, entry] of map.territories) {
    if (entry.label.tier === "detail" && level === "overview") continue;
    const name = territoryName(scenario, territoryId);
    const point = toScreen(entry.label);
    const width = name.length * 8.4;
    rects.push({ height: 18, width, x: point.x - width / 2, y: point.y - 13 });
  }
  return rects;
}
