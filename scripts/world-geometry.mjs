// Rebuilds scripts/sources/naturalearth/world-1938.topo.json: the modern Natural Earth provinces,
// merged into the sub-territories of scripts/map/world-1938-areas.ts, as shared-edge TopoJSON. Run
// it only when those areas change, then run `node scripts/build-world-map.ts`.
//   node scripts/world-geometry.mjs <ne_10m_admin_1_states_provinces.geojson> <mapshaper binary> <work folder>
// It needs mapshaper (https://github.com/mbloch/mapshaper), which is not a project dependency.
//
// The map is cut at 141 degrees west (the Alaska-Yukon border), so the Americas sit at its west edge
// and Alaska, Hawaii and the Pacific islands at its east edge, beside Asia. The TopoJSON stores
// longitudes in that frame: frame longitude = real longitude - 39, wrapped into [-180, 180), so the
// cut is at +-180 and mapshaper sees ordinary geographic coordinates. `frameLongitude` in
// scripts/map/world-1938.ts is the same function.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { territories } from "./map/world-1938-areas.ts";

const [source, mapshaper, work] = process.argv.slice(2);
if (source === undefined || mapshaper === undefined || work === undefined) {
  console.error("usage: node scripts/world-geometry.mjs <admin-1 geojson> <mapshaper> <work folder>");
  process.exit(2);
}
const output = "scripts/sources/naturalearth/world-1938.topo.json";
const manifestFile = "scripts/sources/world-manifest.json";
const cut = -141;
const shift = 39;
const frame = (longitude) => ((((longitude - shift + 180) % 360) + 360) % 360) - 180;
/** The frame longitude of a vertex on one side of the cut: the cut itself is +180 in the west's pieces. */
const frameOn = (side, longitude) => (side === "west" && frame(longitude) === -180 ? 180 : frame(longitude));

mkdirSync(work, { recursive: true });
const file = (name) => join(work, name);
const write = (name, features) => writeFileSync(file(name), JSON.stringify({ type: "FeatureCollection", features }));
const read = (name) => JSON.parse(readFileSync(file(name), "utf8")).features;
const run = (...args) => execFileSync(mapshaper, args, { maxBuffer: 1 << 29, stdio: ["ignore", "pipe", "pipe"] });
const polygons = (geometry) => (geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates);

const provinces = JSON.parse(readFileSync(source, "utf8")).features.filter(
  (feature) => feature.geometry !== null && feature.properties.adm0_a3 !== "ATA"
);
const subs = territories.flatMap((territory) =>
  territory.subs.map((sub) => ({ ...sub, pool: [...(territory.pool ?? []), ...(sub.pool ?? [])] }))
);

// Every province's sub-territory.
const problems = [];
const exact = new Map();
const byCountry = new Map();
const splits = new Map();
for (const sub of subs) {
  for (const entry of sub.pool) {
    const match = /^(~?)([A-Z]{3})(?::(.*))?$/.exec(entry);
    if (match === null) {
      problems.push(`${sub.id}: bad pool entry ${entry}`);
      continue;
    }
    const [, shared, country, list] = match;
    if (shared === "~") {
      const [name, at] = list.split(" @ ");
      const seed = at === undefined ? [sub.lat, sub.lon] : at.split(", ").map(Number);
      const key = `${country}:${name}`;
      splits.set(key, [...(splits.get(key) ?? []), { seed, sub: sub.id }]);
      continue;
    }
    if (list === undefined) {
      byCountry.set(country, [...(byCountry.get(country) ?? []), sub]);
      continue;
    }
    for (const name of list.split(", ")) {
      const key = `${country}:${name}`;
      if (!provinces.some((feature) => feature.properties.adm0_a3 === country && feature.properties.name === name))
        problems.push(`${sub.id}: no province ${key}`);
      if (exact.has(key) && exact.get(key) !== sub.id)
        problems.push(`${key} is named by ${exact.get(key)} and ${sub.id}`);
      exact.set(key, sub.id);
    }
  }
}
for (const key of splits.keys()) {
  const [country, name] = key.split(":");
  if (!provinces.some((feature) => feature.properties.adm0_a3 === country && feature.properties.name === name))
    problems.push(`no province ${key} to split`);
}
if (problems.length > 0) throw new Error(problems.join("\n"));

