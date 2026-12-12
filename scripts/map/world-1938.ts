// Source data for the `world-1938` map package: projection, frame, art direction, water, and the sea
// zones' grid. The territories and sub-territories (names, chief towns, provinces) are in
// `world-1938-areas.ts`. `scripts/build-world-map.ts` reads both.

import type { Projection } from "./projection.ts";

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export type LonLat = readonly [number, number];
type Rgb = readonly [number, number, number];

/**
 * The map is cut at 141 degrees west, the Alaska-Yukon border: the Americas sit at the west edge and
 * Alaska, Hawaii and the Pacific islands at the east edge, beside Asia. A frame longitude is the real
 * longitude less 39, wrapped into [-180, 180), so the cut is at +-180. The geometry TopoJSON is stored
 * in frame longitudes (`scripts/world-geometry.mjs`).
 */
export const frameShift = 39;
export function frameLongitude(longitude: number): number {
  return ((((longitude - frameShift + 180) % 360) + 360) % 360) - 180;
}
export function realLongitude(frame: number): number {
  return ((((frame + frameShift + 180) % 360) + 360) % 360) - 180;
}

const radius = 6371.0088;
const degree = Math.PI / 180;

/** Miller cylindrical (Snyder, Map Projections: A Working Manual, eq. 11-1, 11-2) in frame longitudes. Kilometres; y grows south. */
export const frameProjection: Projection = {
  forward: (frame, latitude) => ({
    x: radius * frame * degree,
    y: -radius * 1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * latitude * degree))
  }),
  inverse: (x, y) => ({
    latitude: (2.5 * Math.atan(Math.exp(-y / (1.25 * radius))) - (5 * Math.PI) / 8) / degree,
    longitude: x / radius / degree
  })
};

/** Real longitude and latitude to map units. */
export const project = ([longitude, latitude]: LonLat): { readonly x: number; readonly y: number } =>
  frameProjection.forward(frameLongitude(longitude), latitude);

/** From the cut at 141 W round to it again, 76 N to 50 S. */
export const viewBox: Rect = { x: -20100, y: -10800, width: 40200, height: 17000 };

/** Framed when a game starts: the North Atlantic to the Urals, Norway to the Sahara. */
export const focus: Rect = { x: -7700, y: -9400, width: 11200, height: 7200 };

/** Relief: one coarse world layer, then a detail layer cut in tiles (each side under 4096 texels). */
export const terrain = {
  overview: { bounds: { x: -20100, y: -10800, width: 40200, height: 17000 } satisfies Rect, texelsPerUnit: 0.1 },
  detail: { columns: 3, rows: 2, texelsPerUnit: 0.25, feather: 120 }
} as const;

/** The vendored inputs, and what the build checks them against. */
export const sources = {
  elevation: "scripts/sources/dem/terrarium-world-z4.tif",
  geometry: "scripts/sources/naturalearth/world-1938.topo.json",
  lakes: "scripts/sources/naturalearth/world-lakes.geojson",
  manifest: "scripts/sources/world-manifest.json",
  rivers: "scripts/sources/naturalearth/world-rivers.geojson",
  seaZones: "scripts/sources/sea-zones-1938.json"
} as const;

export const scenarioPackage = "src/scenarios/world-war-1938/";
export const mapDocument = `${scenarioPackage}map.json`;
export const topologyDocument = `${scenarioPackage}sub-territory-topology.json`;

export const outputs = {
  detail: (column: number, row: number): string =>
    `assets/maps/world-relief-detail-${String(row)}-${String(column)}.webp`,
  geometry: "assets/maps/world-regions.svg",
  overview: "assets/maps/world-relief-overview.webp",
  seaZones: "assets/maps/world-sea-zones.svg",
  subTerritories: "assets/maps/world-sub-territories.svg"
} as const;

/** Places too small for the simplified geometry, drawn as a circle of this radius (km). */
export const enclave = { radius: 45, labelOffset: { x: 0, y: 110 } } as const;

/**
 * The sea zones' grid, in kilometres: a cell, the smallest ring kept (km²) and the outline's
 * tolerance; how many cells from a coast (or from an island drawn as a circle) a zone's water may
 * lie and still touch it; and how far above its anchor a zone's name sits.
 */
