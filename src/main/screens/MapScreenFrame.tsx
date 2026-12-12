import { type JSX, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { TerrainFallback } from "../state/notificationSlice";
import { requireFaction } from "../engine/lookup";
import type { FactionId, GameState, Scenario, ScenarioId } from "../engine/types";
import { useAppDispatch, useAppSelector, useMapAssets, useScenarioPackage } from "../hooks";
import { CampaignMap, type MapCover, type MapWords } from "../map/CampaignMap";
import { markerRowText, type TerritoryMarker } from "../map/markers";
import type { MapView } from "../map/view";
import { territoryName } from "../presentation/words/names";
import { unitName } from "../presentation/words/names";
import { addInfoNotification } from "../state/notificationSlice";
import { type CardContent, CardHost } from "./shell/CardHost";
import { t } from "../i18n";
import "../i18n/en/shell";
import { useT } from "../i18n/useT";
import "../i18n/en/app";
import "../i18n/en/drag";
import { LoadingText } from "../components/LoadingText";

interface MapScreenFrameProps {
  /** A strip between the top bar and the map: a crisis the viewer is in. */
  readonly banner?: ReactNode;
  readonly bottomBar: ReactNode;
  /** The card shown; undefined leaves the host empty and the map fills the screen. */
  readonly card: CardContent | undefined;
  /** Each turn starts framed on the viewer's own ground: the planning screen. */
  readonly frameHome?: boolean;
  readonly game: GameState;
  readonly label: string;
  readonly onCloseCard: () => void;
  /** A layer over the whole screen: Menu's dialog. */
  readonly overlay?: ReactNode;
  readonly scenarioId: ScenarioId;
  readonly topBar: ReactNode;
  readonly view: MapView;
  /** The player at the screen, whose markers are placed first. */
  readonly viewer?: FactionId;
}

/** One side's row on a marker, spoken: "Republic: 5 units, attack 12, defence 23". */
function rowWords(scenario: Scenario, row: TerritoryMarker["rows"][number], words: typeof t): string {
  const side = requireFaction(scenario, row.factionId).name;
  const ships = row.ships ?? 0;
  if (ships > 0) {
    const base = words(row.count === 0 ? "shell.map.rowShips" : "shell.map.rowUnitsShips", {
      attack: row.attack,
      defence: row.defence,
      ships,
      side,
      units: row.count
    });
    return row.aircraft === 0 ? base : `${base}, ${words("shell.map.rowAircraftTail", { aircraft: row.aircraft })}`;
  }
  if (row.count === 0) return words("shell.map.rowOnlyAircraft", { aircraft: row.aircraft, side });
  const values = { attack: row.attack, defence: row.defence, side, units: row.count };
  return row.aircraft === 0
    ? words("shell.map.row", values)
    : words("shell.map.rowAircraft", { ...values, aircraft: row.aircraft });
}

/** A contested place's rows say who attacks and who defends. */
function roleWords(row: TerritoryMarker["rows"][number], spoken: string, words: typeof t): string {
  if (row.role === undefined) return spoken;
  return words(row.role === "attacker" ? "shell.map.attacker" : "shell.map.defender", { row: spoken });
}

/** The map's words for this scenario (the map holds no English). */
export function mapWords(scenario: Scenario, words: typeof t = t): MapWords {
  return {
    drag: { card: words("drag.hint"), marker: words("drag.hintMarker") },
    instructions: words("shell.map.instructions"),
    label: words("shell.map.label", { scenario: scenario.name }),
    marker: (marker: TerritoryMarker) =>
      words("shell.map.marker", {
        place: territoryName(scenario, marker.territoryId),
        rows: marker.rows.map((row) => roleWords(row, rowWords(scenario, row, words), words)).join(". ")
      }),
    stack: (territoryId) => words("shell.map.stack", { place: territoryName(scenario, territoryId) }),
    unit: (unitId) => unitName(scenario, unitId)
  };
}

/** The visible rows' text, for tests and tools that read the marker without its spoken label. */
export const markerText = (marker: TerritoryMarker): string => marker.rows.map((row) => markerRowText(row)).join(" / ");

const noCover: MapCover = { bottom: 0, right: 0 };

/**
 * The game layout: the one-row top bar, the map, the card host over the map, and
 * the bottom bar. The card host floats over the map, so opening a card never reframes the map;
 * the map is told what it covers and pans the chosen place clear of it.
 */
export function MapScreenFrame({
  banner,
  bottomBar,
  card,
  frameHome = false,
  game,
  label,
  onCloseCard,
  overlay,
  scenarioId,
  topBar,
  view,
  viewer
}: MapScreenFrameProps): JSX.Element {
  const dispatch = useAppDispatch();
  const scenarioPackage = useScenarioPackage(scenarioId);
  const assets = useMapAssets(scenarioId);
  const layers = useAppSelector((state) => state.mapLayers.chosen);
  const translate = useT();
  const words = useMemo(() => mapWords(scenarioPackage.scenario, translate), [scenarioPackage.scenario, translate]);
  const notified = useRef(false);
  const onTerrainFallback = useCallback(
    (reason: TerrainFallback) => {
      if (notified.current) return;
      notified.current = true;
      dispatch(addInfoNotification({ code: "renderer-fallback", reason }));
    },
    [dispatch]
  );
  const [stage, setStage] = useState<HTMLElement | null>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const cover = useCover(stage, host);

  return (
    <main aria-label={label} className="game-screen">
      {/* The screen's name for assistive technology; the bars say the rest on screen. */}
      <h1 className="visually-hidden">{label}</h1>
      {banner === undefined ? (
        topBar
      ) : (
        <div className="game-top">
          {topBar}
          {banner}
        </div>
      )}
      <div className="game-stage" data-card={card !== undefined} ref={setStage}>
        {assets === undefined ? (
          <div className="map-loading" role="status">
            <LoadingText text={t("app.loadingMap")} />
          </div>
        ) : (
          <CampaignMap
            assets={assets}
            cover={cover}
            frameHome={frameHome}
            game={game}
            layers={layers}
            onTerrainFallback={onTerrainFallback}
            scenarioPackage={scenarioPackage}
            view={view}
            {...(viewer === undefined ? {} : { viewer })}
            words={words}
          />
        )}
        <CardHost card={card} hostRef={setHost} onClose={onCloseCard} />
      </div>
      {bottomBar}
      {overlay}
    </main>
  );
}

/** How much of the stage the card host covers: from the right when docked there, else from the bottom. */
function useCover(stage: HTMLElement | null, host: HTMLElement | null): MapCover {
  const [cover, setCover] = useState<MapCover>(noCover);
  useEffect(() => {
    if (stage === null || host === null) return undefined;
    // The observer reports each element once at the start, so the first measure needs no call here.
    const measure = (): void => {
      const outer = stage.getBoundingClientRect();
      const inner = host.getBoundingClientRect();
      const docked = inner.left - outer.left > 1;
      const next = docked
        ? { bottom: 0, right: Math.max(0, outer.right - inner.left) }
        : { bottom: Math.max(0, outer.bottom - inner.top), right: 0 };
      setCover((current) => (current.bottom === next.bottom && current.right === next.right ? current : next));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    observer.observe(stage);
    return () => {
      observer.disconnect();
    };
  }, [host, stage]);
  return host === null ? noCover : cover;
}