const distance = (lat1, lon1, lat2, lon2) => {
  const dlon = (((lon1 - lon2 + 540) % 360) - 180) * Math.cos((((lat1 + lat2) / 2) * Math.PI) / 180);
  return Math.hypot(lat1 - lat2, dlon);
};
/** The farthest a province may lie from the chief town that takes it, in degrees. */
const reach = 22;
const assigned = [];
const dropped = [];
const toSplit = new Map();
for (const feature of provinces) {
  const { adm0_a3: country, name, latitude, longitude } = feature.properties;
  const key = `${country}:${name}`;
  if (splits.has(key)) {
    toSplit.set(key, [...(toSplit.get(key) ?? []), feature]);
    continue;
  }
  let sub = exact.get(key);
  if (sub === undefined) {
    const candidates = byCountry.get(country) ?? [];
    let best;
    for (const candidate of candidates) {
      const far = distance(latitude, longitude, candidate.lat, candidate.lon);
      if (far <= reach && (best === undefined || far < best.far)) best = { far, id: candidate.id };
    }
    sub = best?.id;
  }
  if (sub === undefined && byCountry.has(country)) dropped.push(key);
  assigned.push({ geometry: feature.geometry, properties: { sub: sub ?? "_neutral" }, type: "Feature" });
}
if (dropped.length > 0)
  console.log(
    `provinces of countries in play left as scenery (beyond ${String(reach)} degrees): ${dropped.join(", ")}`
  );

/** The part of a convex polygon nearer to `a` than to `b`. */
function nearer(polygon, a, b) {
  const middle = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const side = (point) => (point[0] - middle[0]) * (b[0] - a[0]) + (point[1] - middle[1]) * (b[1] - a[1]);
  return polygon.flatMap((point, index) => {
    const next = polygon[(index + 1) % polygon.length];
    const [from, to] = [side(point), side(next)];
    const kept = from <= 0 ? [point] : [];
    if (from * to >= 0) return kept;
    const t = from / (from - to);
    return [...kept, [point[0] + (next[0] - point[0]) * t, point[1] + (next[1] - point[1]) * t]];
  });
}
const hash = (text) => {
  let value = 2166136261;
  for (const character of text) value = Math.imul(value ^ character.charCodeAt(0), 16777619);
  return (value >>> 0) / 4294967296;
};
const round = (point) => point.map((value) => Math.round(value * 1e6) / 1e6);
/** Midpoints that bend a straight line, the same way every time and from either end. */
function bend(a, b, depth, key) {
  if (depth === 0) return [];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const offset = (hash(key) - 0.5) * 0.22 * length;
  const middle = [
    (a[0] + b[0]) / 2 - ((b[1] - a[1]) / length) * offset,
    (a[1] + b[1]) / 2 + ((b[0] - a[0]) / length) * offset
  ];
  return [...bend(a, middle, depth - 1, `${key}l`), middle, ...bend(middle, b, depth - 1, `${key}r`)];
}

for (const [key, shared] of toSplit) {
  const seeds = splits.get(key);
  const points = shared.flatMap((feature) => polygons(feature.geometry).flatMap((polygon) => polygon[0]));
  const middleLatitude = (Math.min(...points.map((p) => p[1])) + Math.max(...points.map((p) => p[1]))) / 2;
  const squeeze = Math.cos((middleLatitude * Math.PI) / 180);
  const xs = points.map((point) => point[0] * squeeze);
  const ys = points.map((point) => point[1]);
  const [west, east, south, north] = [
    Math.min(...xs) - 1,
    Math.max(...xs) + 1,
    Math.min(...ys) - 1,
    Math.max(...ys) + 1
  ];
  const placed = seeds.map(({ seed, sub }) => ({ at: [seed[1] * squeeze, seed[0]], sub }));
  const onFrame = (a, b) =>
    (Math.abs(a[0] - b[0]) < 1e-5 && (Math.abs(a[0] - west) < 1e-4 || Math.abs(a[0] - east) < 1e-4)) ||
    (Math.abs(a[1] - b[1]) < 1e-5 && (Math.abs(a[1] - south) < 1e-4 || Math.abs(a[1] - north) < 1e-4));
  const cells = placed.map((own) => {
    const start = [
      [west, south],
      [east, south],
      [east, north],
      [west, north]
    ];
    const cell = placed
      .filter((other) => other !== own)
      .reduce((polygon, other) => nearer(polygon, own.at, other.at), start)
      .map(round);
    const ring = cell.flatMap((a, index) => {
      const b = cell[(index + 1) % cell.length];
      if (onFrame(a, b)) return [a];
      const forward = a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
      const [from, to] = forward ? [a, b] : [b, a];
      const middles = bend(from, to, 5, `${String(from)}|${String(to)}`).map(round);
      return [a, ...(forward ? middles : middles.reverse())];
    });
    return {
      geometry: { coordinates: [[...ring, ring[0]].map(([x, y]) => [x / squeeze, y])], type: "Polygon" },
      properties: { sub: own.sub },
      type: "Feature"
    };
  });
  write(
    "state.json",
    shared.map(({ geometry }) => ({ geometry, properties: { keep: 1 }, type: "Feature" }))
  );
  write("cells.json", cells);
  run(
    "-i",
    file("state.json"),
    file("cells.json"),
    "combine-files",
    "-union",
    "target=state,cells",
    "name=parts",
    "-filter",
    "keep==1 && sub!=null",
    "target=parts",
    "-dissolve",
    "sub",
    "-o",
    file("parts.json"),
    "target=parts",
    "format=geojson"
  );
  assigned.push(...read("parts.json"));
}

