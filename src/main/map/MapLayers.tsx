import { type JSX, useCallback, useMemo, useState } from "react";
import type { FactionId, GameState, TerritoryId, UnitId } from "../engine/types";
import { territoryName } from "../presentation/text";
import type { MapRect, ScenarioPackage } from "../scenarios/loader";
import type { MapAssets } from "../scenarios/registry";
import { GuideRing } from "./GuideRing";
import { requireFaction } from "../engine/lookup";
import { AttackBoxLayer } from "./AttackBoxLayer";
import { attackBoxRows, attackBoxSize, attackBoxSpots, describeAttackBox, describeAttackLine, lineForecasts, placeAttackBoxes, placeForecasts, plannedOf } from "./attackForecast";
import { groupRoutes } from "./routes";
import { DestinationPinLayer } from "./DestinationPinLayer";
import { AirLayer } from "./layers/AirLayer";
import { BattleIconLayer, battleIconObstacles, battleIconRects } from "./BattleIconLayer";
import { battleMarkPoints } from "./RouteLayer";
import { RailLayer } from "./layers/RailLayer";
import { type LayerId, showsSubTerritoryBorders } from "./layers/layerChoice";
import { RoadLayer } from "./layers/RoadLayer";
import type { MapLayerProps } from "./layers/slots";
import { SubTerritoryLayer, SubTerritoryWash } from "./layers/SubTerritoryLayer";
import { chooseDetail, type DetailLevel, type DetailRequest, nameRequests, nameWidth } from "./detail";
import { ornamentRequests } from "./ornaments";
import type { MapFit } from "./mapFit";
import { compactSize, type MarkerMetrics, markerSize, minimumPipsSize, pipsSize, referenceRow, referenceSize, strongestForce, type TerritoryMarker, territoryMarkers } from "./markers";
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

