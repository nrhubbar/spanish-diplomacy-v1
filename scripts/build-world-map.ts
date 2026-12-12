// Builds the world-1938 map package from vendored geographic sources, offline:
//   - assets/maps/world-regions.svg and world-sub-territories.svg (drawn from the same arcs),
//   - the relief layers (one overview, and the detail layer in tiles),
//   - map.json and sub-territory-topology.json in the scenario package.
// The geometry is a TopoJSON file whose arcs are shared between neighbours, so every border is one
// line and adjacency is exact. Its longitudes are in the map's frame (see `frameLongitude`). Run with
// `node scripts/build-world-map.ts`; `--package-only` skips the relief. Afterwards run
// `npm run maps:checksums`.
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { edgeIndex } from "./map/edgeIndex.ts";
import * as config from "./map/world-1938.ts";
import type { LonLat, Rect } from "./map/world-1938.ts";
import { territories } from "./map/world-1938-areas.ts";
import {
  containsPoint,
  distanceToEdges,
  item,
  pathData,
  type Point,
  poleOfInaccessibility,
  polygonRings,
  relativePath,
  ringArea
} from "./map/geometry.ts";
import { asciiJson, hslaColor, roundPoint } from "./map/package.ts";
import { ownGrid, type SeaZoneSource, traceZones } from "./map/seaZones.ts";
import { webMercatorPixel } from "./map/projection.ts";
import {
  blur,
  colorRamp,
  type Color,
  createGrid,
  distanceField,
  type Grid,
  hillshade,
  sampleBicubic,
  smoothstep
} from "./map/raster.ts";

const root = new URL("../", import.meta.url);
const { project, frameProjection } = config;

interface Manifest {
  readonly elevation: { readonly zoom: number; readonly firstColumn: number; readonly firstRow: number };
  readonly sha256: Readonly<Record<string, string>>;
}
const manifest = JSON.parse(await readFile(new URL(config.sources.manifest, root), "utf8")) as Manifest;

async function readVerified(file: string): Promise<Buffer> {
  const bytes = await readFile(new URL(file, root));
  if (createHash("sha256").update(bytes).digest("hex") !== manifest.sha256[file])
    throw new Error(`${file} does not match ${config.sources.manifest}.`);
  return bytes;
}
const readJson = async (file: string): Promise<unknown> =>
  JSON.parse((await readVerified(file)).toString("utf8")) as unknown;

// ---------------------------------------------------------------------------------------------
// Geometry

interface Topology {
  readonly arcs: readonly (readonly LonLat[])[];
  readonly objects: Readonly<Record<string, { readonly geometries: readonly Shape[] }>>;
  readonly transform: { readonly scale: LonLat; readonly translate: LonLat };
}
interface Shape {
  readonly arcs?: unknown;
  readonly properties: { readonly sub: string };
  readonly type: string;
}

const subAreas = territories.flatMap((territory) =>
  territory.subs.map((sub) => ({ ...sub, territoryId: territory.id }))
);
const enclaves = new Set(territories.filter((territory) => territory.enclave === true).map(({ id }) => id));
const topology = (await readJson(config.sources.geometry)) as Topology;
const { scale, translate } = topology.transform;
const arcs = topology.arcs.map((arc) => {
  let x = 0;
  let y = 0;
  return arc.map(([dx, dy]) => {
    x += dx;
    y += dy;
    return frameProjection.forward(x * scale[0] + translate[0], y * scale[1] + translate[1]);
  });
});
const arcPoints = (index: number): readonly Point[] =>
  index >= 0 ? item(arcs, index) : [...item(arcs, ~index)].reverse();
const lengthOf = (line: readonly Point[]): number =>
  line
    .slice(1)
    .reduce((sum, point, index) => sum + Math.hypot(point.x - item(line, index).x, point.y - item(line, index).y), 0);

function shapeArcs(shape: Shape): number[][] {
  if (shape.arcs === undefined) return [];
  if (shape.type === "Polygon") return shape.arcs as number[][];
  if (shape.type === "MultiPolygon") return (shape.arcs as number[][][]).flat();
  throw new Error(`Unsupported shape ${shape.type}`);
}

function chain(indices: readonly number[]): Point[][] {
  const key = (point: Point): string => `${point.x.toFixed(6)},${point.y.toFixed(6)}`;
  const starts = new Map<string, number[]>();
  for (const index of indices) {
    const start = key(item(arcPoints(index), 0));
    starts.set(start, [...(starts.get(start) ?? []), index]);
  }
  const rings: Point[][] = [];
  const used = new Set<number>();
  for (const first of indices) {
    if (used.has(first)) continue;
    const ring: Point[] = [];
    let current: number | undefined = first;
    while (current !== undefined) {
      used.add(current);
      const points = arcPoints(current);
      ring.push(...points.slice(0, -1));
      current = (starts.get(key(item(points, points.length - 1))) ?? []).find((candidate) => !used.has(candidate));
    }
    rings.push(ring);
  }
  return rings;
}

const shapes = new Map(
  Object.values(topology.objects)
    .flatMap((object) => object.geometries)
    .map((shape) => [shape.properties.sub, shape])
);
const neutralShape = shapes.get("_neutral");
const neutralArcs = new Set(
  (neutralShape === undefined ? [] : shapeArcs(neutralShape).flat()).map((i) => (i >= 0 ? i : ~i))
);
const neutralRings = neutralShape === undefined ? [] : chain(shapeArcs(neutralShape).flat());

