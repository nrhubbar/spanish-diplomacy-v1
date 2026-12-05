import type { JSX } from "react";
import { t } from "../i18n";
import "../i18n/en/shell";
import type { BattleOutcome, FactionId, GameState, Scenario, TerritoryId, TurnOutcome } from "../engine/types";
import { battleKind } from "../presentation/battle";
import { isBattle } from "../presentation/grades";
import { medallionMarkup } from "../assets/outcomes/outcomeArt";
import { cssVariables } from "../components/style";
import type { MapPoint } from "../scenarios/loader";
import { groupRoutes, type RouteBattle, routeBattle, type RouteGroup, type RoutePoints, routeShape } from "./routes";
import type { MapView } from "./view";

interface RouteLayerProps {
  readonly anchor: (id: TerritoryId) => MapPoint;
  readonly factionColor: (id: FactionId) => string;
  /** U8: the start-of-turn state the moves are read against, so each line follows the links it uses. */
  readonly game?: GameState;
  /** Names the battles' grades (D8). */
  readonly scenario?: Scenario;
  /** Map units per screen pixel. */
  readonly unit: number;
  readonly view: MapView;
  /** U8: where the map draws each sub-territory's capital, the points a line runs through. */
  readonly subPoint?: RoutePoints["subPoint"];
}

/**
 * Planned moves and last turn's results, one route per group (V10). Battles fought where nobody
 * moved (standing battles, M27) are marked at the territory instead.
 */
export function RouteLayer({ anchor, factionColor, game, scenario, subPoint, unit, view }: RouteLayerProps): JSX.Element {
  const points: RoutePoints = subPoint === undefined ? { anchor } : { anchor, subPoint };
  // O1.2: the medallions sit where the battle-icon layer spreads them, so no two overlap.
  const spots = new Map(battleMarkPoints(view, scenario, anchor, unit, { ...(game === undefined ? {} : { game }), ...(subPoint === undefined ? {} : { subPoint }) }).map((mark) => [mark.key, mark.at]));
  return (
    <g className="map-routes" aria-hidden="true">
      {groupRoutes(view.plannedOrders, view.outcomes, scenario, game).map((route) => (
        <Route battleAt={spots.get(route.key)} factionColor={factionColor} key={route.key} points={points} route={route} unit={unit} />
      ))}
      {standingBattles(view.outcomes).map(({ battle, territoryId }) => (
        <BattleMark
          at={spots.get(`standing-${territoryId}-${battle.attackerFactionId}`) ?? { x: anchor(territoryId).x, y: anchor(territoryId).y - 14 * unit }}
          key={`standing-${territoryId}-${battle.attackerFactionId}`}
          mark={routeBattle(battle, scenario)}
          ring={factionColor(routeBattle(battle, scenario).affectedFactionId)}
          unit={unit}
        />
      ))}
    </g>
  );
}

/** Where a battle's medallion sits, in map units, and what it names (D8, B5). */
export interface BattleMarkPoint {
  readonly at: MapPoint;
  readonly key: string;
  readonly territoryId: TerritoryId;
  readonly title: string;
}

/**
 * B5: every battle medallion's centre, for the battle-icon layer's buttons: halfway along a
 * route that ended in a battle, or just above the territory for a standing battle. The same
 * geometry as `Route` and `BattleMark` below (U8: `game` and `subPoint` as for `RouteLayer`).
 */
export function battleMarkPoints(
  view: MapView,
  scenario: Scenario | undefined,
  anchor: (id: TerritoryId) => MapPoint,
  unit: number,
  lines: { readonly game?: GameState; readonly subPoint?: RoutePoints["subPoint"] } = {}
): readonly BattleMarkPoint[] {
  const points: RoutePoints = lines.subPoint === undefined ? { anchor } : { anchor, subPoint: lines.subPoint };
  const grouped = groupRoutes(view.plannedOrders, view.outcomes, scenario, lines.game);
  const routes = grouped.flatMap((route): BattleMarkPoint[] => {
    if (route.battle === undefined) return [];
    return [{ at: routeShape(route, points, unit).middle, key: route.key, territoryId: route.to, title: route.battle.title }];
  });
  const standing = standingBattles(view.outcomes).map(({ battle, territoryId }) => {
    const at = anchor(territoryId);
    return { at: { x: at.x, y: at.y - 14 * unit }, key: `standing-${territoryId}-${battle.attackerFactionId}`, territoryId, title: routeBattle(battle, scenario).title };
  });
  // Other routes' medallions keep their spots; the battle icons move aside for them.
  const fixed = grouped.filter((route) => route.battle === undefined).map((route) => routeShape(route, points, unit).middle);
  return spreadBattleMarks([...routes, ...standing], fixed, unit);
}