export function MapLayers({ assets, bounds, camera, describeMarker, describeStack, describeUnit, dragHint, fit, game, geometry, layers, level, markerMetrics, onTerrainFallback, scenarioPackage, view, viewer, viewport }: MapLayersProps): JSX.Element {
  const { map, scenario } = scenarioPackage;
  const scale = pixelsPerUnit(camera, viewport, bounds);
  const visible = visibleRect(camera, viewport, bounds);
  const toScreen = (point: { readonly x: number; readonly y: number }) => mapToScreen(point, camera, viewport, bounds);
  const place = (rect: MapRect): MapRect => ({ ...toScreen(rect), height: rect.height * scale, width: rect.width * scale });
  const borders = showsSubTerritoryBorders(camera.zoom, layers);
  const showBattles = layers.includes("battles");
  const battleMarks = useMemo(
    () => showBattles ? battleMarkPoints(view, scenario, (id) => territoryAnchor(map, id), 1 / scale, { game, subPoint: (id) => map.subTerritories?.entries.get(id)?.capital }) : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the marks read only the view's outcomes and planned orders.
    [game, map, scale, scenario, showBattles, view.outcomes, view.plannedOrders]
  );
  const layerProps: MapLayerProps = { game, level, scenarioPackage, toScreen, unitSymbols: assets.unitSymbols, view };
  // Notes 1 and 6: the planned attacks' forecast, worked out once per board and plan, never per pan or zoom frame.
  const orderLines = layers.includes("order-lines");
  const bands = scenario.theme?.forecastBands;
  const { plannedAirMissions, plannedOrders } = view;
  const planned = useMemo(() => plannedOf(plannedAirMissions === undefined ? { plannedOrders } : { plannedAirMissions, plannedOrders }), [plannedAirMissions, plannedOrders]);
  const routeGroups = useMemo(() => (orderLines ? groupRoutes(plannedOrders, view.outcomes, scenario, game) : []), [game, orderLines, plannedOrders, scenario, view.outcomes]);
  const attackLines = useMemo(
    () => (routeGroups.length === 0 ? new Map() : lineForecasts(scenario, game, routeGroups, placeForecasts(scenario, game, planned), bands)),
    [bands, game, planned, routeGroups, scenario]
  );
  const routeForecast = useMemo(() => ({ ...(bands === undefined ? {} : { bands }), describe: (line: Parameters<typeof describeAttackLine>[1]) => describeAttackLine(scenario, line), lines: attackLines }), [attackLines, bands, scenario]);
  const boxRows = attackBoxRows(level, camera.zoom, maxZoomFor(viewport, bounds));
  const boxSpots = useMemo(
    () => (boxRows === "none" || attackLines.size === 0 ? [] : attackBoxSpots(routeGroups, attackLines, { anchor: (id) => territoryAnchor(map, id), subPoint: (id) => map.subTerritories?.entries.get(id)?.capital }, 1 / scale)),
    [attackLines, boxRows, map, routeGroups, scale]
  );

  const markers = useMemo(() => markersFirst(territoryMarkers(scenario, game), viewer), [game, scenario, viewer]);
  const steppedScale = scaleStep ** Math.round(Math.log(scale) / Math.log(scaleStep));
  const strongest = useMemo(() => strongestForce(markers.list), [markers]);
  const requests = useMemo(() => markers.list.map((marker): DetailRequest => ({
    minimum: minimumPipsSize(marker, markerMetrics),
    own: marker.rows.some((row) => row.factionId === viewer),
    sizes: { 1: markerSize(marker, markerMetrics), 2: compactSize(marker, markerMetrics), 3: pipsSize(marker, strongest, markerMetrics) },
    spot: fit.territories.get(marker.territoryId)?.spot ?? { point: mapTerritory(map, marker.territoryId).unitAnchor, room: 0 },
    strength: marker.rows.reduce((sum, row) => sum + row.attack + row.defence, 0),
    territoryId: marker.territoryId
  })), [fit, map, markerMetrics, markers, strongest, viewer]);
  const labels = useMemo(() => nameRequests(scenarioPackage, fit, game, level, markerMetrics.text, viewer), [fit, game, level, markerMetrics.text, scenarioPackage, viewer]);
  const ornaments = useMemo(() => ornamentRequests(scenarioPackage, level, markerMetrics.text), [level, markerMetrics.text, scenarioPackage]);
  // What a territory with no forces would draw at: the deepest zoom's reference marker.
  const plainSizes = useMemo<DetailRequest["sizes"]>(() => {
    const reference = { rows: [referenceRow] };
    return { 1: referenceSize(markerMetrics), 2: compactSize(reference, markerMetrics), 3: { height: markerMetrics.pip.floor, width: markerMetrics.pip.floor } };
  }, [markerMetrics]);
  const spots = useMemo(() => new Map([...fit.territories].map(([id, entry]) => [id, entry.spot])), [fit]);
  const prompted = view.guide?.territoryId as TerritoryId | undefined;
  const viewportSize = useMemo(() => ({ height: viewport.height, width: viewport.width }), [viewport.height, viewport.width]);
  const selected = highlightedTerritoryId(view);
  const [lastLevels, setLastLevels] = useState<ReadonlyMap<TerritoryId, DetailLevel>>(new Map());
  // Revision 5: each territory draws what its size on screen allows (`chooseDetail`), the strongest
  // and the viewer's first; names that would cover a marker or each other are hidden. The levels of
  // the last layout are kept, so a pinch held at a boundary does not flicker.
  // O1.2: a battle icon keeps its spot; names and boxes move off it (a pixel of margin for the stepped scale).
  const iconObstacles = useMemo(() => battleIconObstacles(battleMarks, steppedScale, 1), [battleMarks, steppedScale]);
  const detail = useMemo(
    () => chooseDetail(requests, steppedScale, { aspect: fit.aspect, labels, obstacles: iconObstacles, ornaments, plainSizes, previous: lastLevels, prompted, selected, spots, viewport: viewportSize }),
    [fit.aspect, iconObstacles, labels, lastLevels, ornaments, plainSizes, prompted, requests, selected, spots, steppedScale, viewportSize]
  );
  // Kept for the next layout, set while rendering (React re-renders at once, without painting between).
  const now = new Map(detail.placements.map((placement) => [placement.territoryId, placement.level]));
  if (now.size !== lastLevels.size || [...now].some(([id, value]) => lastLevels.get(id) !== value)) setLastLevels(now);
  const { hiddenNames, hiddenOrnaments, placements } = detail;
  const landLabels = labelObstacles(scenarioPackage, level, toScreen, hiddenNames, markerMetrics.text);
  const drawn = placements.filter((placement) => placement.level < 4);
  const iconRects = battleIconRects(battleMarks, toScreen);
  const markerRects = [...drawn.map((placement) => screenBox(placement.box, toScreen)), ...iconRects];
  // Notes 1 and 6: each attack box along its line, clear of the markers where the line leaves room.
  const attackBoxes = placeAttackBoxes(boxSpots, toScreen, (line) => attackBoxSize(line, boxRows, markerMetrics), markerRects);
  const stacks = openStacks(scenario, game, view, viewer);
  const spotOf = useCallback((territoryId: TerritoryId) => fit.territories.get(territoryId)?.spot.point ?? mapTerritory(map, territoryId).unitAnchor, [fit, map]);
  const stackKey = stacks.map((stack) => `${stack.territoryId}:${String(stack.sides.reduce((sum, side) => sum + side.units.length, 0))}`).join(" ");
  // Keyed by the stacks' places and sizes, so a tick (which changes neither) never moves a column.
  const columnsInMap = useMemo(
    () => stackColumns(stacks, spotOf, steppedScale, { avoid: [...drawn.map((placement) => placement.box), ...iconObstacles.map((rect) => ({ height: rect.height / steppedScale, width: rect.width / steppedScale, x: rect.x / steppedScale, y: rect.y / steppedScale }))], focus: map.focus, gap: 6, land: fit.land }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `stacks` is read through `stackKey`.
    [fit.land, iconObstacles, placements, map.focus, spotOf, stackKey, steppedScale]
  );
  const columns = new Map([...columnsInMap].map(([territoryId, column]) => [territoryId, {
    box: screenBox(column.box, toScreen),
    leader: { from: toScreen(column.leader.from), to: toScreen(column.leader.to) }
  }]));
  const cardOf = (unitId: UnitId) => stackCardOf(scenario, game, unitId);
  // Item 1: a press on a marker of a place holding the viewer's ground units drags them, on a screen that plans.
  const { guide } = view;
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
        hiddenNames={hiddenNames}
        hiddenOrnaments={hiddenOrnaments}
        level={level}
        map={map}
        forecast={routeForecast}
        orderLines={orderLines}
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
      {layers.includes("sub-territories") ? <SubTerritoryLayer {...layerProps} borders={borders} hiddenOrnaments={hiddenOrnaments} labelPx={markerMetrics.text} maxScale={pixelsPerUnit({ ...camera, zoom: maxZoomFor(viewport, bounds) }, viewport, bounds)} /> : null}
      {layers.includes("order-lines") ? <AirLayer {...layerProps} /> : null}
      <BattleIconLayer marks={battleMarks} scenario={scenario} toScreen={toScreen} />
      <AttackBoxLayer
        {...(bands === undefined ? {} : { bandColour: (line) => (line.band === undefined ? undefined : bands.colours[line.band]) })}
        describe={(line) => describeAttackBox(scenario, line)}
        faction={(id) => requireFaction(scenario, id)}
        metrics={markerMetrics}
        boxes={attackBoxes}
        rows={boxRows}
        viewport={viewport}
      />
      <MarkerLayer
        describe={describeMarker}
        {...(dragsFrom === undefined ? {} : { drag: { hint: dragHint.marker, unitIds: dragsFrom } })}
        markers={markers.byTerritory}
        metrics={markerMetrics}
        placements={placements}
        selectedTerritoryId={selected}
        strongest={strongest}
        toScreen={toScreen}
        viewport={viewport}
      />
      <UnitStackLayer card={cardOf} columns={columns} describe={describeStack} hint={dragHint.card} name={describeUnit} stacks={stacks} />
      {view.destinationPins === undefined ? null : (
        <DestinationPinLayer
          counters={markerRects}
          labelAt={(id) => toScreen(mapTerritory(map, id).label)}
          pins={view.destinationPins}
          viewport={{ height: viewport.height, width: viewport.width }}
        />
      )}
      {guide === undefined ? null : (
        <GuideRing
          avoid={ringAvoids(scenarioPackage, guide.territoryId as TerritoryId, hiddenNames, toScreen, markerMetrics.text, [...drawn.flatMap((placement) => placement.territoryId === guide.territoryId ? [] : [screenBox(placement.box, toScreen)]), ...landLabels])}
          guide={guide}
          obstacles={[...markerRects, ...landLabels, ...battleIconRects(battleMarks, toScreen)]}
          target={guideTarget(guide.territoryId as TerritoryId, drawn.map((placement) => ({ box: screenBox(placement.box, toScreen), territoryId: placement.territoryId })), () => toScreen(spotOf(guide.territoryId as TerritoryId)))}
          viewport={{ height: viewport.height, width: viewport.width }}
        />
      )}
    </>
  );
}