interface Part {
  readonly arcs: readonly number[];
  readonly capital: Point;
  readonly id: string;
  readonly label: Point;
  readonly name: string;
  readonly rings: readonly Point[][];
  readonly territoryId: string;
}

const bySize = (rings: readonly Point[][]): Point[][] =>
  [...rings].sort((left, right) => Math.abs(ringArea(right)) - Math.abs(ringArea(left)));

function inside(rings: readonly Point[][], wanted: Point, fallback: Point): Point {
  const fits = (point: Point): boolean => containsPoint(rings, point) && distanceToEdges(rings, point) >= 4;
  for (let radius = 0; radius <= 300; radius += 6) {
    for (let step = 0; step < Math.max(1, radius); step += 1) {
      const angle = (2 * Math.PI * step) / Math.max(1, radius);
      const point = { x: wanted.x + radius * Math.cos(angle), y: wanted.y + radius * Math.sin(angle) };
      if (fits(point)) return point;
    }
  }
  return fallback;
}

const hexagon = (centre: Point, radius: number): Point[] =>
  Array.from({ length: 6 }, (_, side) => ({
    x: centre.x + radius * Math.cos((Math.PI * side) / 3),
    y: centre.y + radius * Math.sin((Math.PI * side) / 3)
  }));

const parts = subAreas.map((area): Part => {
  const shape = shapes.get(area.id);
  const town = project([area.lon, area.lat]);
  const indices = shape === undefined || enclaves.has(area.territoryId) ? [] : shapeArcs(shape).flat();
  const rings =
    indices.length === 0
      ? [hexagon(town, 12)]
      : shapeArcs(shape as Shape).map((ring) => ring.flatMap((index) => arcPoints(index).slice(0, -1)));
  const ordered = bySize(rings);
  const label = indices.length === 0 ? town : poleOfInaccessibility(ordered, 4);
  return {
    arcs: indices,
    capital: indices.length === 0 ? town : inside(rings, town, label),
    id: area.id,
    label,
    name: area.name,
    rings,
    territoryId: area.territoryId
  };
});
const partOf = new Map(parts.map((part) => [part.id, part]));
const requirePart = (id: string): Part => {
  const part = partOf.get(id);
  if (part === undefined) throw new Error(`Unknown sub-territory ${id}`);
  return part;
};

const territoryRings = new Map(
  territories.map(({ id }) => {
    const own = parts.filter((part) => part.territoryId === id);
    const all = own.flatMap((part) => part.arcs);
    const present = new Set(all);
    const outline = all.filter((index) => !present.has(~index));
    return [
      id,
      outline.length === 0 ? own.flatMap((part) => part.rings.map((ring) => [...ring])) : chain(outline)
    ] as const;
  })
);
const ringsOf = (territoryId: string): Point[][] => [...(territoryRings.get(territoryId) ?? [])];

// ---------------------------------------------------------------------------------------------
// Topology: land borders, coasts, and sea zones

const minimumBorder = 15;
const pairKey = (a: string, b: string): string => [a, b].sort().join("|");
const ownersOf = new Map<number, string[]>();
for (const part of parts) {
  for (const index of part.arcs) {
    const arc = index >= 0 ? index : ~index;
    ownersOf.set(arc, [...(ownersOf.get(arc) ?? []), part.id]);
  }
}
const borderKm = new Map<string, number>();
/** Points on each sub-territory's coast: the arcs it shares with nobody (not even neutral land). */
const coastPoints = new Map<string, Point[]>();
const edgeOfMap = (point: Point): boolean =>
  point.y < frameProjection.forward(0, 75.9).y || point.y > frameProjection.forward(0, -49.9).y;
for (const [arc, owners] of ownersOf) {
  const [a, b] = [...new Set(owners)];
  if (a !== undefined && b !== undefined)
    borderKm.set(pairKey(a, b), (borderKm.get(pairKey(a, b)) ?? 0) + lengthOf(item(arcs, arc)));
  else if (a !== undefined && !neutralArcs.has(arc)) {
    const points = item(arcs, arc).filter((point) => !edgeOfMap(point));
    coastPoints.set(a, [...(coastPoints.get(a) ?? []), ...points]);
  }
}
for (const part of parts) if (part.arcs.length === 0) coastPoints.set(part.id, [part.capital]);
const coastal = new Set([...coastPoints.entries()].filter(([, points]) => points.length > 0).map(([id]) => id));

const order = new Map(parts.map((part, index) => [part.id, index]));
const inOrder = (a: string, b: string): [string, string] =>
  (order.get(a) ?? 0) <= (order.get(b) ?? 0) ? [a, b] : [b, a];
const landBorders = [...borderKm]
  .filter(([, km]) => km >= minimumBorder)
  .map(([key, km]) => {
    const [a = "", b = ""] = key.split("|");
    return { between: inOrder(a, b), km };
  });
const landPairs = new Set(landBorders.map(({ between: [a, b] }) => pairKey(a, b)));

