import type { FactionId, GameState, TerritoryId } from "../engine/types";
import { territoryName } from "../presentation/words/names";
import type { MapPoint, MapRect, ScenarioPackage } from "../scenarios/loader";
import type { SemanticLevel } from "./camera";
import type { MapFit } from "./mapFit";
import { intersects } from "./placement";
import type { MarkerSize, MarkerSpot } from "./shapes";
import { measuredSize } from "./textMeasure";

/**
 * How much of its forces a territory draws, chosen by its size on the
 * screen at this zoom, never by the device. 1: every side's full row, with flag, figures and
 * aircraft. 2: a small box per side, flag and figures only. 3: a pip per side, sized by its
 * strength. 4: nothing; the territory's fill says who holds it, and contested ground is hatched.
 * A territory with units draws at least a smallest pip unless that would cover a marker of more
 * importance, so a place with forces never reads as empty.
 */
export type DetailLevel = 1 | 2 | 3 | 4;

/** Whether level 3 pips are tiny flags (true) or plain colour discs, kept for the play-tester to compare. */
export const flagPips: boolean = true;

/**
 * How far a level's box may overrun the room a territory has for it before the level is too rich.
 * The room is a box of the marker's shape inscribed in the territory, so a small box over
 * a roomy territory's middle (level 2) and a round pip (level 3) may overrun it a little.
 */
export const overrun = { 1: 1, 2: 1.2, 3: 2.2 } as const satisfies Record<1 | 2 | 3, number>;

/** No box is wider than this share of the viewport's width, so a tiny screen is never swamped. */
export const widestShare = 0.45;

/** Screen pixels kept clear between one drawn box and the next. */
export const crowdGap = 3;

/**
 * Hysteresis: a territory keeps the level it had until its room is this much past the threshold,
 * and takes a richer one only when its room is this much beyond it, so a pinch held at a boundary
 * never flickers.
 */
export const hysteresis = 1.08;

/** One territory to place: its spot (map units), and the size in pixels each level draws it at. */
export interface DetailRequest {
  /** The smallest pip row: every side at its least diameter. Drawn where nothing else fits. */
  readonly minimum: MarkerSize;
  /** The viewer has forces here: drawn before anyone else's. */
  readonly own: boolean;
  readonly sizes: Readonly<Record<1 | 2 | 3, MarkerSize>>;
  readonly spot: MarkerSpot;
  /** Attack plus defence of every side here: the stronger is drawn first. */
  readonly strength: number;
  readonly territoryId: TerritoryId;
}

/** A territory's name: where it hangs (map units) and the box it takes, in pixels from that point. */
export interface LabelRequest {
  readonly height: number;
  readonly offset: MapPoint;
  readonly point: MapPoint;
  /** The viewer's own territory: its name is kept before others'. */
  readonly own: boolean;
  /** The territory's room, to rank the names of a crowd: the larger territory's name stays. */
  readonly room: number;
  readonly territoryId: TerritoryId;
  readonly width: number;
}

/** Where a territory's forces are drawn, in map units. A level 4 territory has an empty box at its spot. */
export interface DetailPlacement {
  readonly box: MapRect;
  readonly level: DetailLevel;
  /** Level 3 only: the pips are all at their smallest, because nothing larger fit. */
  readonly shrunk?: boolean;
  readonly territoryId: TerritoryId;
}

/** A capital star or a city dot: its territory, its centre (map units) and the box it takes on screen. */
export interface OrnamentRequest {
  /** Pixels the mark sits below its point (negative: above). */
  readonly dy?: number;
  readonly height: number;
  readonly id: string;
  readonly point: MapPoint;
  readonly territoryId: TerritoryId;
  readonly width: number;
}

export interface DetailLayout {
  /** Capital stars and city dots (`ornaments`) that are not drawn: the territory is too small for them, or they would cover a name or a marker. */
  readonly hiddenOrnaments: ReadonlySet<string>;
  /** Names that would cover a marker or another name, and are not drawn. */
  readonly hiddenNames: ReadonlySet<TerritoryId>;
  /** In the order of the requests. */
  readonly placements: readonly DetailPlacement[];
}