/** The battle icon's side in screen pixels (the medallion is 24 across). */
export const battleIconSize = 24;

/** Gap between icons that are spread apart, so that float rounding never lets two overlap. */
const spreadGap = 2;

/**
 * O1.2: no two battle icons overlap, and none covers another route's medallion. Each icon in
 * turn keeps its spot if free, else takes the nearest free one: beside, then above or below, then
 * the corners, ring by ring. Deterministic: the marks keep their order.
 */
export function spreadBattleMarks(marks: readonly BattleMarkPoint[], fixed: readonly MapPoint[], unit: number): readonly BattleMarkPoint[] {
  const side = battleIconSize * unit;
  const step = (battleIconSize + spreadGap) * unit;
  const placed: MapPoint[] = [...fixed];
  const clear = (point: MapPoint): boolean => placed.every((other) => Math.abs(point.x - other.x) >= side || Math.abs(point.y - other.y) >= side);
  return marks.map((mark) => {
    const offsets = [0, 1, 2, 3, 4].flatMap((ring) => ring === 0 ? [{ x: 0, y: 0 }] : [
      { x: ring, y: 0 }, { x: -ring, y: 0 }, { x: 0, y: ring }, { x: 0, y: -ring },
      { x: ring, y: ring }, { x: -ring, y: ring }, { x: ring, y: -ring }, { x: -ring, y: -ring }
    ]);
    const at = offsets.map((offset) => ({ x: mark.at.x + offset.x * step, y: mark.at.y + offset.y * step })).find(clear) ?? mark.at;
    placed.push(at);
    return { ...mark, at };
  });
}

/** M27 battles, fought where the armies stood; they have no route, so they are marked in place. */
function standingBattles(outcomes: readonly TurnOutcome[]): readonly { readonly battle: BattleOutcome; readonly territoryId: TerritoryId }[] {
  return outcomes.flatMap((outcome) =>
    isBattle(outcome) && outcome.site.kind !== "meeting" && battleKind(outcome) === "standing"
      ? [{ battle: outcome, territoryId: outcome.site.territoryId }]
      : []);
}

/** A battle medallion, by default just above a territory's counters. */
function BattleMark({ at, mark, ring, unit }: { readonly at: MapPoint; readonly mark: RouteBattle; readonly ring: string; readonly unit: number }): JSX.Element {
  return (
    <g className="map-outcome-hover" transform={`translate(${String(at.x)} ${String(at.y)}) scale(${String(unit)})`}>
      <g
        className="map-outcome map-outcome-battle"
        dangerouslySetInnerHTML={{ __html: medallionMarkup(mark.result, ring) }}
        data-battle-result={mark.result}
        data-battle-title={mark.title}
      />
    </g>
  );
}

/** Routes shorter than this on screen draw a faction-colored arrowhead. */
const shortRoutePixels = 90;

interface RouteProps {
  /** Where this route's battle medallion sits, when it is not halfway along. */
  readonly battleAt: MapPoint | undefined;
  readonly factionColor: (id: FactionId) => string;
  readonly points: RoutePoints;
  readonly route: RouteGroup;
  readonly unit: number;
}

/**
 * One route, along the links it uses (U8): a paper halo so it reads on any terrain, a line
 * (dashed while planned or failed, solid once completed or fought) colored by result, and an arrowhead. A medallion halfway
 * along, away from the counters at either end, names the faction by its color and the result by
 * its icon; a battle shows H's result medallion, ringed in the colour of the faction it fell on.
 * The count of units is not drawn (people misread "×6 20-24"); the route's spoken name says it.
 */