/** Great-circle kilometres between two map points. */
function greatCircle(a: Point, b: Point): number {
  const p = frameProjection.inverse(a.x, a.y);
  const q = frameProjection.inverse(b.x, b.y);
  const toRad = Math.PI / 180;
  const h =
    Math.sin(((q.latitude - p.latitude) * toRad) / 2) ** 2 +
    Math.cos(p.latitude * toRad) *
      Math.cos(q.latitude * toRad) *
      Math.sin(((q.longitude - p.longitude) * toRad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}
const allLand = edgeIndex([...parts.flatMap((part) => part.rings), ...neutralRings]);
/** The nearest pair of coast points of two sub-territories, sampled. */
function closestCoasts(a: string, b: string): { readonly from: Point; readonly km: number; readonly to: Point } {
  const sample = (points: readonly Point[]): readonly Point[] => {
    const step = Math.max(1, Math.floor(points.length / 400));
    return points.filter((_, index) => index % step === 0);
  };
  let best = { from: requirePart(a).capital, km: Infinity, to: requirePart(b).capital };
  for (const p of sample(coastPoints.get(a) ?? [])) {
    for (const q of sample(coastPoints.get(b) ?? [])) {
      const flat = Math.hypot(p.x - q.x, p.y - q.y);
      if (flat > 1260 && flat > best.km * 3) continue; // a quick skip of far pairs, in projected km
      const km = greatCircle(p, q);
      if (km < best.km) best = { from: p, km, to: q };
    }
  }
  return best;
}

interface Connection {
  readonly between: readonly [string, string];
  readonly entry: readonly [string, string];
  readonly km: number;
  readonly kind: "land" | "sea";
}
/** A sea connection: a coastal territory and a zone (by the sub-territory whose port is used), or two zones. */
interface SeaConnection {
  readonly between: readonly [string, string];
  readonly coast?: string;
  readonly kind: "sea";
}
const landConnections = new Map<string, Connection>();
for (const {
  between: [a, b],
  km
} of landBorders) {
  const from = requirePart(a).territoryId;
  const to = requirePart(b).territoryId;
  if (from === to) continue;
  const key = pairKey(from, to);
  const known = landConnections.get(key);
  if (known === undefined || km > known.km)
    landConnections.set(key, { between: [from, to], entry: [a, b], km, kind: "land" });
}

// Sea zones: hand-drawn polygons (scripts/sources/sea-zones-1938.json), clipped against every bit of
// land the map draws, as in 1805. They replace sea lanes: a coastal sub-territory with a port touches
// the zones beside its coast, and the zones touch each other where their water meets.
const seaZoneSource = JSON.parse(await readFile(new URL(config.sources.seaZones, root), "utf8")) as {
  zones: (SeaZoneSource & { readonly weatherZone: string })[];
};
const wrapWidth = frameProjection.forward(180, 0).x - frameProjection.forward(-180, 0).x;
for (const zone of seaZoneSource.zones) {
  const xs = zone.polygon.map((position) => project(position).x);
  if (Math.max(...xs) - Math.min(...xs) > wrapWidth / 2)
    throw new Error(`Sea zone ${zone.id} crosses the map's cut at 141 W.`);
}
// Lakes count as land here, so no zone takes in Ladoga or Lake Nicaragua.
const lakeIndex = edgeIndex(
  (
    (await readJson(config.sources.lakes)) as { features: { geometry: Parameters<typeof polygonRings>[0] }[] }
  ).features.flatMap(({ geometry }) =>
    polygonRings(geometry).map((ring) => ring.map(([longitude, latitude]) => project([longitude ?? 0, latitude ?? 0])))
  )
);
const zoneTrace = {
  bounds: config.viewBox,
  cell: config.seaZoneGrid.cell,
  isLand: (point: Point): boolean => allLand.contains(point) || lakeIndex.contains(point),
  minimumArea: config.seaZoneGrid.minimumArea,
  project,
  tolerance: config.seaZoneGrid.tolerance,
  zones: seaZoneSource.zones
};
const { edges: seaZoneEdges, zones: seaZones } = traceZones(zoneTrace);
const grid = ownGrid(zoneTrace);
const zoneIdAt = (index: number): string => item(seaZoneSource.zones, index).id;
const ownerOfCell = (column: number, row: number): number =>
  column < 0 || row < 0 || column >= grid.columns || row >= grid.rows
    ? -1
    : (grid.owner[row * grid.columns + column] ?? -1);
const cellOf = (point: Point): { readonly column: number; readonly row: number } => ({
  column: Math.floor((point.x - config.viewBox.x) / config.seaZoneGrid.cell),
  row: Math.floor((point.y - config.viewBox.y) / config.seaZoneGrid.cell)
});

// Zone to zone: water cells of two zones side by side, across the cut at 141 W too, and the straits
// the grid is too coarse to see.
const zonePairs = new Map<string, readonly [string, string]>();
const addZonePair = (a: string, b: string): void => {
  if (a !== b) zonePairs.set(pairKey(a, b), [a, b].sort() as [string, string]);
};
/** Cell sides two zones share; a pair meets only past `seaZoneGrid.minimumBorder` of them, so a strip of land a cell wide parts them. */
const sharedSides = new Map<string, number>();
const countSide = (a: string, b: string): void => {
  if (a !== b) sharedSides.set(pairKey(a, b), (sharedSides.get(pairKey(a, b)) ?? 0) + 1);
};
for (let row = 0; row < grid.rows; row += 1) {
  for (let column = 0; column < grid.columns; column += 1) {
    const own = ownerOfCell(column, row);
    if (own < 0) continue;
    for (const other of [ownerOfCell(column + 1, row), ownerOfCell(column, row + 1)])
      if (other >= 0 && other !== own) countSide(zoneIdAt(own), zoneIdAt(other));
  }
}
for (const [key, sides] of sharedSides) {
  const [a = "", b = ""] = key.split("|");
  if (sides >= config.seaZoneGrid.minimumBorder) addZonePair(a, b);
}
const westEdge = cellOf({ x: frameProjection.forward(-180, 0).x, y: 0 }).column;
const eastEdge = cellOf({ x: frameProjection.forward(180, 0).x, y: 0 }).column;
const edgeOwner = (from: number, step: number, row: number): number => {
  for (let column = from, tries = 0; tries < 4; column += step, tries += 1) {
    const own = ownerOfCell(column, row);
    if (own >= 0) return own;
  }
  return -1;
};
for (let row = 0; row < grid.rows; row += 1) {
  const west = edgeOwner(westEdge, 1, row);
  const east = edgeOwner(eastEdge, -1, row);
  if (west >= 0 && east >= 0) addZonePair(zoneIdAt(west), zoneIdAt(east));
}
for (const [a, b] of config.seaZoneStraits) addZonePair(a, b);

// Coast to zone: each port sub-territory's coast touches the zones whose water lies within a few
// cells of it; each territory meets a zone once, by the sub-territory with the best port there.
const portLevel = new Map(subAreas.map((area) => [area.id, area.port ?? 1]));
const excludedCoasts = new Set(config.seaZoneCoastExclusions.map(([territory, zone]) => `${territory}|${zone}`));
const touches = new Map<string, { readonly sub: string; readonly cells: number; readonly port: number }>();
for (const part of parts) {
  const port = portLevel.get(part.id) ?? 0;
  if (!coastal.has(part.id) || port <= 0) continue;
  const reach = part.arcs.length === 0 ? config.seaZoneGrid.enclaveReach : config.seaZoneGrid.coastReach;
  const counts = new Map<number, number>();
  for (const point of coastPoints.get(part.id) ?? []) {
    const { column, row } = cellOf(point);
    const near = new Set<number>();
    for (let dy = -reach; dy <= reach; dy += 1)
      for (let dx = -reach; dx <= reach; dx += 1) {
        const own = ownerOfCell(column + dx, row + dy);
        if (own >= 0) near.add(own);
      }
    for (const own of near) counts.set(own, (counts.get(own) ?? 0) + 1);
  }
  for (const [own, cells] of counts) {
    if (excludedCoasts.has(`${part.territoryId}|${zoneIdAt(own)}`)) continue;
    const key = `${part.territoryId}|${zoneIdAt(own)}`;
    const known = touches.get(key);
    if (known === undefined || port > known.port || (port === known.port && cells > known.cells))
      touches.set(key, { cells, port, sub: part.id });
  }
}
const seaConnections = [
  ...[...touches].map(([key, { sub }]): SeaConnection => {
    const [territoryId = "", zoneId = ""] = key.split("|");
    return { between: [territoryId, zoneId], coast: sub, kind: "sea" };
  }),
  ...[...zonePairs.values()].map((between): SeaConnection => ({ between, kind: "sea" }))
];
// A territory whose sub-territories have no land path between them is joined by its nearest coasts.
const seaLinks: { between: [string, string]; km: number }[] = [];
for (const { id } of territories) {
  const own = parts.filter((part) => part.territoryId === id).map((part) => part.id);
  const groups: string[][] = [];
  for (const sub of own) {
    const joined = groups.filter((group) => group.some((other) => landPairs.has(pairKey(sub, other))));
    const merged = [sub, ...joined.flat()];
    for (const group of joined) groups.splice(groups.indexOf(group), 1);
    groups.push(merged);
  }
  while (groups.length > 1) {
    const [head, ...rest] = groups;
    let best: { a: string; b: string; km: number; group: string[] } | undefined;
    for (const group of rest) {
      for (const a of (head ?? []).filter((sub) => coastal.has(sub))) {
        for (const b of group.filter((sub) => coastal.has(sub))) {
          const km = closestCoasts(a, b).km;
          if (best === undefined || km < best.km) best = { a, b, km, group };
        }
      }
    }
    if (best === undefined) throw new Error(`The sub-territories of ${id} cannot be joined by sea.`);
    seaLinks.push({ between: inOrder(best.a, best.b), km: best.km });
    groups.splice(groups.indexOf(best.group), 1);
    groups[0] = [...(head ?? []), ...best.group];
  }
}

const borders = [
  ...landBorders.map((border) => ({ ...border, sea: false })),
  ...seaLinks.map((link) => ({ ...link, sea: true }))
].sort(
  (left, right) =>
    (order.get(left.between[0]) ?? 0) - (order.get(right.between[0]) ?? 0) ||
    (order.get(left.between[1]) ?? 0) - (order.get(right.between[1]) ?? 0)
);
const connections = [...landConnections.values()];
const km = (value: number): number => Math.round(value * 10) / 10;

const reached = new Set([territories[0]?.id ?? ""]);
for (let grown = true; grown;) {
  grown = false;
  for (const { between } of [...connections, ...seaConnections])
    if (reached.has(between[0]) !== reached.has(between[1])) {
      reached.add(between[0]).add(between[1]);
      grown = true;
    }
}
const islands = territories.filter(({ id }) => !reached.has(id)).map(({ id }) => id);
if (islands.length > 0) throw new Error(`Territories not connected to the rest: ${islands.join(", ")}`);

const cities = subAreas.filter((area) => area.city !== undefined);
await writeFile(
  new URL(config.topologyDocument, root),
  asciiJson({
    $comment: "Generated by scripts/build-world-map.ts from the sub-territory geometry; do not edit.",
    subTerritories: parts.map((part) => ({ id: part.id, territoryId: part.territoryId, name: part.name })),
    subTerritoryBorders: borders.map((border) => border.between),
    connections: [
      ...connections.map(({ between, entry, kind }) => ({ between, kind, entry })),
      ...seaConnections.map(({ between, coast, kind }) => ({
        between,
        kind,
        ...(coast === undefined ? {} : { coast })
      }))
    ],
    coastal: parts.filter((part) => coastal.has(part.id)).map((part) => part.id),
    cities: Object.fromEntries(cities.map(({ id }) => [id, id])),
    measurements: {
      borderKm: borders.map((border) => ({
        between: border.between,
        km: km(border.km),
        ...(border.sea ? { sea: true } : {})
      })),
      connectionKm: connections.map((connection) => ({ entry: connection.entry, km: km(connection.km) }))
    }
  })
);
console.log(
  `${String(territories.length)} territories, ${String(parts.length)} sub-territories, ${String(borders.length)} borders, ${String(landConnections.size)} land connections, ${String(seaZones.length)} sea zones, ${String(touches.size)} coasts on them and ${String(zonePairs.size)} zone borders`
);

// ---------------------------------------------------------------------------------------------
// Rivers, labels and map.json

interface LineFeature {
  readonly geometry: { readonly coordinates: unknown; readonly type: string };
  readonly properties: { readonly name: string };
}
const riverFeatures = ((await readJson(config.sources.rivers)) as { features: LineFeature[] }).features;
const lakeFeatures = (
  (await readJson(config.sources.lakes)) as { features: { geometry: { coordinates: unknown; type: string } }[] }
).features;
const landIndex = edgeIndex(parts.flatMap((part) => part.rings));

function simplifyLine(line: readonly Point[], tolerance: number): Point[] {
  const first = line[0];
  const last = line[line.length - 1];
  if (first === undefined || last === undefined || line.length < 3) return [...line];
  let furthest = 0;
  let far = 0;
  const dx = last.x - first.x;
  const dy = last.y - first.y;
  const length = Math.hypot(dx, dy);
  line.forEach((point, index) => {
    const off =
      length === 0
        ? Math.hypot(point.x - first.x, point.y - first.y)
        : Math.abs((point.x - first.x) * dy - (point.y - first.y) * dx) / length;
    if (off > far) {
      far = off;
      furthest = index;
    }
  });
  if (far <= tolerance) return [first, last];
  return [
    ...simplifyLine(line.slice(0, furthest + 1), tolerance).slice(0, -1),
    ...simplifyLine(line.slice(furthest), tolerance)
  ];
}

/** The stretches of a line on playable land, broken where it jumps across the map's cut. */
function onLand(line: readonly Point[]): Point[][] {
  const runs: Point[][] = [];
  let run: Point[] = [];
  for (const point of line) {
    const previous = run[run.length - 1];
    const jump = previous !== undefined && Math.abs(point.x - previous.x) > 5000;
    if (landIndex.contains(point) && !jump) run.push(point);
    else {
      if (run.length > 1) runs.push(run);
      run = landIndex.contains(point) ? [point] : [];
    }
  }
  if (run.length > 1) runs.push(run);
  return runs;
}

const rivers = Object.entries(config.rivers).flatMap(([id, river]) => {
  const lines = riverFeatures
    .filter((feature) => river.source.includes(feature.properties.name))
    .flatMap(({ geometry }) =>
      (geometry.type === "LineString" ? [geometry.coordinates as LonLat[]] : (geometry.coordinates as LonLat[][])).map(
        (line) => line.map(project)
      )
    );
  const runs = lines
    .flatMap(onLand)
    .map((run) => simplifyLine(run, 4))
    .filter((run) => lengthOf(run) > 60);
  if (runs.length === 0) return [];
  return [{ id, name: river.name, rank: river.rank, path: runs.map((run) => relativePath(run, 1, true)).join("") }];
});

const territoryEntries = Object.fromEntries(
  territories.map(({ id, subs }) => {
    if (enclaves.has(id)) {
      const centre = roundPoint(requirePart(item(subs, 0).id).capital);
      return [
        id,
        {
          unitAnchor: centre,
          label: {
            ...roundPoint({ x: centre.x + config.enclave.labelOffset.x, y: centre.y + config.enclave.labelOffset.y }),
            tier: "detail"
          },
          shape: { "@type": "circle", "@data": { ...centre, r: config.enclave.radius } }
        }
      ];
    }
    const rings = bySize(ringsOf(id));
    const area = rings.reduce((sum, ring) => sum + Math.abs(ringArea(ring)), 0);
    const anchor = poleOfInaccessibility(rings, 4);
    const lift = Math.min(260, Math.max(50, Math.sqrt(area) * 0.18));
    return [
      id,
      {
        unitAnchor: roundPoint(anchor),
        label: { ...roundPoint({ x: anchor.x, y: anchor.y - lift }), tier: area > 900000 ? "overview" : "detail" }
      }
    ];
  })
);

const regionId = (territoryId: string): string => `region-${territoryId}`;
const drawn = territories.filter(({ id }) => !enclaves.has(id));
const viewBoxText = [config.viewBox.x, config.viewBox.y, config.viewBox.width, config.viewBox.height].join(" ");
const svg = (id: string, paths: readonly string[]): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBoxText}">\n<g id="${id}">${paths.join("")}</g>\n</svg>\n`;
const path = (id: string, rings: readonly Point[][]): string =>
  `<path id="${id}" d="${pathData(rings, 1)}" fill-rule="evenodd"/>`;
await writeFile(
  new URL(config.outputs.geometry, root),
  svg(
    "map-group",
    drawn.map(({ id }) => path(regionId(id), ringsOf(id)))
  )
);
await writeFile(
  new URL(config.outputs.subTerritories, root),
  svg(
    "sub-territories",
    parts.map((part) => path(part.id, part.rings))
  )
);

await writeFile(
  new URL(config.outputs.seaZones, root),
  svg("sea-zones", [
    ...seaZones.map((zone) => path(`zone-${zone.id}`, zone.rings)),
    `<path id="sea-zone-borders" d="${seaZoneEdges.map((edge) => relativePath(edge, 1, true)).join("")}" fill="none"/>`
  ])
);
const seaZoneEntries = Object.fromEntries(
  seaZones.map((zone) => [
    zone.id,
    {
      unitAnchor: roundPoint(zone.anchor),
      label: { ...roundPoint({ x: zone.anchor.x, y: zone.anchor.y - config.seaZoneGrid.labelLift }), tier: "detail" }
    }
  ])
);
/** A water name the zones already print is left to them. */
const zoneNames = new Set(seaZoneSource.zones.map((zone) => zone.name));

const mapUrl = new URL(config.mapDocument, root);
const defaultSymbols: Record<string, string> = {
  "infantry-corps": "assets/icons/nato/infantry.svg",
  "garrison-division": "assets/icons/nato/militia.svg",
  "colonial-brigade": "assets/icons/nato/colonial.svg",
  "mountain-corps": "assets/icons/nato/security.svg",
  "artillery-corps": "assets/icons/nato/artillery.svg",
  "cavalry-corps": "assets/icons/nato/cavalry.svg",
  "armoured-corps": "assets/icons/nato/armor.svg",
  "motor-transport": "assets/icons/nato/transport.svg",
  "anti-aircraft": "assets/icons/nato/air-defence.svg",
  "fighter-wing": "assets/icons/nato/fighter.svg",
  "bomber-wing": "assets/icons/nato/bomber.svg",
  "recon-wing": "assets/icons/nato/recon-aircraft.svg",
  general: "assets/icons/nato/headquarters.svg"
};
let unitSymbols = defaultSymbols;
try {
  unitSymbols = (JSON.parse(await readFile(mapUrl, "utf8")) as { unitSymbols: Record<string, string> }).unitSymbols;
} catch {
  // first build: the defaults above
}
const vcCities = new Set(subAreas.filter((area) => area.vc === true).map(({ id }) => id));
const background = hslaColor(config.art.background);
const detailTiles = Array.from({ length: config.terrain.detail.rows }, (_, row) =>
  Array.from({ length: config.terrain.detail.columns }, (_, column) => {
    const width = config.viewBox.width / config.terrain.detail.columns;
    const height = config.viewBox.height / config.terrain.detail.rows;
    return {
      column,
      row,
      bounds: { x: config.viewBox.x + column * width, y: config.viewBox.y + row * height, width, height } satisfies Rect
    };
  })
).flat();
await writeFile(
  mapUrl,
  asciiJson({
    $schema: "../map.schema.json",
    specVersion: 2,
    id: "world-1938",
    viewBox: config.viewBox,
    focus: config.focus,
    // One full turn of longitude in map units (the view box is padded past the cut on both sides).
    wrapWidth: Number((frameProjection.forward(180, 0).x - frameProjection.forward(-180, 0).x).toFixed(3)),
    background,
    geometry: { svg: config.outputs.geometry, stripSelectors: [] },
    terrain: {
      layers: [
        { image: config.outputs.overview, bounds: config.terrain.overview.bounds },
        ...detailTiles.map(({ bounds, column, row }) => ({ image: config.outputs.detail(column, row), bounds }))
      ]
    },
    regions: Object.fromEntries(drawn.map(({ id }) => [regionId(id), { territoryId: id }])),
    territories: territoryEntries,
    subTerritories: {
      svg: config.outputs.subTerritories,
      entries: Object.fromEntries(
        parts.map((part) => [
          part.id,
          { territoryId: part.territoryId, label: roundPoint(part.label), capital: roundPoint(part.capital) }
        ])
      )
    },
    seaZones: { svg: config.outputs.seaZones, entries: seaZoneEntries },
    cities: Object.fromEntries(
      cities.map(({ id }) => [
        id,
        { ...roundPoint(requirePart(id).capital), tier: vcCities.has(id) ? "overview" : "detail" }
      ])
    ),
    contextLabels: config.contextLabels.map(({ at, text }) => ({ text, ...roundPoint(project(at)) })),
    rivers,
    waterLabels: config.waterLabels
      .filter(({ text }) => !zoneNames.has(text))
      .map(({ at, text, tier }) => {
        if (at.length === 1) return { text, tier, ...roundPoint(project(item(at, 0))) };
        const [from, to] = [item(at, 0), item(at, 1)];
        const span = (((to[0] - from[0] + 540) % 360) - 180) / 12;
        const curve = Array.from({ length: 13 }, (_, step): LonLat => [
          from[0] + span * step,
          from[1] + ((to[1] - from[1]) * step) / 12
        ]).map(project);
        return { text, tier, paths: [relativePath(curve, 1, true)] };
      }),
    unitSymbols,
    attribution: config.attribution
  })
);
console.log(`wrote ${config.mapDocument}: ${String(rivers.length)} rivers, ${String(cities.length)} cities`);
if (process.argv.includes("--package-only")) process.exit(0);

// ---------------------------------------------------------------------------------------------
// Relief

interface Raster {
  readonly bounds: Rect;
  readonly height: number;
  readonly texelsPerUnit: number;
  readonly width: number;
}
const rasterFor = (bounds: Rect, texelsPerUnit: number): Raster => {
  const width = bounds.width * texelsPerUnit;
  const height = bounds.height * texelsPerUnit;
  if (Math.abs(width - Math.round(width)) > 1e-6 || Math.abs(height - Math.round(height)) > 1e-6)
    throw new Error("Rasters must be a whole number of texels.");
  if (width > 4096 || height > 4096) throw new Error("A relief layer may not pass 4096 texels a side.");
  return { bounds, height: Math.round(height), texelsPerUnit, width: Math.round(width) };
};

const { data: elevationBytes, info } = await sharp(await readVerified(config.sources.elevation), {
  limitInputPixels: false
})
  .toColourspace("grey16")
  .raw({ depth: "ushort" })
  .toBuffer({ resolveWithObject: true });
const elevationValues = new Uint16Array(elevationBytes.buffer, elevationBytes.byteOffset, elevationBytes.length / 2);
const elevation = createGrid(info.width, info.height);
elevationValues.forEach((value, index) => {
  elevation.data[index] = value - 12000;
});

function sampleElevation({ bounds, height, texelsPerUnit, width }: Raster): Grid {
  const grid = createGrid(width, height);
  const { zoom } = manifest.elevation;
  const worldPixels = 256 * 2 ** zoom;
  for (let row = 0; row < height; row += 1) {
    for (let column = 0; column < width; column += 1) {
      const { latitude, longitude } = frameProjection.inverse(
        bounds.x + (column + 0.5) / texelsPerUnit,
        bounds.y + (row + 0.5) / texelsPerUnit
      );
      const pixel = webMercatorPixel(config.realLongitude(longitude), Math.max(-84, Math.min(84, latitude)), zoom);
      const x = (((pixel.x - 0.5) % worldPixels) + worldPixels) % worldPixels;
      grid.data[row * width + column] = sampleBicubic(elevation, Math.min(worldPixels - 2, x), pixel.y - 0.5);
    }
  }
  return grid;
}

async function coverage({ bounds, height, width }: Raster, paths: readonly string[]): Promise<Float32Array> {
  const document = `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="${String(height)}" viewBox="${[bounds.x, bounds.y, bounds.width, bounds.height].join(" ")}"><rect x="${String(bounds.x)}" y="${String(bounds.y)}" width="${String(bounds.width)}" height="${String(bounds.height)}" fill="#000"/>${paths.map((d) => `<path d="${d}" fill="#fff" fill-rule="evenodd"/>`).join("")}</svg>`;
  const { data } = await sharp(Buffer.from(document), { density: 72, limitInputPixels: false, unlimited: true })
    .extractChannel(0)
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (data.length !== width * height) throw new Error("Unexpected mask size");
  return Float32Array.from(data, (value) => value / 255);
}

const lights = [
  { altitude: 40, azimuth: 315, weight: 0.55 },
  { altitude: 45, azimuth: 270, weight: 0.17 },
  { altitude: 45, azimuth: 0, weight: 0.17 },
  { altitude: 55, azimuth: 225, weight: 0.11 }
] as const;
const mix = (a: Color, b: Color, t: number): Color => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t
];
const playablePaths = parts.map((part) => pathData(part.rings, 1));
const neutralPaths = [pathData(neutralRings, 1)];
const lakePaths = lakeFeatures.map(({ geometry }) =>
  pathData(
    polygonRings(geometry).map((ring) => {
      const points = ring.map(([longitude, latitude]) => project([longitude, latitude]));
      const reference = points[0]?.x ?? 0;
      return points.map((point) =>
        Math.abs(point.x - reference) > 20000
          ? { ...point, x: point.x - Math.sign(point.x - reference) * config.viewBox.width }
          : point
      );
    }),
    1
  )
);

