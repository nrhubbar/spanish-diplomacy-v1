import { type JSX, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FactionId, GameState, TerritoryId } from "../engine/types";
import { cssVariables } from "../components/style";
import { territoryName } from "../presentation/text";
import type { ScenarioPackage } from "../scenarios/loader";
import type { MapAssets } from "../scenarios/registry";
import { mapTerritory } from "./anchors";
import { type CameraBounds, maxZoomFor, semanticLevel } from "./camera";
import { type LayerId, shownLayers } from "./layers/layerChoice";
import { MapLayers } from "./MapLayers";
import { type MapFit, mapFit } from "./mapFit";
import { type MarkerMetrics, markerMetrics, referenceSize, type TerritoryMarker } from "./markers";
import { prepareGeometry } from "./markup";
import { useFocusRescue } from "./useFocusRescue";
import { useMapCamera } from "./useMapCamera";
import { highlightedTerritoryId, type MapView, type PointerInput } from "./view";

/** The map's words, from the screen: the map itself holds no English (U-26). */
export interface MapWords {
  /** A fold chip's words: how many markers it counts. */
  readonly fold: (count: number) => string;
  /** How to move, zoom and choose, spoken with the map. */
  readonly instructions: string;
  readonly label: string;
  readonly marker: (marker: TerritoryMarker) => string;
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
  readonly game: GameState;
  /** U13: the player's choice of layers; what an order in progress needs is added to it. */
  readonly layers: readonly LayerId[];
  readonly onTerrainFallback?: (reason: string) => void;
  readonly scenarioPackage: ScenarioPackage;
  readonly view: MapView;
  /** The player at the screen, whose markers are placed first. */
  readonly viewer?: FactionId;
  readonly words: MapWords;
}

const uncovered: MapCover = { bottom: 0, right: 0 };

/** How far one tap on a fold chip zooms in. */
const foldZoom = 2;

/**
 * The map: terrain, territories, markers and order lines, and nothing else (U-10 to U-14). A tap,
 * a click, Enter on a focused place or a right-click selects the territory under it; a marker,
 * a callout or a battle mark is part of its territory. Drag to pan; pinch, the wheel or the
 * trackpad and the plus and minus keys zoom, as deep as a marker needs to fit the map's
 * smallest territory.
 */
export function CampaignMap({ assets, cover = uncovered, game, layers, onTerrainFallback, scenarioPackage, view, viewer, words }: CampaignMapProps): JSX.Element {
  const { map, scenario } = scenarioPackage;
  const shown = shownLayers(layers, view);
  const metrics = useMarkerMetrics();
  const geometry = useMemo(
    () => prepareGeometry(assets.geometrySvg, map, (id) => territoryName(scenario, id)),
    [assets.geometrySvg, map, scenario]
  );
  const fit = useMemo(() => cachedFit(map, geometry.shapes, metrics), [geometry.shapes, map, metrics]);
  const bounds = useMemo<CameraBounds>(() => ({ content: map.viewBox, deepestScale: fit.deepestScale, focus: map.focus }), [fit.deepestScale, map]);

  // How the last press was made, so a screen can answer a finger differently (U7).
  const input = useRef<PointerInput>("mouse");
  const selectFrom = useCallback((target: EventTarget | null) => {
    if (!(target instanceof Element)) return;
    const territoryId = territoryAt(target, scenarioPackage);
    if (territoryId !== undefined) view.onSelectTerritory?.(territoryId, input.current);
    else view.onSelectNothing?.();
  }, [scenarioPackage, view]);

  const { camera, consumeDrag, containerRef, measured, onKeyDown, onPointerCancel, onPointerDown, onPointerMove, onPointerUp, reveal, viewport, zoomAt } =
    useMapCamera(bounds, selectFrom);
  const level = semanticLevel(camera.zoom);
  const highlighted = highlightedTerritoryId(view);
  const focusRescue = useFocusRescue(highlighted);

  // The card opened on a place covers part of the map: bring the place into the part left free.
  useEffect(() => {
    if (highlighted === undefined || !measured) return;
    reveal(mapTerritory(map, highlighted).label, { height: viewport.height - cover.bottom, width: viewport.width - cover.right, x: 0, y: 0 });
  }, [cover.bottom, cover.right, highlighted, map, measured, reveal, viewport.height, viewport.width]);

  return (
    <section aria-label={words.label} className="campaign-map" style={cssVariables({ "--map-background": map.background })}>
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
          // U-12: a fold chip zooms in about itself, so the markers it counts find room.
          if (event.target instanceof Element && event.target.closest("[data-fold]") !== null) {
            zoomAt(foldZoom, event);
            return;
          }
          selectFrom(event.target);
        }}
        // U-8: right-click opens the place card, as a tap does; the browser's menu never shows over the map.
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
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        ref={containerRef}
        role="application"
        tabIndex={0}
      >
        <span className="visually-hidden" id="map-instructions">{words.instructions}</span>
        {measured ? (
          <MapLayers
            assets={assets}
            bounds={bounds}
            camera={camera}
            describeFold={words.fold}
            describeMarker={words.marker}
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

/** U-10: the territory a tap on this element means: a region, a marker, a callout or a battle mark. */
export function territoryAt(target: Element, { scenario }: Pick<ScenarioPackage, "scenario">): TerritoryId | undefined {
  const value = target.closest("[data-territory-id]")?.getAttribute("data-territory-id");
  return scenario.territories.find((candidate) => candidate.id === value)?.id;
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

/** The small text size (`--text-small`, U-3) the markers print at, following the size setting. */
export function readTextSmall(declared = getComputedStyle(document.documentElement).getPropertyValue("--text-small")): number {
  // A custom property reads back as written: only a pixel size is taken ("0.875rem" is not 0.875 px).
  const match = /^\s*(\d+(?:\.\d+)?)px\s*$/u.exec(declared);
  const value = match === null ? Number.NaN : Number(match[1]);
  return value >= 10 && value <= 40 ? value : 14;
}

function useMarkerMetrics() {
  const [textPx, setTextPx] = useState(readTextSmall);
  useEffect(() => {
    // The size setting (U-4) changes `data-size` on the root; markers resize at once.
    const observer = new MutationObserver(() => { setTextPx(readTextSmall()); });
    observer.observe(document.documentElement, { attributeFilter: ["data-size", "style", "class"], attributes: true });
    return () => { observer.disconnect(); };
  }, []);
  return useMemo(() => markerMetrics(textPx), [textPx]);
}