export interface DetailOptions {
  /** Width over height of the markers the spots' rooms were measured for. */
  readonly aspect: number;
  /** The names to place after the markers. */
  readonly labels?: readonly LabelRequest[];
  /**
   * Battle outcome icons: fixed rectangles, in the same pixels as the boxes. They win over
   * every name and marker: a name under one is hidden, and a marker that would overlap one tries the
   * places beside it before it drops a level. Touching is allowed; overlapping never.
   */
  readonly obstacles?: readonly MapRect[];
  /**
   * Small marks that give way to everything else: capital stars and city dots. One is drawn only
   * while its territory is at level 2 or richer, and only where it covers no visible name and no
   * drawn marker. The size a territory without forces would draw at (`plainSizes`) decides its level.
   */
  readonly ornaments?: readonly OrnamentRequest[];
  readonly plainSizes?: DetailRequest["sizes"];
  /** The spots of the territories (for the level of one without forces). */
  readonly spots?: ReadonlyMap<TerritoryId, MarkerSpot>;
  /**
   * The place the first prompt points at: drawn before every other marker, at level 2 or richer
   * whatever its room, and its name is placed with the selected place's.
   */
  readonly prompted?: TerritoryId | undefined;
  /** The levels from the last layout, for hysteresis. */
  readonly previous?: ReadonlyMap<TerritoryId, DetailLevel>;
  /** The territory the card is open on: its name is never covered by a marker. */
  readonly selected?: TerritoryId | undefined;
  readonly viewport: { readonly height: number; readonly width: number };
}

/** The room a territory has for forces at this scale (screen pixels per map unit), on the screen. */
export function territoryBox(spot: MarkerSpot, aspect: number, scale: number): MarkerSize {
  return { height: 2 * spot.room * scale, width: 2 * aspect * spot.room * scale };
}

/** The richest level whose box fits the room (a territory's on-screen box) without crowding; 4 when none does. */
export function levelForBox(
  room: MarkerSize,
  sizes: DetailRequest["sizes"],
  viewport: DetailOptions["viewport"]
): DetailLevel {
  for (const level of [1, 2, 3] as const) if (fits(room, sizes[level], level, viewport)) return level;
  return 4;
}

function fits(
  room: MarkerSize,
  size: MarkerSize,
  level: 1 | 2 | 3,
  viewport: DetailOptions["viewport"],
  factor = 1
): boolean {
  const allowed = overrun[level] * factor;
  return (
    size.width <= room.width * allowed &&
    size.height <= room.height * allowed &&
    size.width <= viewport.width * widestShare
  );
}

function pad(rect: MapRect, by: number): MapRect {
  return { height: rect.height + 2 * by, width: rect.width + 2 * by, x: rect.x - by, y: rect.y - by };
}

/**
 * The label face as the map's stylesheet sets it: bold serif, in small capitals. The family list is
 * `--serif` in `styles/_base.scss`; keep the two the same.
 */
const labelFace = (labelPx: number): string =>
  `small-caps 700 ${labelPx}px "Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif`;

/** Room added to a name's measured width for its paper halo, in pixels. */
const labelHalo = 4;

/** The room a name takes: its width with the halo, and how far its line reaches above and below the baseline. */
export interface NameBox {
  readonly ascent: number;
  readonly descent: number;
  readonly width: number;
}

/** A name's box at a text size, measured in the browser; without a canvas, an estimate. */
export function nameBox(name: string, labelPx: number): NameBox {
  const size = measuredSize(name, labelFace(labelPx));
  return size === undefined
    ? { ascent: labelPx * 0.93, descent: labelPx * 0.37, width: Math.ceil(name.length * labelPx * 0.68) + labelHalo }
    : { ascent: size.ascent, descent: size.descent, width: Math.ceil(size.width) + labelHalo };
}

/** How wide a name prints, in pixels, at a text size. */
export function nameWidth(name: string, labelPx: number): number {
  return nameBox(name, labelPx).width;
}

/** The rectangle of a label on screen, in pixels from the map's origin. */
export function labelRect(label: LabelRequest, scale: number): MapRect {
  return {
    height: label.height,
    width: label.width,
    x: label.point.x * scale + label.offset.x,
    y: label.point.y * scale + label.offset.y
  };
}