export const seaZoneGrid = {
  cell: 30,
  minimumArea: 3600,
  tolerance: 20,
  coastReach: 2,
  enclaveReach: 3,
  minimumBorder: 3,
  labelLift: 140
} as const;

/**
 * Coasts kept off a zone, so a territory does not join two seas across land that no ship could
 * cross: Aquitaine (Biscay and the Gulf of Lion), Palestine (Haifa and the Gulf of Aqaba), the
 * Anatolian provinces (the Straits are Istanbul's alone), and Finnish Lapland (the Baltic and
 * Petsamo).
 */
export const seaZoneCoastExclusions: readonly (readonly [string, string])[] = [
  ["aquitaine", "sea-western-mediterranean"],
  ["palestine", "sea-red-sea"],
  ["central-anatolia", "sea-eastern-mediterranean"],
  ["western-anatolia", "sea-black-sea"],
  ["finnish-lapland", "sea-barents-sea"]
];

/**
 * Zones that meet through a strait narrower than the grid sees (or where open water meets at a
 * corner). The Bosporus is not one: Istanbul's ground touches the Black Sea and the Aegean, so a
 * ship passes the Straits by putting into its port, as in 1805; Suez, Panama and Kiel likewise.
 */
export const seaZoneStraits: readonly (readonly [string, string])[] = [
  ["sea-eastern-atlantic", "sea-western-mediterranean"], // Gibraltar
  ["sea-english-channel", "sea-north-sea"], // Dover
  ["sea-arabian-sea", "sea-red-sea"], // Bab-el-Mandeb
  ["sea-eastern-indian-ocean", "sea-java-sea"], // Sunda
  ["sea-bay-of-bengal", "sea-java-sea"], // Malacca and Singapore
  ["sea-arabian-sea", "sea-eastern-indian-ocean"], // south of the Maldives
  ["sea-eastern-pacific", "sea-south-atlantic"] // Cape Horn, below the map's edge
];

export const contextLabels: readonly { readonly text: string; readonly at: LonLat }[] = [
  { text: "Portugal", at: [-8.0, 39.6] },
  { text: "Ireland", at: [-8.0, 53.2] },
  { text: "Switzerland", at: [8.2, 46.8] },
  { text: "Denmark", at: [9.2, 56.0] },
  { text: "Iceland", at: [-18.6, 64.9] },
  { text: "Greenland", at: [-42.0, 72.0] },
  { text: "Arabia", at: [45.0, 23.5] },
  { text: "Afghanistan", at: [66.0, 33.8] },
  { text: "Tibet", at: [88.0, 32.0] },
  { text: "Nepal", at: [84.0, 28.3] },
  { text: "Mexico", at: [-102.0, 23.5] },
  { text: "Brazil", at: [-51.0, -10.0] },
  { text: "Argentina", at: [-65.0, -35.0] },
  { text: "Colombia", at: [-73.5, 4.0] },
  { text: "Peru", at: [-75.0, -10.0] },
  { text: "Angola", at: [17.5, -12.5] },
  { text: "Mozambique", at: [37.0, -16.0] },
  { text: "Liberia", at: [-9.4, 6.4] },
  { text: "Yemen", at: [47.5, 16.0] },
  { text: "Northern Canada", at: [-110.0, 66.0] }
];

