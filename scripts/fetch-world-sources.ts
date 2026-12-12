// Downloads and vendors the elevation, river and lake sources that `scripts/build-world-map.ts`
// reads for the world-1938 map. It uses the network; run it deliberately
// (`node scripts/fetch-world-sources.ts`) and review the resulting changes under scripts/sources/.
//
// Elevation: AWS Terrain Tiles, "terrarium" PNG encoding, every tile of zoom 4 (the whole world),
// decoded to whole metres and joined into one 16-bit grayscale TIFF (value = metres + 12000).
// Rivers and lakes: Natural Earth 1:10m (public domain), cut to the rivers the map names and the larger
// lakes, with coordinates rounded to 0.001 degree.
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { rivers, sources } from "./map/world-1938.ts";

const root = new URL("../", import.meta.url);
const terrariumRoot = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium";
const naturalEarthRoot =
  "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/f1890d9f152c896d250a77557a5751a93d494776/geojson";
const zoom = 4;
const sha256 = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");

async function download(url: string): Promise<Buffer> {
  for (let attempt = 1; ; attempt += 1) {
    const response = await fetch(url);
    if (response.ok) return Buffer.from(await response.arrayBuffer());
    if (attempt === 4) throw new Error(`${url}: HTTP ${String(response.status)}`);
  }
}

async function fetchElevation(): Promise<Record<string, unknown>> {
  const tiles = 2 ** zoom;
  const width = tiles * 256;
  const mosaic = new Uint16Array(width * width);
  const queue = Array.from(
    { length: tiles * tiles },
    (_, index) => [index % tiles, Math.floor(index / tiles)] as const
  );
  const worker = async (): Promise<void> => {
    for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
      const [column, row] = next;
      const url = `${terrariumRoot}/${String(zoom)}/${String(column)}/${String(row)}.png`;
      const { data, info } = await sharp(await download(url))
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      if (info.width !== 256 || info.height !== 256 || info.channels !== 3)
        throw new Error(`${url}: unexpected tile shape`);
      for (let y = 0; y < 256; y += 1) {
        for (let x = 0; x < 256; x += 1) {
          const offset = (y * 256 + x) * 3;
          const metres = (data[offset] ?? 0) * 256 + (data[offset + 1] ?? 0) + (data[offset + 2] ?? 0) / 256 - 32768;
          mosaic[(row * 256 + y) * width + column * 256 + x] = Math.min(65535, Math.max(1, Math.round(metres) + 12000));
        }
      }
    }
  };
  await Promise.all(Array.from({ length: 16 }, worker));
  const tiff = await sharp(mosaic, { raw: { channels: 1, height: width, width } })
    .toColourspace("grey16")
    .tiff({ compression: "deflate", predictor: "horizontal" })
    .toBuffer();
  await writeFile(new URL(sources.elevation, root), tiff);
  console.log(`${sources.elevation}: ${(tiff.length / 1e6).toFixed(1)} MB`);
  return { zoom, firstColumn: 0, firstRow: 0, encoding: "16-bit grayscale; value = whole metres + 12000" };
}

interface Feature {
  readonly geometry: { readonly coordinates: unknown; readonly type: string } | null;
  readonly properties: Record<string, unknown>;
}
const roundDeep = (value: unknown): unknown =>
  typeof value === "number" ? Math.round(value * 1000) / 1000 : Array.isArray(value) ? value.map(roundDeep) : value;

async function fetchLines(): Promise<void> {
  const wanted = new Set(Object.values(rivers).flatMap((river) => river.source));
  const riverData = JSON.parse(
    (await download(`${naturalEarthRoot}/ne_10m_rivers_lake_centerlines.geojson`)).toString("utf8")
  ) as { features: Feature[] };
  const riverFeatures = riverData.features
    .filter((feature) => feature.geometry !== null && wanted.has(String(feature.properties["name"])))
    .map((feature) => ({
      type: "Feature",
      properties: { name: feature.properties["name"] },
      geometry: { type: feature.geometry?.type, coordinates: roundDeep(feature.geometry?.coordinates) }
    }));
  await writeFile(
    new URL(sources.rivers, root),
    JSON.stringify({ type: "FeatureCollection", features: riverFeatures })
  );
  const lakeData = JSON.parse((await download(`${naturalEarthRoot}/ne_10m_lakes.geojson`)).toString("utf8")) as {
    features: Feature[];
  };
  const lakeFeatures = lakeData.features
    .filter((feature) => feature.geometry !== null && Number(feature.properties["scalerank"]) <= 3)
    .map((feature) => ({
      type: "Feature",
      properties: { name: feature.properties["name"] },
      geometry: { type: feature.geometry?.type, coordinates: roundDeep(feature.geometry?.coordinates) }
    }));
  await writeFile(new URL(sources.lakes, root), JSON.stringify({ type: "FeatureCollection", features: lakeFeatures }));
  console.log(`${String(riverFeatures.length)} river lines, ${String(lakeFeatures.length)} lakes`);
}

const elevation = await fetchElevation();
await fetchLines();
const manifestUrl = new URL(sources.manifest, root);
const manifest = JSON.parse(await readFile(manifestUrl, "utf8")) as { sha256: Record<string, string> };
for (const file of [sources.elevation, sources.rivers, sources.lakes])
  manifest.sha256[file] = sha256(await readFile(new URL(file, root)));
await writeFile(
  manifestUrl,
  `${JSON.stringify(
    {
      retrieved: "2026-12-11",
      sources: {
        naturalEarth: "https://github.com/nvkelso/natural-earth-vector (10m admin-1, rivers, lakes; public domain)",
        elevation: `${terrariumRoot}/${String(zoom)}/{x}/{y}.png`
      },
      elevation,
      sha256: manifest.sha256
    },
    null,
    2
  )}\n`
);