async function bake(raster: Raster): Promise<Uint8Array> {
  const { height, texelsPerUnit, width } = raster;
  const cellMetres = 1000 / texelsPerUnit;
  const surface = sampleElevation(raster);
  const playable = await coverage(raster, playablePaths);
  const neutral = await coverage(raster, neutralPaths);
  const lakes = await coverage(raster, lakePaths);
  const land = playable.map((value, index) => Math.min(1, value + (neutral[index] ?? 0)));
  const landHeight = createGrid(width, height);
  const seaDepth = createGrid(width, height);
  land.forEach((value, index) => {
    const metres = surface.data[index] ?? 0;
    landHeight.data[index] = value >= 0.5 ? Math.max(0, metres) : 0;
    seaDepth.data[index] = Math.min(0, metres);
  });
  const { relief } = config.art;
  const fine = hillshade(landHeight, cellMetres, relief.exaggeration, lights);
  const broad = hillshade(
    blur(landHeight, relief.broadRadius * texelsPerUnit),
    cellMetres,
    relief.broadExaggeration,
    lights
  );
  const seaShade = hillshade(blur(seaDepth, 12 * texelsPerUnit), cellMetres, 10, lights);
  const surroundings = blur(landHeight, 40 * texelsPerUnit);
  const shoreDistance = distanceField(width, height, (index) => (land[index] ?? 0) >= 0.5);
  const flat = Math.cos(Math.PI / 4);
  const pixels = new Uint8Array(width * height * 3);
  for (let index = 0; index < land.length; index += 1) {
    const metres = landHeight.data[index] ?? 0;
    const light =
      ((fine[index] ?? flat) * (1 - relief.broadWeight) + (broad[index] ?? flat) * relief.broadWeight) / flat;
    const ridge = Math.max(-1, Math.min(1, (metres - (surroundings.data[index] ?? 0)) / 500));
    const tint = colorRamp(config.art.land, metres);
    const lit = Math.max(
      relief.darkest,
      Math.min(relief.brightest, relief.ambient + (1 - relief.ambient) * light + relief.ridge * ridge)
    );
    const landColor: Color = [tint[0] * lit, tint[1] * lit, tint[2] * lit];
    const gray = 0.3 * landColor[0] + 0.59 * landColor[1] + 0.11 * landColor[2];
    const { lift, saturation, tint: cool, tone } = config.art.neutral;
    const neutralColor = mix(
      [gray * tone * cool[0] + lift, gray * tone * cool[1] + lift, gray * tone * cool[2] + lift],
      landColor,
      saturation
    );
    const p = playable[index] ?? 0;
    const n = Math.min(neutral[index] ?? 0, 1 - p);
    const shaded = mix(
      p + n > 0 ? mix(neutralColor, landColor, p / (p + n)) : landColor,
      config.art.lake,
      (lakes[index] ?? 0) * 0.9
    );
    const seaTint = colorRamp(config.art.sea, seaDepth.data[index] ?? 0);
    const seaLight = 1 - config.art.seaRelief + config.art.seaRelief * ((seaShade[index] ?? flat) / flat);
    const shore = 1 - smoothstep(0, config.art.shoreGlow.width * texelsPerUnit, shoreDistance[index] ?? Infinity);
    const seaColor = mix(
      [seaTint[0] * seaLight, seaTint[1] * seaLight, seaTint[2] * seaLight],
      config.art.shoreGlow.color,
      config.art.shoreGlow.strength * shore
    );
    const color = mix(seaColor, shaded, land[index] ?? 0);
    color.forEach((channel, offset) => {
      pixels[index * 3 + offset] = Math.round(Math.max(0, Math.min(255, channel)));
    });
  }
  return pixels;
}