/**
 * A box smaller than this share of the viewport's width needs no room of its own in its
 * territory: there is space on the screen for it beside its neighbours, and it stays near its
 * territory's anchor. On a phone that is never so, and the room test alone decides.
 */
export const looseShare = 0.06;

/** How far a marker may move from its territory's anchor to clear a name, in marker heights. */
const shiftHeights = 2;

type Level = 1 | 2 | 3;
interface Attempt {
  readonly level: Level;
  readonly shrunk: boolean;
  readonly size: MarkerSize;
}

/** The ways a marker may sit: on its anchor, then below, above, left and right of its own name. */
function positions(size: MarkerSize, anchor: MapPoint, name: MapRect | undefined): readonly MapPoint[] {
  if (name === undefined) return [anchor];
  const middle = { x: name.x + name.width / 2, y: name.y + name.height / 2 };
  const all: readonly MapPoint[] = [
    anchor,
    { x: middle.x, y: name.y + name.height + crowdGap + size.height / 2 },
    { x: middle.x, y: name.y - crowdGap - size.height / 2 },
    { x: name.x - crowdGap - size.width / 2, y: middle.y },
    { x: name.x + name.width + crowdGap + size.width / 2, y: middle.y }
  ];
  return all.filter(
    (point) =>
      Math.hypot(point.x - anchor.x, point.y - anchor.y) <= shiftHeights * size.height + (point === anchor ? 1 : 0)
  );
}

/**
 * Where a marker slides when a fixed obstacle covers it: to the right of the obstacle, then the
 * left, then below, then above, touching it. Sideways first, keeping the marker's own height.
 */
function besideObstacles(
  size: MarkerSize,
  at: readonly MapPoint[],
  obstacles: readonly MapRect[]
): readonly MapPoint[] {
  return at.flatMap((point) => {
    const rect: MapRect = { ...size, x: point.x - size.width / 2, y: point.y - size.height / 2 };
    return obstacles
      .filter((other) => intersects(rect, other))
      .flatMap((other): readonly MapPoint[] => [
        { x: other.x + other.width + size.width / 2, y: point.y },
        { x: other.x - size.width / 2, y: point.y },
        { x: point.x, y: other.y + other.height + size.height / 2 },
        { x: point.x, y: other.y - size.height / 2 }
      ]);
  });
}

/**
 * Every territory's level at this scale, and which names to hide. First the names meet each
 * other: in order of the selected place, the viewer's own, then the larger territory, a name that
 * would cover an earlier one is hidden. Then the markers, in order of importance: the viewer's own
 * forces, then the stronger force, then the larger territory. Each takes the richest level that
 * its territory has room for (level 1), or that the screen has room for (level 2, a box small
 * against the viewport) or that its territory has room for (levels 2 and 3), on the first free
 * spot: on its anchor, else below, above, left or right of its own name. A spot is free when it
 * clears the markers drawn and the names shown. Failing every level, a smallest pip; failing that,
 * the same again over the names (those it covers are hidden, but never the selected place's);
 * failing that, nothing. Battle icons (`obstacles`) are never covered: names under them are hidden
 * first, and a marker slides beside an icon at its richest level before taking a poorer one. Positions are in screen pixels from the map's origin, so panning never
 * changes a level; the boxes come back in map units.
 */
