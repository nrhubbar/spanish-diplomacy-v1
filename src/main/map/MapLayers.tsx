import { type JSX, useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { dockedWidth } from "../presentation/screens/breakpoints";
import type { TerrainFallback } from "../state/notificationSlice";
import type { FactionId, GameState, TerritoryId, UnitId } from "../engine/types";
import { territoryName } from "../presentation/words/names";
import type { MapRect, ScenarioPackage } from "../scenarios/loader";
import type { MapAssets } from "../scenarios/registry";
import { GuideRing } from "./GuideRing";
import { requireFaction } from "../engine/lookup";
import { AttackBoxLayer } from "./AttackBoxLayer";
import {
  attackBoxRows,
  attackBoxSize,
  attackBoxSpots,
  describeAttackLine,
  lineForecasts,
  placeAttackBoxes,
  placeForecasts,
  plannedOf
} from "./attackForecast";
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
import {
  chooseDetail,
  type DetailLevel,
  type DetailRequest,
  levelsOf,
  nameRequests,
  nameBox,
  nameWidth,
  settleDetail
} from "./detail";
import { ornamentRequests } from "./ornaments";
import type { MapFit } from "./mapFit";
import {
  compactSize,
  type MarkerMetrics,
  markerSize,
  minimumPipsSize,
  pipsSize,
  referenceRow,
  referenceSize,
  strongestForce,
  type TerritoryMarker,
  territoryMarkers
} from "./markers";
import { MarkerLayer, screenBox } from "./MarkerLayer";
import { openStacks, stackColumns } from "./stacks";
import { markerDragUnits, stackCardOf } from "../presentation/card/unitCard";
import { UnitStackLayer } from "./UnitStackLayer";
import { TerrainLayer } from "./TerrainLayer";
import { VectorLayer } from "./VectorLayer";
import { mapTerritory, territoryAnchor } from "./anchors";
import {
  type Camera,
  type CameraBounds,
  type Viewport,
  mapToScreen,
  worldCopies,
  maxZoomFor,
  pixelsPerUnit,
  semanticLevel,
  visibleRect
} from "./camera";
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
  /** How a card or marker that can be dragged is used. */
  readonly dragHint: { readonly card: string; readonly marker: string };
  readonly fit: MapFit;
  readonly game: GameState;
  readonly geometry: PreparedGeometry;
  /** The layers shown (the player's choice plus what the order in progress needs). Layers off are not mounted. */
  readonly layers: readonly LayerId[];
  readonly level: ReturnType<typeof semanticLevel>;
  readonly markerMetrics: MarkerMetrics;
  readonly onTerrainFallback: ((reason: TerrainFallback) => void) | undefined;
  readonly scenarioPackage: ScenarioPackage;
  /** The player at the screen, whose markers are placed first. */
  readonly viewer: FactionId | undefined;
  readonly view: MapView;
  readonly viewport: Viewport;
}

/** Scales differing by less than this share one marker layout, so a pinch does not re-place markers every frame. */
const scaleStep = 1.02;