// Into the map's frame. A polygon that crosses the cut is clipped by mapshaper; a sub-territory left
// with land on both sides keeps its larger side, and the other becomes scenery (the Alaska panhandle).
const area = (ring) =>
  Math.abs(
    ring.reduce((sum, [x, y], index) => {
      const [nx, ny] = ring[(index + 1) % ring.length];
      return sum + (x * ny - nx * y);
    }, 0)
  ) / 2;
const framed = [];
const crossing = [];
for (const feature of assigned) {
  for (const polygon of polygons(feature.geometry)) {
    const longitudes = polygon[0].map(([x]) => x);
    if (Math.min(...longitudes) < cut && Math.max(...longitudes) > cut)
      crossing.push({
        geometry: { coordinates: polygon, type: "Polygon" },
        properties: feature.properties,
        type: "Feature"
      });
    else {
      const side = Math.max(...longitudes) <= cut ? "west" : "east";
      framed.push({
        geometry: { coordinates: polygon.map((ring) => ring.map(([x, y]) => [frameOn(side, x), y])), type: "Polygon" },
        properties: { ...feature.properties },
        side,
        type: "Feature"
      });
    }
  }
}
if (crossing.length > 0) {
  write("crossing.json", crossing);
  run(
    "-i",
    file("crossing.json"),
    "-clip",
    `bbox=-180,-90,${String(cut)},90`,
    "-o",
    file("west.json"),
    "format=geojson"
  );
  run(
    "-i",
    file("crossing.json"),
    "-erase",
    `bbox=-180,-90,${String(cut)},90`,
    "-o",
    file("east.json"),
    "format=geojson"
  );
  for (const [name, side] of [
    ["west.json", "west"],
    ["east.json", "east"]
  ]) {
    for (const feature of read(name).filter(({ geometry }) => geometry !== null)) {
      for (const polygon of polygons(feature.geometry))
        framed.push({
          geometry: {
            coordinates: polygon.map((ring) => ring.map(([x, y]) => [frameOn(side, x), y])),
            type: "Polygon"
          },
          properties: { ...feature.properties },
          side,
          type: "Feature"
        });
    }
  }
}
const sides = new Map();
for (const feature of framed) {
  const { sub } = feature.properties;
  if (sub === "_neutral") continue;
  const entry = sides.get(sub) ?? { east: 0, west: 0 };
  entry[feature.side] += area(feature.geometry.coordinates[0]);
  sides.set(sub, entry);
}
for (const feature of framed) {
  const entry = sides.get(feature.properties.sub);
  if (entry === undefined) continue;
  const keep = entry.west >= entry.east ? "west" : "east";
  if (feature.side !== keep) feature.properties.sub = "_neutral";
}
write(
  "all.json",
  framed.map(({ geometry, properties }) => ({ geometry, properties, type: "Feature" }))
);
run(
  "-i",
  file("all.json"),
  "-clip",
  "bbox=-180,-50,180,76",
  "-snap",
  "interval=0.0004",
  "-dissolve2",
  "sub",
  "-filter-slivers",
  "min-area=10km2",
  "-o",
  file("clean.json"),
  "format=geojson"
);
run(
  "-i",
  file("clean.json"),
  "-filter-islands",
  "min-area=600km2",
  "-simplify",
  "weighted",
  "interval=3500",
  "keep-shapes",
  "-o",
  file("world.json"),
  "format=topojson",
  "quantization=400000"
);
const bytes = readFileSync(file("world.json"));
writeFileSync(output, bytes);
let manifest = { sha256: {} };
try {
  manifest = JSON.parse(readFileSync(manifestFile, "utf8"));
} catch {
  // first run
}
manifest.sha256[output] = createHash("sha256").update(bytes).digest("hex");
writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);
const named = new Set(read("clean.json").map((feature) => feature.properties.sub));
const missing = subs.filter((sub) => !named.has(sub.id)).map((sub) => sub.id);
console.log(
  `wrote ${output} (${String((bytes.length / 1e6).toFixed(2))} MB); no geometry: ${missing.join(", ") || "none"}`
);