export function chooseDetail(requests: readonly DetailRequest[], scale: number, options: DetailOptions): DetailLayout {
  const rooms = new Map(
    requests.map((request) => [request.territoryId, territoryBox(request.spot, options.aspect, scale)])
  );
  const area = (request: DetailRequest): number => {
    const room = rooms.get(request.territoryId);
    return room === undefined ? 0 : room.width * room.height;
  };
  const labels = options.labels ?? [];
  const hiddenNames = new Set<TerritoryId>();
  const names = new Map<TerritoryId, MapRect>();
  const fixed = options.obstacles ?? [];
  const keep = (id: TerritoryId): boolean => id === options.selected || id === options.prompted;
  const named = [...labels].sort(
    (a, b) =>
      Number(keep(b.territoryId)) - Number(keep(a.territoryId)) || Number(b.own) - Number(a.own) || b.room - a.room
  );
  for (const label of named) {
    const rect = labelRect(label, scale);
    if (fixed.some((other) => intersects(rect, other))) hiddenNames.add(label.territoryId);
    else if (!keep(label.territoryId) && [...names.values()].some((other) => intersects(rect, other)))
      hiddenNames.add(label.territoryId);
    else names.set(label.territoryId, rect);
  }
  const drawn: MapRect[] = [];
  const chosen = new Map<TerritoryId, DetailPlacement>();
  const ordered = [...requests].sort(
    (a, b) =>
      Number(b.territoryId === options.prompted) - Number(a.territoryId === options.prompted) ||
      Number(b.own) - Number(a.own) ||
      b.strength - a.strength ||
      area(b) - area(a)
  );
  for (const request of ordered) {
    const room = rooms.get(request.territoryId) ?? { height: 0, width: 0 };
    const held = options.previous?.get(request.territoryId);
    const anchor = { x: request.spot.point.x * scale, y: request.spot.point.y * scale };
    const own = names.get(request.territoryId);
    const isPrompted = request.territoryId === options.prompted;
    const attempts: readonly Attempt[] = [
      ...([1, 2, 3] as const)
        .filter((level) => {
          const factor = held === undefined ? 1 : level < held ? 1 / hysteresis : hysteresis;
          // A small box needs no room in its territory where the screen has room for it.
          return (
            fits(room, request.sizes[level], level, options.viewport, factor) ||
            (level === 2 && request.sizes[2].width <= options.viewport.width * looseShare && request.spot.room > 0) ||
            // The prompted place always gets a box, however small its territory is.
            (level === 2 && isPrompted)
          );
        })
        .map((level): Attempt => ({ level, shrunk: false, size: request.sizes[level] })),
      { level: 3 as const, shrunk: true, size: request.minimum }
    ].filter((attempt) => !isPrompted || attempt.level < 3);
    const free = (rect: MapRect, avoid: readonly MapRect[]): boolean => {
      const padded = pad(rect, crowdGap);
      return (
        !drawn.some((other) => intersects(padded, other)) &&
        !avoid.some((other) => intersects(rect, other)) &&
        !fixed.some((other) => intersects(rect, other))
      );
    };
    const place = (avoid: readonly MapRect[]): { readonly attempt: Attempt; readonly rect: MapRect } | undefined => {
      for (const attempt of attempts) {
        const base = positions(attempt.size, anchor, own);
        for (const centre of [...base, ...besideObstacles(attempt.size, base, fixed)]) {
          const rect: MapRect = {
            ...attempt.size,
            x: centre.x - attempt.size.width / 2,
            y: centre.y - attempt.size.height / 2
          };
          if (free(rect, avoid)) return { attempt, rect };
        }
      }
      return undefined;
    };
    const selectedName = options.selected === undefined ? undefined : names.get(options.selected);
    const promptedName = options.prompted === undefined ? undefined : names.get(options.prompted);
    const kept = [selectedName, promptedName].flatMap((name) => name ?? []);
    const found =
      place([...names.values()]) ??
      place(kept) ??
      // The prompted place is never left without a box: over the names, if that is all the room there is.
      (isPrompted ? place([]) : undefined);
    if (found === undefined) {
      chosen.set(request.territoryId, {
        box: { height: 0, width: 0, ...request.spot.point },
        level: 4,
        territoryId: request.territoryId
      });
      continue;
    }
    const { attempt, rect } = found;
    drawn.push(rect);
    // The names it covers give way to it.
    for (const [id, name] of names)
      if (!keep(id) && intersects(rect, name)) {
        names.delete(id);
        hiddenNames.add(id);
      }
    chosen.set(request.territoryId, {
      box: { height: rect.height / scale, width: rect.width / scale, x: rect.x / scale, y: rect.y / scale },
      level: attempt.level,
      ...(attempt.shrunk ? { shrunk: true } : {}),
      territoryId: request.territoryId
    });
  }
  const hiddenOrnaments = hideOrnaments(options, scale, rooms, chosen, drawn, names);
  return {
    hiddenNames,
    hiddenOrnaments,
    placements: requests.flatMap((request) => chosen.get(request.territoryId) ?? [])
  };
}