export function MapLayers({
  assets,
  bounds,
  camera,
  describeMarker,
  describeStack,
  describeUnit,
  dragHint,
  fit,
  game,
  geometry,
  layers,
  level,
  markerMetrics,
  onTerrainFallback,
  scenarioPackage,
  view,
  viewer,
  viewport
}: MapLayersProps): JSX.Element {
  const { map, scenario } = scenarioPackage;
  const scale = pixelsPerUnit(camera, viewport, bounds);
  const visible = visibleRect(camera, viewport, bounds);
  const toScreen = (
    point: { readonly x: number; readonly y: number },
    near?: { readonly x: number; readonly y: number }
  ) => mapToScreen(point, camera, viewport, bounds, near);
  // Whole shapes and pictures are drawn in the map's own turn and copied (`copies`), never moved by a corner.
  const flatBounds: CameraBounds = {
    content: bounds.content,
    focus: bounds.focus,
    ...(bounds.deepestScale === undefined ? {} : { deepestScale: bounds.deepestScale })
  };
  const toScreenFlat = (point: { readonly x: number; readonly y: number }) =>
    mapToScreen(point, camera, viewport, flatBounds);
  const copies = worldCopies(visible, bounds);
  const place = (rect: MapRect): MapRect => ({
    ...toScreenFlat(rect),
    height: rect.height * scale,
    width: rect.width * scale
  });
  const borders = showsSubTerritoryBorders(camera.zoom, layers);
  const showBattles = layers.includes("battles");
  // With Units off no marker is drawn, so none takes room from a name.
  const showUnits = layers.includes("units");
  const battleMarks = useMemo(
    () =>
      showBattles
        ? battleMarkPoints(view, scenario, (id) => territoryAnchor(map, id), 1 / scale, {
            game,
            subPoint: (id) => map.subTerritories?.entries.get(id)?.capital,
            ...(map.wrapWidth === undefined ? {} : { wrapWidth: map.wrapWidth })
          })
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the marks read only the view's outcomes and planned orders.
    [game, map, scale, scenario, showBattles, view.outcomes, view.plannedOrders]
  );
  const layerProps: MapLayerProps = {
    copies,
    game,
    level,
    scenarioPackage,
    toScreen,
    toScreenFlat,
    unitSymbols: assets.unitSymbols,
    view
  };
  // Notes 1 and 6: the planned attacks' forecast, worked out once per board and plan, never per pan or zoom frame.
  const orderLines = layers.includes("order-lines");
  const bands = scenario.theme?.forecastBands;
  const { plannedAirMissions, plannedOrders } = view;
  const planned = useMemo(
    () => plannedOf(plannedAirMissions === undefined ? { plannedOrders } : { plannedAirMissions, plannedOrders }),
    [plannedAirMissions, plannedOrders]
  );
  const routeGroups = useMemo(
    () => (orderLines ? groupRoutes(plannedOrders, view.outcomes, scenario, game) : []),
    [game, orderLines, plannedOrders, scenario, view.outcomes]
  );
  const attackLines = useMemo(
    () =>
      routeGroups.length === 0
        ? new Map()
        : lineForecasts(scenario, game, routeGroups, placeForecasts(scenario, game, planned), bands),
    [bands, game, planned, routeGroups, scenario]
  );
  const routeForecast = useMemo(
    () => ({
      ...(bands === undefined ? {} : { bands }),
      describe: (line: Parameters<typeof describeAttackLine>[1]) => describeAttackLine(scenario, line),
      lines: attackLines
    }),
    [attackLines, bands, scenario]
  );
  const boxRows = attackBoxRows(level, camera.zoom, maxZoomFor(viewport, bounds));
  const boxSpots = useMemo(
    () =>
      boxRows === "none" || attackLines.size === 0
        ? []
        : attackBoxSpots(
            routeGroups,
            attackLines,
            {
              anchor: (id) => territoryAnchor(map, id),
              subPoint: (id) => map.subTerritories?.entries.get(id)?.capital
            },
            1 / scale
          ),
    [attackLines, boxRows, map, routeGroups, scale]
  );

  const markers = useMemo(() => markersFirst(territoryMarkers(scenario, game), viewer), [game, scenario, viewer]);
  const steppedScale = scaleStep ** Math.round(Math.log(scale) / Math.log(scaleStep));
  const strongest = useMemo(() => strongestForce(markers.list), [markers]);
  const requests = useMemo(
    () =>
      (showUnits ? markers.list : []).map((marker): DetailRequest => ({
        minimum: minimumPipsSize(marker, markerMetrics),
        own: marker.rows.some((row) => row.factionId === viewer),
        sizes: {
          1: markerSize(marker, markerMetrics),
          2: compactSize(marker, markerMetrics),
          3: pipsSize(marker, strongest, markerMetrics)
        },
        spot: fit.territories.get(marker.territoryId)?.spot ?? {
          point: mapTerritory(map, marker.territoryId).unitAnchor,
          room: 0
        },
        strength: marker.rows.reduce((sum, row) => sum + row.attack + row.defence, 0),
        territoryId: marker.territoryId
      })),
    [fit, map, markerMetrics, markers, showUnits, strongest, viewer]
  );
  const labels = useMemo(
    () => nameRequests(scenarioPackage, fit, game, level, markerMetrics.text, viewer),
    [fit, game, level, markerMetrics.text, scenarioPackage, viewer]
  );
  const ornaments = useMemo(
    () => ornamentRequests(scenarioPackage, level, markerMetrics.text),
    [level, markerMetrics.text, scenarioPackage]
  );
  // What a territory with no forces would draw at: the deepest zoom's reference marker.
  const plainSizes = useMemo<DetailRequest["sizes"]>(() => {
    const reference = { rows: [referenceRow] };
    return {
      1: referenceSize(markerMetrics),
      2: compactSize(reference, markerMetrics),
      3: { height: markerMetrics.pip.floor, width: markerMetrics.pip.floor }
    };
  }, [markerMetrics]);
  const spots = useMemo(() => new Map([...fit.territories].map(([id, entry]) => [id, entry.spot])), [fit]);
  const prompted = view.guide?.territoryId as TerritoryId | undefined;
  const viewportSize = useMemo(
    () => ({ height: viewport.height, width: viewport.width }),
    [viewport.height, viewport.width]
  );
  const selected = highlightedTerritoryId(view);
  // The levels of the last layout drawn, kept for the next one so a pinch held at a boundary does not
  // flicker. Written after each commit; a layout starts from them and settles (`settleDetail`).
  const lastLevels = useRef<ReadonlyMap<TerritoryId, DetailLevel>>(new Map());
  // Each territory draws what its size on screen allows (`chooseDetail`), the strongest
  // and the viewer's first; names that would cover a marker or each other are hidden.
  // A battle icon keeps its spot; names and boxes move off it (a pixel of margin for the stepped scale).
  const iconObstacles = useMemo(() => battleIconObstacles(battleMarks, steppedScale, 1), [battleMarks, steppedScale]);
  const detail = useMemo(
    () =>
      settleDetail(
        (previous) =>
          chooseDetail(requests, steppedScale, {
            aspect: fit.aspect,
            labels,
            obstacles: iconObstacles,
            ornaments,
            plainSizes,
            previous,
            prompted,
            selected,
            spots,
            viewport: viewportSize
          }),
        // The last levels only lean the next layout toward itself; a change to them alone needs no new one.
        // eslint-disable-next-line react-hooks/refs -- hysteresis starts from the last layout's levels
        lastLevels.current
      ),
    [
      fit.aspect,
      iconObstacles,
      labels,
      ornaments,
      plainSizes,
      prompted,
      requests,
      selected,
      spots,
      steppedScale,
      viewportSize
    ]
  );
  useLayoutEffect(() => {
    lastLevels.current = levelsOf(detail);
  }, [detail]);
  const { hiddenNames, hiddenOrnaments, placements } = detail;
  const landLabels = labelObstacles(scenarioPackage, level, toScreen, hiddenNames, markerMetrics.text);
  const drawn = showUnits ? placements.filter((placement) => placement.level < 4) : [];
  const iconRects = battleIconRects(battleMarks, toScreen);
  const markerRects = [...drawn.map((placement) => screenBox(placement.box, toScreen)), ...iconRects];
  // Notes 1 and 6: each attack box along its line, clear of the markers where the line leaves room.
  const attackBoxes = placeAttackBoxes(
    boxSpots,
    toScreen,
    (line) => attackBoxSize(line, boxRows, markerMetrics),
    markerRects
  );
  const stacks = openStacks(scenario, game, view, viewer);
  const spotOf = useCallback(
    (territoryId: TerritoryId) =>
      fit.territories.get(territoryId)?.spot.point ?? mapTerritory(map, territoryId).unitAnchor,
    [fit, map]
  );
  const stackKey = stacks
    .map((stack) => `${stack.territoryId}:${String(stack.sides.reduce((sum, side) => sum + side.units.length, 0))}`)
    .join(" ");
  // Keyed by the stacks' places and sizes, so a tick (which changes neither) never moves a column.
  const columnsInMap = useMemo(
    () =>
      stackColumns(stacks, spotOf, steppedScale, {
        avoid: [
          ...drawn.map((placement) => placement.box),
          ...iconObstacles.map((rect) => ({
            height: rect.height / steppedScale,
            width: rect.width / steppedScale,
            x: rect.x / steppedScale,
            y: rect.y / steppedScale
          }))
        ],
        focus: map.focus,
        gap: 6,
        land: fit.land
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `stacks` is read through `stackKey`.
    [fit.land, iconObstacles, placements, map.focus, spotOf, stackKey, steppedScale]
  );
  const columns = new Map(
    [...columnsInMap].map(([territoryId, column]) => [
      territoryId,
      {
        box: screenBox(column.box, toScreen),
        leader: { from: toScreen(column.leader.from), to: toScreen(column.leader.to) }
      }
    ])
  );
  const cardOf = (unitId: UnitId) => stackCardOf(scenario, game, unitId);
  // A press on a marker of a place holding the viewer's ground units drags them, on a screen that plans.
  const { guide } = view;
  const dragsFrom =
    view.onToggleUnit === undefined || viewer === undefined
      ? undefined
      : (territoryId: TerritoryId): readonly UnitId[] => markerDragUnits(scenario, game, viewer, territoryId);

  return (
    <>
      {assets.terrain === undefined ? null : (
        <TerrainLayer
          layers={assets.terrain.layers}
          onFallback={(reason) => {
            onTerrainFallback?.(reason);
          }}
          place={place}
          visible={visible}
          {...(bounds.wrapWidth === undefined ? {} : { world: bounds })}
        />
      )}
      {/* The sub-territory wash sits under the vector layer's borders, rivers, cities and names. */}
      <SubTerritoryWash {...layerProps} borders={borders} />
      <VectorLayer
        contextLabels={visibleContextLabels(map.contextLabels, toScreen, viewport, markerRects)}
        copies={copies}
        game={game}
        geometry={geometry}
        hiddenNames={hiddenNames}
        hiddenOrnaments={hiddenOrnaments}
        level={level}
        map={map}
        forecast={routeForecast}
        orderLines={orderLines}
        scenario={scenario}
        underlay={
          <>
            {layers.includes("roads") ? <RoadLayer scenarioPackage={scenarioPackage} toScreen={toScreen} /> : null}
            {layers.includes("rail") || layers.includes("order-lines") ? (
              <RailLayer
                {...layerProps}
                narrow={viewport.width < dockedWidth}
                rail={layers.includes("rail")}
                routes={layers.includes("order-lines")}
              />
            ) : null}
          </>
        }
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
      {layers.includes("sub-territories") ? (
        <SubTerritoryLayer
          {...layerProps}
          borders={borders}
          hiddenOrnaments={hiddenOrnaments}
          labelPx={markerMetrics.text}
          maxScale={pixelsPerUnit({ ...camera, zoom: maxZoomFor(viewport, bounds) }, viewport, bounds)}
        />
      ) : null}
      {layers.includes("order-lines") ? <AirLayer {...layerProps} /> : null}
      <BattleIconLayer marks={battleMarks} scenario={scenario} toScreen={toScreen} />
      <AttackBoxLayer
        {...(bands === undefined
          ? {}
          : { bandColour: (line) => (line.band === undefined ? undefined : bands.colours[line.band]) })}
        faction={(id) => requireFaction(scenario, id)}
        metrics={markerMetrics}
        boxes={attackBoxes}
        rows={boxRows}
        viewport={viewport}
      />
      {showUnits ? (
        <>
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
          <UnitStackLayer
            card={cardOf}
            columns={columns}
            describe={describeStack}
            hint={dragHint.card}
            name={describeUnit}
            stacks={stacks}
          />
        </>
      ) : null}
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
          avoid={ringAvoids(
            scenarioPackage,
            guide.territoryId as TerritoryId,
            hiddenNames,
            toScreen,
            markerMetrics.text,
            [
              ...drawn.flatMap((placement) =>
                placement.territoryId === guide.territoryId ? [] : [screenBox(placement.box, toScreen)]
              ),
              ...landLabels
            ]
          )}
          guide={guide}
          obstacles={[...markerRects, ...landLabels, ...battleIconRects(battleMarks, toScreen)]}
          target={guideTarget(
            guide.territoryId as TerritoryId,
            drawn.map((placement) => ({ box: screenBox(placement.box, toScreen), territoryId: placement.territoryId })),
            () => toScreen(spotOf(guide.territoryId as TerritoryId))
          )}
          viewport={{ height: viewport.height, width: viewport.width }}
        />
      )}
    </>
  );
}