function Route({ battleAt, factionColor: colorOf, points, route, unit }: RouteProps): JSX.Element {
  const factionColor = colorOf(route.factionId);
  const { head, length, middle, path: d } = routeShape(route, points, unit);
  const dashed = route.kind === "planned" || route.kind === "bounced" || route.kind === "disbanded" || route.kind === "retreat";
  // On a route shorter than a counter cluster the medallion can sit under counters, so the
  // arrowhead takes the faction color too.
  const short = length / unit < shortRoutePixels;
  return (
    <g aria-label={t("shell.map.routeUnits", { units: route.count })} className={`map-route map-route-${route.kind}`} data-route-kind={route.kind} data-route-links={route.line.length > 0 ? route.line.join(" ") : undefined} role="img" style={route.kind === "retreat" ? cssVariables({ "--route-color": factionColor }) : undefined}>
      <path className="map-route-halo" d={d} strokeLinejoin="round" strokeWidth={6 * unit} />
      <path
        className="map-route-line"
        d={d}
        strokeLinejoin="round"
        strokeDasharray={dashed ? `${String(7 * unit)} ${String(4 * unit)}` : undefined}
        strokeWidth={3 * unit}
      />
      <polygon
        className="map-route-head"
        data-faction-head={short ? "" : undefined}
        points={head}
        strokeWidth={2.4 * unit}
        style={short ? { fill: factionColor, stroke: "hsla(25, 20%, 12%, 1)" } : undefined}
      />
      {route.battle === undefined ? (
        <RouteMedallion center={middle} factionColor={factionColor} kind={route.kind} unit={unit} />
      ) : (
        <g className="map-outcome-hover" transform={`translate(${String((battleAt ?? middle).x)} ${String((battleAt ?? middle).y)}) scale(${String(unit)})`}>
          <g
            className="map-outcome map-outcome-battle"
            dangerouslySetInnerHTML={{ __html: medallionMarkup(route.battle.result, colorOf(route.battle.affectedFactionId)) }}
            data-battle-result={route.battle.result}
            data-battle-title={route.battle.title}
            data-faction-mark=""
          />
        </g>
      )}
    </g>
  );
}

/**
 * Faction ring plus result: a bounce or loss icon inside a ring of the moving faction's color,
 * or, for planned and completed moves, a plain faction-colored token.
 */
function RouteMedallion({ center, factionColor, kind, unit }: { readonly center: MapPoint; readonly factionColor: string; readonly kind: RouteGroup["kind"]; readonly unit: number }): JSX.Element {
  const transform = `translate(${String(center.x)} ${String(center.y)}) scale(${String(unit)})`;
  if (kind === "planned" || kind === "moved") {
    return (
      <g className="map-route-faction" data-faction-mark="" transform={transform}>
        <circle fill={factionColor} r={4.6} stroke="hsla(25, 20%, 12%, 1)" strokeWidth={1.3} />
      </g>
    );
  }
  return (
    <g className={`map-outcome map-outcome-${kind}`} data-faction-mark="" transform={transform}>
      <circle className="map-outcome-ring" fill={factionColor} r={11.5} stroke="hsla(25, 20%, 12%, 1)" strokeWidth={1.2} />
      <circle className="map-outcome-body" r={8.2} stroke="hsla(40, 100%, 97%, 1)" strokeWidth={1.4} />
      {kind === "bounced" || kind === "retreat"
        ? <path d="M -1.4 -3.9 L -4.6 0 L -1.4 3.9 M 1.4 -3.9 L 4.6 0 L 1.4 3.9" fill="none" stroke="hsla(40, 100%, 97%, 1)" strokeLinecap="round" strokeWidth={1.8} />
        : <path d="M -3.5 -3.5 L 3.5 3.5 M 3.5 -3.5 L -3.5 3.5" fill="none" stroke="hsla(40, 100%, 97%, 1)" strokeLinecap="round" strokeWidth={2} />}
    </g>
  );
}