/** What the guide's ring slides off: its place's name, when shown, and the boxes of other places. */
function ringAvoids({ map, scenario }: ScenarioPackage, territoryId: TerritoryId, hidden: ReadonlySet<TerritoryId>, toScreen: (point: { readonly x: number; readonly y: number }) => { readonly x: number; readonly y: number }, labelPx: number, boxes: readonly ScreenRect[]): readonly ScreenRect[] {
  const entry = map.territories.get(territoryId);
  if (entry === undefined || hidden.has(territoryId)) return boxes;
  const point = toScreen(entry.label);
  const width = nameWidth(territoryName(scenario, territoryId), labelPx);
  return [{ height: labelPx * 1.3, width, x: point.x - width / 2, y: point.y - labelPx * 0.93 }, ...boxes];
}

/** The ringed place's marker on screen, else a bare point where its marker would stand. */
function guideTarget(territoryId: TerritoryId, boxes: readonly { readonly box: ScreenRect; readonly territoryId: TerritoryId }[], point: () => { readonly x: number; readonly y: number }): ScreenRect {
  const found = boxes.find((each) => each.territoryId === territoryId);
  if (found !== undefined) return found.box;
  const at = point();
  return { height: 0, width: 0, x: at.x, y: at.y };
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
  toScreen: (point: { readonly x: number; readonly y: number }) => { readonly x: number; readonly y: number },
  hidden: ReadonlySet<TerritoryId>,
  labelPx: number
): readonly ScreenRect[] {
  const rects: ScreenRect[] = [];
  for (const city of scenario.cities) {
    const position = map.cities.get(city.id);
    if (position === undefined || level !== "detail") continue;
    const point = toScreen(position);
    rects.push({ height: 17, width: city.name.length * 7.8 + 10, x: point.x - 4, y: point.y - 11 });
  }
  for (const [territoryId, entry] of map.territories) {
    if ((entry.label.tier === "detail" && level === "overview") || hidden.has(territoryId)) continue;
    const name = territoryName(scenario, territoryId);
    const point = toScreen(entry.label);
    const width = nameWidth(name, labelPx);
    rects.push({ height: 18, width, x: point.x - width / 2, y: point.y - 13 });
  }
  return rects;
}