/** Straight names at a point; a name with two points follows the line between them. */
export const waterLabels: readonly {
  readonly text: string;
  readonly tier: "overview" | "operational" | "detail";
  readonly at: readonly LonLat[];
}[] = [
  {
    text: "Atlantic Ocean",
    tier: "overview",
    at: [
      [-45, 38],
      [-30, 30]
    ]
  },
  {
    text: "South Atlantic",
    tier: "overview",
    at: [
      [-25, -15],
      [-5, -25]
    ]
  },
  {
    text: "Pacific Ocean",
    tier: "overview",
    at: [
      [165, 32],
      [-170, 36]
    ]
  },
  {
    text: "South Pacific",
    tier: "overview",
    at: [
      [-160, -15],
      [-135, -22]
    ]
  },
  {
    text: "Indian Ocean",
    tier: "overview",
    at: [
      [65, -10],
      [90, -15]
    ]
  },
  {
    text: "Arctic Ocean",
    tier: "overview",
    at: [
      [60, 74.5],
      [100, 75]
    ]
  },
  {
    text: "Mediterranean Sea",
    tier: "overview",
    at: [
      [15, 34.6],
      [24, 34.2]
    ]
  },
  { text: "North Sea", tier: "operational", at: [[2.5, 56.2]] },
  { text: "Baltic Sea", tier: "operational", at: [[19.4, 56.8]] },
  { text: "Black Sea", tier: "operational", at: [[34, 43.2]] },
  { text: "Caspian Sea", tier: "operational", at: [[50.8, 42.2]] },
  { text: "Red Sea", tier: "operational", at: [[38.2, 20.5]] },
  { text: "Arabian Sea", tier: "operational", at: [[64, 15]] },
  { text: "Bay of Bengal", tier: "operational", at: [[88, 15]] },
  { text: "South China Sea", tier: "operational", at: [[113, 14]] },
  { text: "East China Sea", tier: "operational", at: [[125, 29]] },
  { text: "Sea of Japan", tier: "operational", at: [[134.5, 40]] },
  { text: "Sea of Okhotsk", tier: "operational", at: [[149, 54]] },
  { text: "Philippine Sea", tier: "operational", at: [[132, 18]] },
  { text: "Coral Sea", tier: "operational", at: [[155, -15]] },
  { text: "Tasman Sea", tier: "operational", at: [[160, -38]] },
  { text: "Java Sea", tier: "detail", at: [[111, -5]] },
  { text: "Gulf of Mexico", tier: "operational", at: [[-90, 25]] },
  { text: "Caribbean Sea", tier: "operational", at: [[-75, 15]] },
  { text: "Hudson Bay", tier: "operational", at: [[-85.5, 59]] },
  { text: "Norwegian Sea", tier: "operational", at: [[2, 67]] },
  { text: "Barents Sea", tier: "operational", at: [[40, 72.5]] },
  { text: "Bay of Biscay", tier: "detail", at: [[-4.6, 45.3]] },
  { text: "Persian Gulf", tier: "detail", at: [[51, 27]] }
];

/** Rivers drawn, by their Natural Earth names. `main` rivers show at every zoom. */
export const rivers: Readonly<
  Record<string, { readonly name: string; readonly rank: "main" | "tributary"; readonly source: readonly string[] }>