const webp = { effort: 6, quality: config.art.webpQuality, smartSubsample: true } as const;
const overviewRaster = rasterFor(config.terrain.overview.bounds, config.terrain.overview.texelsPerUnit);
await sharp(await bake(overviewRaster), {
  raw: { channels: 3, height: overviewRaster.height, width: overviewRaster.width }
})
  .webp(webp)
  .toFile(new URL(config.outputs.overview, root).pathname);
console.log(`wrote ${config.outputs.overview}`);

// Detail tiles abut exactly; only the map's outer edges fade into the overview.
for (const { bounds, column, row } of detailTiles) {
  const raster = rasterFor(bounds, config.terrain.detail.texelsPerUnit);
  const detail = await bake(raster);
  const feathered = new Uint8Array(raster.width * raster.height * 4);
  const feather = config.terrain.detail.feather * raster.texelsPerUnit;
  for (let y = 0; y < raster.height; y += 1) {
    for (let x = 0; x < raster.width; x += 1) {
      const index = y * raster.width + x;
      const edges = [
        column === 0 ? x : Infinity,
        row === 0 ? y : Infinity,
        column === config.terrain.detail.columns - 1 ? raster.width - 1 - x : Infinity,
        row === config.terrain.detail.rows - 1 ? raster.height - 1 - y : Infinity
      ];
      feathered.set(detail.subarray(index * 3, index * 3 + 3), index * 4);
      feathered[index * 4 + 3] = Math.round(255 * smoothstep(0, feather, Math.min(...edges) + 0.5));
    }
  }
  await sharp(feathered, { raw: { channels: 4, height: raster.height, width: raster.width } })
    .webp({ ...webp, alphaQuality: 100 })
    .toFile(new URL(config.outputs.detail(column, row), root).pathname);
  console.log(`wrote ${config.outputs.detail(column, row)}`);
}
