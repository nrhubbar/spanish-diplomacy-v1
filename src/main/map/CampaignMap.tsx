import { type JSX, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { TerrainFallback } from "../state/notificationSlice";
import type { FactionId, GameState, TerritoryId, UnitId } from "../engine/types";
import { cssVariables } from "../components/style";
import { territoryName } from "../presentation/words/names";
import type { ScenarioPackage } from "../scenarios/loader";
import type { MapAssets } from "../scenarios/registry";
import { mapTerritory } from "./anchors";
import { type CameraBounds, maxZoomFor, semanticLevel } from "./camera";
import { type LayerId, shownLayers } from "./layers/layerChoice";
import { MapLayers } from "./MapLayers";
import { type MapFit, mapFit } from "./mapFit";
import { type MarkerMetrics, markerMetrics, referenceSize, type TerritoryMarker } from "./markers";
import { placeIds } from "../engine/lookup";
import { prepareGeometry } from "./markup";
import { unitAt } from "./stacks";
import { dragging } from "./unitDrag";
import { useFocusRescue } from "./useFocusRescue";
import { homeRect } from "./homeFrame";
import { type HomeFrame, useMapCamera } from "./useMapCamera";
import { highlightedTerritoryId, type MapView, type PointerInput } from "./view";

/** The map's words, from the screen: the map itself holds no English. */
export interface MapWords {
  /** How a unit card or a marker that can be dragged onto a place is used. */
  readonly drag: { readonly card: string; readonly marker: string };
  /** How to move, zoom and choose, spoken with the map. */
  readonly instructions: string;
  readonly label: string;
  readonly marker: (marker: TerritoryMarker) => string;
  /** An opened stack's name: "Units in Madrid". */
  readonly stack: (territoryId: TerritoryId) => string;
  /** A unit's name, in an opened stack. */
  readonly unit: (unitId: UnitId) => string;
}

/** How much of the map the card host covers, in pixels from its bottom and its right. */
export interface MapCover {
  readonly bottom: number;
  readonly right: number;
}

interface CampaignMapProps {
  readonly assets: MapAssets;
  /** The card host over the map; the chosen place is panned clear of it. */
  readonly cover?: MapCover;
  /** Each turn starts framed on the viewer's own ground (the planning screen). */
  readonly frameHome?: boolean;
  readonly game: GameState;
  /** The player's choice of layers; what an order in progress needs is added to it. */
  readonly layers: readonly LayerId[];
  readonly onTerrainFallback?: (reason: TerrainFallback) => void;
  readonly scenarioPackage: ScenarioPackage;
  readonly view: MapView;
  /** The player at the screen, whose markers are placed first. */
  readonly viewer?: FactionId;
  readonly words: MapWords;
}

const uncovered: MapCover = { bottom: 0, right: 0 };

/**
 * The map: terrain, territories, markers and order lines, and nothing else. A tap,
 * a click, Enter on a focused place or a right-click selects the territory under it; a marker,
 * a callout or a battle mark is part of its territory; a unit of an opened stack ticks or
 * unticks for the next order. Drag to pan; pinch, the wheel or the
 * trackpad and the plus and minus keys zoom, as deep as a marker needs to fit the map's
 * smallest territory.
 */
export function CampaignMap({
  assets,
  cover = uncovered,
  frameHome = false,
  game,
  layers,
  onTerrainFallback,
  scenarioPackage,
  view,
  viewer,
  words
}: CampaignMapProps): JSX.Element {
  const { map, scenario } = scenarioPackage;
  const shown = shownLayers(layers, view);
  const metrics = useMarkerMetrics();
  const geometry = useMemo(
    () => prepareGeometry(assets.geometrySvg, map, (id) => territoryName(scenario, id), assets.seaZonesSvg),
    [assets.geometrySvg, assets.seaZonesSvg, map, scenario]
  );
  const fit = useMemo(() => cachedFit(map, geometry.shapes, metrics), [geometry.shapes, map, metrics]);
  const bounds = useMemo<CameraBounds>(
    () => ({
      content: map.viewBox,
      deepestScale: fit.deepestScale,
      focus: map.focus,
      ...(map.wrapWidth === undefined ? {} : { wrapWidth: map.wrapWidth })
    }),
    [fit.deepestScale, map]
  );
  const { control, turnNumber } = game;
  // The first prompt's place stays in the turn's opening frame.
  const guided = view.guide?.territoryId as TerritoryId | undefined;
  const home = useMemo<HomeFrame | undefined>(() => {
    if (!frameHome || viewer === undefined) return undefined;
    const rect = homeRect({ control }, viewer, geometry.shapes, guided === undefined ? [] : [guided], map.focus);
    return rect === undefined ? undefined : { key: `${String(turnNumber)}:${viewer}`, rect };
  }, [control, frameHome, geometry.shapes, guided, map.focus, turnNumber, viewer]);

  // How the last press was made, so a screen can answer a finger differently.
  const input = useRef<PointerInput>("mouse");
  const selectFrom = useCallback(
    (target: EventTarget | null) => {
      if (!(target instanceof Element)) return;
      const territoryId = territoryAt(target, scenarioPackage);
      if (territoryId !== undefined) view.onSelectTerritory?.(territoryId, input.current);
      else view.onSelectNothing?.();
    },
    [scenarioPackage, view]
  );

  const {
    camera,
    consumeDrag,
    containerRef,
    measured,
    onKeyDown,
    onPointerCancel,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    reveal,
    viewport
  } = useMapCamera(bounds, selectFrom, home);
  const level = semanticLevel(camera.zoom);
  const highlighted = highlightedTerritoryId(view);
  const focusRescue = useFocusRescue(highlighted);

  // The card opened on a place covers part of the map: bring the place into the part left free.
  useEffect(() => {
    if (highlighted === undefined || !measured) return;
    reveal(mapTerritory(map, highlighted).label, {
      height: viewport.height - cover.bottom,
      width: viewport.width - cover.right,
      x: 0,
      y: 0
    });
  }, [cover.bottom, cover.right, highlighted, map, measured, reveal, viewport.height, viewport.width]);

  return (
    <section
      aria-label={words.label}
      className="campaign-map"
      style={cssVariables({ "--map-background": map.background })}
    >
      <div
        aria-describedby="map-instructions"
        aria-keyshortcuts="W A S D ArrowUp ArrowDown ArrowLeft ArrowRight + - 0"
        aria-label={words.label}
        aria-roledescription="map"
        className="map-surface"
        data-camera-x={camera.centerX.toFixed(1)}
        data-max-zoom={maxZoomFor(viewport, bounds).toFixed(2)}
        data-semantic-level={level}
        data-zoom={camera.zoom.toFixed(2)}
        onBlur={focusRescue.onBlur}
        onClick={(event) => {
          if (consumeDrag()) return;
          const { target } = event;
          if (target instanceof Element) {
            if (target.closest("[data-guide-close]") !== null) {
              view.guide?.onClose();
              return;
            }
            // A unit of an opened stack ticks or unticks, as its row in the card does
            // (only a screen that ticks units draws them as buttons).
            const unitId = unitAt(target, game);
            if (unitId !== undefined) {
              view.onToggleUnit?.(unitId);
              return;
            }
          }
          selectFrom(target);
        }}
        // Right-click opens the place card, as a tap does; the browser's menu never shows over the map.
        onContextMenu={(event) => {
          event.preventDefault();
          selectFrom(event.target);
        }}
        onFocus={focusRescue.onFocus}
        onKeyDown={onKeyDown}
        onPointerCancel={onPointerCancel}
        onPointerDown={(event) => {
          input.current = event.pointerType === "touch" ? "touch" : "mouse";
          onPointerDown(event);
        }}
        // While units are dragged, the pointer is theirs; the map does not pan under them.
        onPointerMove={(event) => {
          if (!dragging()) onPointerMove(event);
        }}
        onPointerUp={onPointerUp}
        ref={containerRef}
        role="application"
        tabIndex={0}
      >
        <span className="visually-hidden" id="map-instructions">
          {words.instructions}
        </span>
        {measured ? (
          <MapLayers
            assets={assets}
            bounds={bounds}
            camera={camera}
            describeMarker={words.marker}
            describeStack={words.stack}
            describeUnit={words.unit}
            dragHint={words.drag}
            fit={fit}
            game={game}
            geometry={geometry}
            layers={shown}
            level={level}
            markerMetrics={metrics}
            onTerrainFallback={onTerrainFallback}
            scenarioPackage={scenarioPackage}
            view={view}
            viewer={viewer}
            viewport={viewport}
          />
        ) : null}
      </div>
    </section>
  );
}

/** The territory a tap on this element means: a region, a marker, a callout or a battle mark. */
export function territoryAt(target: Element, { scenario }: Pick<ScenarioPackage, "scenario">): TerritoryId | undefined {
  const value = target.closest("[data-territory-id]")?.getAttribute("data-territory-id");
  return placeIds(scenario).find((candidate) => candidate === value);
}

/** A map's fit is the same every time it mounts, at a given text size: worked out once. */
const fits = new WeakMap<ScenarioPackage["map"], Map<number, MapFit>>();

function cachedFit(map: ScenarioPackage["map"], shapes: Parameters<typeof mapFit>[1], metrics: MarkerMetrics): MapFit {
  const bySize = fits.get(map) ?? new Map<number, MapFit>();
  fits.set(map, bySize);
  const known = bySize.get(metrics.row);
  if (known !== undefined) return known;
  const fit = mapFit(map, shapes, referenceSize(metrics));
  bySize.set(metrics.row, fit);
  return fit;
}

/** The small text size (`--text-small`) the markers print at, following the size setting. */
export function readTextSmall(
  declared = getComputedStyle(document.documentElement).getPropertyValue("--text-small")
): number {
  // A custom property reads back as written: only a pixel size is taken ("0.875rem" is not 0.875 px).
  const match = /^\s*(\d+(?:\.\d+)?)px\s*$/u.exec(declared);
  const value = match === null ? Number.NaN : Number(match[1]);
  return value >= 10 && value <= 40 ? value : 14;
}

function useMarkerMetrics() {
  const [textPx, setTextPx] = useState(readTextSmall);
  useEffect(() => {
    // The size setting changes `data-size` on the root; markers resize at once.
    const observer = new MutationObserver(() => {
      setTextPx(readTextSmall());
    });
    observer.observe(document.documentElement, { attributeFilter: ["data-size", "style", "class"], attributes: true });
    return () => {
      observer.disconnect();
    };
  }, []);
  return useMemo(() => markerMetrics(textPx), [textPx]);
}