> = {
  danube: { name: "Danube", rank: "main", source: ["Danube", "Donau"] },
  rhine: { name: "Rhine", rank: "main", source: ["Rhine", "Rhein"] },
  volga: { name: "Volga", rank: "main", source: ["Volga"] },
  don: { name: "Don", rank: "main", source: ["Don"] },
  dnieper: { name: "Dnieper", rank: "main", source: ["Dnipro", "Dnepre"] },
  vistula: { name: "Vistula", rank: "main", source: ["Vistula"] },
  nile: { name: "Nile", rank: "main", source: ["Nile"] },
  yangtze: { name: "Yangtze", rank: "main", source: ["Yangtze", "Chang Jiang"] },
  yellow: { name: "Yellow River", rank: "main", source: ["Huang"] },
  mississippi: { name: "Mississippi", rank: "main", source: ["Mississippi"] },
  ganges: { name: "Ganges", rank: "main", source: ["Ganges"] },
  indus: { name: "Indus", rank: "main", source: ["Indus"] },
  irrawaddy: { name: "Irrawaddy", rank: "main", source: ["Ayeyarwady"] },
  mekong: { name: "Mekong", rank: "main", source: ["Mekong"] },
  amur: { name: "Amur", rank: "main", source: ["Amur"] },
  ob: { name: "Ob", rank: "main", source: ["Ob"] },
  yenisei: { name: "Yenisei", rank: "main", source: ["Yenisey"] },
  lena: { name: "Lena", rank: "main", source: ["Lena"] },
  euphrates: { name: "Euphrates", rank: "main", source: ["Euphrates"] },
  tigris: { name: "Tigris", rank: "main", source: ["Tigris"] },
  congo: { name: "Congo", rank: "main", source: ["Congo"] },
  niger: { name: "Niger", rank: "main", source: ["Niger"] },
  zambezi: { name: "Zambezi", rank: "main", source: ["Zambezi"] },
  "st-lawrence": { name: "St. Lawrence", rank: "main", source: ["St. Lawrence"] },
  oder: { name: "Oder", rank: "tributary", source: ["Oder"] },
  elbe: { name: "Elbe", rank: "tributary", source: ["Elbe"] },
  dniester: { name: "Dniester", rank: "tributary", source: ["Dniester"] },
  seine: { name: "Seine", rank: "tributary", source: ["Seine"] },
  loire: { name: "Loire", rank: "tributary", source: ["Loire"] },
  po: { name: "Po", rank: "tributary", source: ["Po"] },
  ebro: { name: "Ebro", rank: "tributary", source: ["Ebro"] },
  tagus: { name: "Tagus", rank: "tributary", source: ["Tajo"] },
  missouri: { name: "Missouri", rank: "tributary", source: ["Missouri"] },
  ohio: { name: "Ohio", rank: "tributary", source: ["Ohio"] },
  brahmaputra: { name: "Brahmaputra", rank: "tributary", source: ["Brahmaputra"] },
  xi: { name: "Pearl River", rank: "tributary", source: ["Xi"] },
  huai: { name: "Huai", rank: "tributary", source: ["Huai"] },
  songhua: { name: "Sungari", rank: "tributary", source: ["Songhua"] },
  ural: { name: "Ural", rank: "tributary", source: ["Ural"] },
  irtysh: { name: "Irtysh", rank: "tributary", source: ["Irtysh"] },
  murray: { name: "Murray", rank: "tributary", source: ["Murray"] },
  orange: { name: "Orange", rank: "tributary", source: ["Orange"] },
  "rio-grande": { name: "Rio Grande", rank: "tributary", source: ["Rio Grande"] },
  columbia: { name: "Columbia", rank: "tributary", source: ["Columbia"] }
};

/** Olive and khaki land on a slate-blue sea, with a deep navy edge. */
export const art = {
  land: [
    [0, [206, 204, 160]],
    [200, [201, 196, 146]],
    [500, [190, 180, 128]],
    [1000, [172, 158, 108]],
    [1800, [156, 140, 100]],
    [2800, [178, 166, 142]],
    [4000, [226, 222, 210]]
  ] satisfies (readonly [number, Rgb])[],
  relief: {
    ambient: 0.12,
    broadExaggeration: 18,
    broadRadius: 30,
    broadWeight: 0.55,
    brightest: 1.28,
    darkest: 0.45,
    exaggeration: 8,
    ridge: 0.12
  },
  /** Land outside the game: cooler and greyer, so the playable board stands out. */
  neutral: { lift: 12, saturation: 0.18, tint: [0.88, 0.94, 1.03] satisfies Rgb, tone: 0.8 },
  lake: [84, 116, 150] satisfies Rgb,
  sea: [
    [0, [92, 124, 158]],
    [-100, [76, 108, 144]],
    [-500, [62, 94, 130]],
    [-2000, [48, 78, 114]],
    [-5000, [34, 60, 94]]
  ] satisfies (readonly [number, Rgb])[],
  seaRelief: 0.12,
  shoreGlow: { color: [138, 166, 194] satisfies Rgb, strength: 0.38, width: 60 },
  background: [24, 40, 66] satisfies Rgb,
  webpQuality: 82
} as const;

export const attribution: readonly { readonly text: string; readonly url?: string }[] = [
  {
    text: "Boundaries adapted from modern provinces, with coastlines, rivers and lakes, from Natural Earth (public domain). Made with Natural Earth.",
    url: "https://www.naturalearthdata.com/"
  },
  {
    text: "Relief computed from AWS Terrain Tiles (Mapzen terrarium). Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration; SRTM and GMTED2010 terrain data courtesy of the U.S. Geological Survey; other sources as listed by Mapzen.",
    url: "https://github.com/tilezen/joerd/blob/master/docs/attribution.md"
  }
];