/**
 * Capital stars and city dots, last in rank. One is kept while its territory is at level 2 or
 * richer (a level 3 or 4 territory is too small for clutter), and where it covers no visible
 * name, no drawn marker and no battle icon. A territory with forces has the level it was given;
 * one without has the level a marker of `plainSizes` would earn.
 */
function hideOrnaments(
  options: DetailOptions,
  scale: number,
  rooms: ReadonlyMap<TerritoryId, MarkerSize>,
  chosen: ReadonlyMap<TerritoryId, DetailPlacement>,
  drawn: readonly MapRect[],
  names: ReadonlyMap<TerritoryId, MapRect>
): ReadonlySet<string> {
  const hidden = new Set<string>();
  const fixed = options.obstacles ?? [];
  const covered = [...names.values(), ...drawn, ...fixed];
  for (const ornament of options.ornaments ?? []) {
    const placement = chosen.get(ornament.territoryId);
    const room =
      rooms.get(ornament.territoryId) ??
      territoryBox(
        options.spots?.get(ornament.territoryId) ?? { point: ornament.point, room: 0 },
        options.aspect,
        scale
      );
    const level =
      placement === undefined
        ? options.plainSizes === undefined
          ? 4
          : levelForBox(room, options.plainSizes, options.viewport)
        : placement.level;
    const rect: MapRect = {
      height: ornament.height,
      width: ornament.width,
      x: ornament.point.x * scale - ornament.width / 2,
      y: ornament.point.y * scale + (ornament.dy ?? 0) - ornament.height / 2
    };
    if (level > 2 || covered.some((other) => intersects(rect, other))) hidden.add(ornament.id);
  }
  return hidden;
}

/** The names of the territories, as the pure layout places them (`chooseDetail`): where each hangs and the box it takes. */
export function nameRequests(
  { map, scenario }: ScenarioPackage,
  fit: MapFit,
  game: GameState,
  level: SemanticLevel,
  labelPx: number,
  viewer: FactionId | undefined
): readonly LabelRequest[] {
  return [...map.territories].flatMap(([territoryId, entry]): LabelRequest[] => {
    if (entry.label.tier === "detail" && level === "overview") return [];
    const { ascent, descent, width } = nameBox(territoryName(scenario, territoryId), labelPx);
    const control = game.control[territoryId];
    return [
      {
        height: ascent + descent,
        offset: { x: -width / 2, y: -ascent },
        own: viewer !== undefined && control?.kind === "controlled" && control.factionId === viewer,
        point: entry.label,
        room: fit.territories.get(territoryId)?.spot.room ?? 0,
        territoryId,
        width
      }
    ];
  });
}

/** The most layouts `settleDetail` works out before it takes the last. */
const settlePasses = 8;

/**
 * The layout once its levels hold. Each layout leans toward the levels it is given (`previous`),
 * so it can differ from the layout those levels came from; this lays out again from its own levels
 * until they stop changing, starting from the levels last drawn.
 */
export function settleDetail(
  choose: (previous: ReadonlyMap<TerritoryId, DetailLevel>) => DetailLayout,
  drawn: ReadonlyMap<TerritoryId, DetailLevel>
): DetailLayout {
  let previous = drawn;
  let layout = choose(previous);
  for (let pass = 1; pass < settlePasses; pass += 1) {
    const levels = levelsOf(layout);
    if (sameLevels(levels, previous)) break;
    previous = levels;
    layout = choose(previous);
  }
  return layout;
}

/** Each territory's level in a layout. */
export const levelsOf = (layout: DetailLayout): ReadonlyMap<TerritoryId, DetailLevel> =>
  new Map(layout.placements.map((placement) => [placement.territoryId, placement.level]));

const sameLevels = (a: ReadonlyMap<TerritoryId, DetailLevel>, b: ReadonlyMap<TerritoryId, DetailLevel>): boolean =>
  a.size === b.size && [...a].every(([id, level]) => b.get(id) === level);