/** What the guide's ring slides off: its place's name, when shown, and the boxes of other places. */
function ringAvoids(
  { map, scenario }: ScenarioPackage,
  territoryId: TerritoryId,
  hidden: ReadonlySet<TerritoryId>,
  toScreen: (point: { readonly x: number; readonly y: number }) => { readonly x: number; readonly y: number },
  labelPx: number,
  boxes: readonly ScreenRect[]
): readonly ScreenRect[] {
  const entry = map.territories.get(territoryId);
  if (entry === undefined || hidden.has(territoryId)) return boxes;
  const point = toScreen(entry.label);
  const { ascent, descent, width } = nameBox(territoryName(scenario, territoryId), labelPx);
  return [{ height: ascent + descent, width, x: point.x - width / 2, y: point.y - ascent }, ...boxes];
}

/** The ringed place's marker on screen, else a bare point where its marker would stand. */
function guideTarget(
  territoryId: TerritoryId,
  boxes: readonly { readonly box: ScreenRect; readonly territoryId: TerritoryId }[],
  point: () => { readonly x: number; readonly y: number }
): ScreenRect {
  const found = boxes.find((each) => each.territoryId === territoryId);
  if (found !== undefined) return found.box;
  const at = point();
  return { height: 0, width: 0, x: at.x, y: at.y };
}

/**
 * The markers, the viewer's own first (their callouts take the best room), each group in the
 * scenario's territory order, and a lookup by territory.
 */
function markersFirst(
  list: readonly TerritoryMarker[],
  viewer: FactionId | undefined
): {
  readonly byTerritory: ReadonlyMap<TerritoryMarker["territoryId"], TerritoryMarker>;
  readonly list: readonly TerritoryMarker[];
} {
  const own = (marker: TerritoryMarker) => marker.rows.some((row) => row.factionId === viewer);
  return {
    byTerritory: new Map(list.map((marker) => [marker.territoryId, marker])),
    list: [...list.filter(own), ...list.filter((marker) => !own(marker))]
  };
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
