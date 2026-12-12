// Writes src/scenarios/world-war-1938/scenario.json from the ground (scripts/map/world-1938-areas.ts),
// the generated topology (sub-territory-topology.json, from scripts/build-world-map.ts) and the sides
// (scripts/scenario/world-1938-sides.ts). Run after the map build: `node scripts/build-world-scenario.ts`.
// The battle table, air tables and combat numbers are the Spain scenario's, read from its package.
import { readFileSync, writeFileSync } from "node:fs";
import { asciiJson } from "./map/package.ts";
import { fleets, navies, type ShipTypeId, yards } from "./scenario/world-1938-fleets.ts";
import { mapDocument, topologyDocument } from "./map/world-1938.ts";
import { territories, type SubArea, type TerritoryArea, type Zone } from "./map/world-1938-areas.ts";
import {
  type Article,
  goals,
  holdStances,
  caseCost,
  caseTurns,
  caseTurnsDefault,
  motives,
  rivals,
  sides,
  treaties,
  trust,
  type UnitTypeId,
  wars,
  wiki
} from "./scenario/world-1938-sides.ts";

type Json = Record<string, unknown>;
const read = (file: string): Json => JSON.parse(readFileSync(file, "utf8")) as Json;
const spain = read("src/scenarios/spanish-civil-war-1936/scenario.json");
const europe = read("src/scenarios/third-coalition-1805/scenario.json");
const topology = read(topologyDocument) as {
  subTerritoryBorders: [string, string][];
  connections: { between: [string, string]; kind: "land" | "sea"; entry?: [string, string]; coast?: string }[];
  coastal: string[];
  cities: Record<string, string>;
  measurements: { borderKm: { between: [string, string]; km: number; sea?: true }[] };
};
const seaZoneSource = read("scripts/sources/sea-zones-1938.json") as {
  zones: { id: string; name: string; weatherZone: string; note: string }[];
};
const output = "src/scenarios/world-war-1938/scenario.json";

const slug = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

// ---------------------------------------------------------------------------------------------
// Sources: every article cited, once.

const sources = new Map<string, Json>();
function cite(article: Article): { sourceId: string } {
  const id = `enwiki-${slug(article.title)}`;
  if (!sources.has(id))
    sources.set(id, { id, title: `Wikipedia, ${article.title}`, url: `https://en.wikipedia.org/wiki/${article.page}` });
  return { sourceId: id };
}
const naturalEarth = "natural-earth-admin-1";
sources.set(naturalEarth, {
  id: naturalEarth,
  title: "Natural Earth, Admin 1 - States, Provinces (1:10m)",
  url: "https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-1-states-provinces/"
});

// ---------------------------------------------------------------------------------------------
// The ground

const subs = territories.flatMap((territory) => territory.subs.map((sub) => ({ sub, territory })));
const subOf = new Map(subs.map(({ sub, territory }) => [sub.id, { sub, territory }]));
const holderOf = (sub: SubArea, territory: TerritoryArea): string => sub.holder ?? territory.side;
const coastal = new Set(topology.coastal);
const seaBorders = new Set(
  topology.measurements.borderKm.filter((border) => border.sea === true).map((border) => border.between.join("|"))
);

/** Territories that touch a sea zone; a coast on the Caspian, the Great Lakes or the Arctic has no port. */
const onTheSea = new Set(
  topology.connections.filter((connection) => connection.coast !== undefined).map(({ between }) => between[0])
);

const developmentIds = ["farmland", "industry", "oil"] as const;
const buildingIds = ["barracks", "depot", "fortifications", "hospital", "airfield", "paved-airfield", "rail-yard"];
const airBases = new Set(
  sides.flatMap((side) => side.units.filter(([, type]) => type.endsWith("-wing")).map(([territoryId]) => territoryId))
);
const capitalSub = (territory: TerritoryArea): SubArea =>
  territory.subs.find((sub) => sub.vc === true) ??
  territory.subs.find((sub) => sub.city !== undefined) ??
  (territory.subs[0] as SubArea);
const great = new Set(["germany", "italy", "japan", "united-kingdom", "france", "soviet-union", "united-states"]);

const subTerritories = subs.map(({ sub, territory }) => {
  const capital = capitalSub(territory).id === sub.id;
  const development = Object.fromEntries(
    (
      [
        ["farmland", sub.farm],
        ["industry", sub.ind],
        ["oil", sub.oil]
      ] as const
    ).filter(([, level]) => (level ?? 0) > 0)
  );
  const home = great.has(territory.side) || territory.subs.length > 1 || sub.vc === true;
  const buildings = capital
    ? [
        "barracks",
        ...(home ? ["depot"] : []),
        ...(airBases.has(territory.id) || sub.vc === true || (sub.ind ?? 0) >= 2 ? ["airfield"] : [])
      ]
    : (sub.ind ?? 0) >= 3
      ? ["airfield"]
      : [];
  const port = coastal.has(sub.id) && onTheSea.has(territory.id) ? Math.min(2, Math.max(1, sub.port ?? 1)) : 0;
  const yard = yards[sub.id];
  if (yard !== undefined && port === 0) throw new Error(`${sub.id} has a naval yard but no port`);
  const naval = yard === undefined ? [] : yard === "dry-dock" ? ["dockyard", "dry-dock"] : ["dockyard"];
  return {
    id: sub.id,
    name: sub.name,
    territoryId: territory.id,
    terrain: sub.terrain ?? "open",
    startHolder: holderOf(sub, territory),
    ...(Object.keys(development).length > 0 ? { development } : {}),
    buildings: [...buildings, ...naval],
    buildable: [
      ...buildingIds.filter((id) => capital || id !== "barracks"),
      ...developmentIds,
      "rail",
      ...(port > 0 ? ["port", "dockyard", "dry-dock"] : [])
    ],
    port,
    sources: [{ sourceId: naturalEarth }],
    note: "Design note: the ground is modern provinces merged to the borders of 1 January 1938; holder, terrain, port, development and buildings are estimates for play."
  };
});

const railZones = new Set<Zone>(["maritime", "continental", "mediterranean", "southern"]);
const links = topology.subTerritoryBorders.map(([a, b]) => {
  if (seaBorders.has(`${a}|${b}`))
    return { a, b, modifiers: [], note: "Design note: a sea crossing between parts of one territory; no road." };
  const [left, right] = [subOf.get(a), subOf.get(b)];
  if (left === undefined || right === undefined) throw new Error(`Unknown sub-territory on ${a}-${b}`);
  const industrial = (left.sub.ind ?? 0) > 0 && (right.sub.ind ?? 0) > 0;
  const railed = (entry: typeof left): boolean => railZones.has(entry.territory.zone) || (entry.sub.ind ?? 0) > 0;
  const rail = industrial ? "main" : railed(left) && railed(right) ? "single" : undefined;
  return {
    a,
    b,
    modifiers: [
      { "@type": "road", "@data": { level: industrial ? "main" : "track" } },
      ...(rail === undefined ? [] : [{ "@type": "rail", "@data": { level: rail } }])
    ],
    note: "Design note: roads and railways judged from the industry and the climate of 1938, not from a survey."
  };
});

const territoryEntries = territories.map((territory) => {
  const holders = [...new Set(territory.subs.map((sub) => holderOf(sub, territory)))];
  return {
    id: territory.id,
    name: territory.name,
    countsForVictory: true,
    initialControl:
      holders.length > 1
        ? {
            "@type": "contested",
            "@data": { factionIds: holders, attackerFactionId: territory.attacker ?? territory.side }
          }
        : { "@type": "controlled", "@data": { factionId: territory.side } },
    capitalSubTerritoryId: capitalSub(territory).id,
    weatherZone: territory.zone
  };
});

const cities = subs
  .filter(({ sub }) => sub.city !== undefined)
  .map(({ sub, territory }) => ({
    id: sub.id,
    name: sub.city as string,
    territoryId: territory.id,
    countsForVictory: sub.vc === true,
    initialController: holderOf(sub, territory),
    subTerritoryId: topology.cities[sub.id] ?? sub.id
  }));

const connections = topology.connections.map(({ between, entry, kind, coast }) => ({
  "@type": kind,
  "@data": { between, ...(entry === undefined ? {} : { entry }), ...(coast === undefined ? {} : { coast }) }
}));
const seaZones = seaZoneSource.zones.map(({ id, name, weatherZone, note }) => ({
  id,
  name,
  weatherZone,
  note: `Design note: ${note}`
}));

// ---------------------------------------------------------------------------------------------
// Units

const ordinal = (n: number): string => {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${String(n)}${n % 10 > 3 ? "th" : suffix}`;
};
const typeNames: Record<UnitTypeId, string> = {
  "infantry-corps": "Infantry Corps",
  "garrison-division": "Garrison Division",
  "artillery-corps": "Artillery Corps",
  "armoured-corps": "Armoured Corps",
  "motor-transport": "Motor Transport Column",
  "anti-aircraft": "Anti-Aircraft Command",
  "fighter-wing": "Fighter Wing",
  "bomber-wing": "Bomber Wing",
  "heavy-bomber-wing": "Heavy Bomber Wing"
};
const establishment: Record<UnitTypeId | "general", number> = {
  "infantry-corps": 40000,
  "garrison-division": 12000,
  "artillery-corps": 15000,
  "armoured-corps": 30000,
  "motor-transport": 8000,
  "anti-aircraft": 6000,
  "fighter-wing": 3000,
  "bomber-wing": 4000,
  "heavy-bomber-wing": 5000,
  general: 500
};
const units = sides.flatMap((side) => {
  const counts = new Map<string, number>();
  const prefix = side.abbreviation.toLowerCase();
  const formations = side.units.flatMap(([territoryId, type, count]) =>
    Array.from({ length: count }, () => {
      const n = (counts.get(type) ?? 0) + 1;
      counts.set(type, n);
      return {
        id: `${prefix}-${type}-${String(n)}`,
        name: `${side.adjective} ${ordinal(n)} ${typeNames[type]}`,
        factionId: side.id,
        type,
        formationKind: type.includes("garrison") ? "security" : "other",
        strength: establishment[type],
        fullStrength: establishment[type],
        territoryId,
        sources: [cite(side.army)],
        historicalNote: "Design note: a corps-sized counter; the numbers and places on 1 January 1938 are approximate."
      };
    })
  );
  const headquarters = side.generals
    .filter((general) => general.fielded !== undefined)
    .map((general) => ({
      id: `${prefix}-hq-${slug(general.name)}`,
      name: general.name,
      factionId: side.id,
      type: "general",
      formationKind: "other",
      strength: establishment.general,
      fullStrength: establishment.general,
      territoryId: general.fielded as string,
      sources: [cite(general.page === "" ? side.army : wiki(general.name, general.page))],
      historicalNote: "Design note: where the commander stands on 1 January 1938 is approximate.",
      generalId: slug(general.name)
    }));
  return [...formations, ...headquarters];
});
const shipEstablishment: Record<ShipTypeId, number> = { destroyer: 2000, cruiser: 3000, battleship: 6000 };
const sideIds = new Set(sides.map((side) => side.id));
const territoryIds = new Set(territories.map((territory) => territory.id));
const ships = fleets.map((fleet) => {
  const navy = navies[fleet.factionId];
  if (!sideIds.has(fleet.factionId) || navy === undefined) throw new Error(`Unknown navy for ${fleet.id}`);
  if (!territoryIds.has(fleet.base)) throw new Error(`Unknown base ${fleet.base} for ${fleet.id}`);
  return {
    id: fleet.id,
    name: fleet.name,
    factionId: fleet.factionId,
    type: fleet.type,
    formationKind: "other",
    strength: shipEstablishment[fleet.type],
    fullStrength: shipEstablishment[fleet.type],
    territoryId: fleet.base,
    sources: [cite(navy)],
    historicalNote: `Design note: ${fleet.note}; a counter is a squadron or flotilla, and its station on 1 January 1938 is approximate.`
  };
});

const symbol = (path: string): string => `assets/icons/nato/${path}.svg`;
const unitTypes = [
  {
    id: "infantry-corps",
    name: "Infantry corps",
    attack: 4,
    defence: 6,
    kind: "ground",
    foot: true,
    symbol: "infantry",
    orders: ["move", "withdraw", "replenish", "disband"],
    upkeep: { funds: 0.5, manpower: 0.25 },
    effects: [],
    recruit: {
      cost: { funds: 6, manpower: 3 },
      establishment: establishment["infantry-corps"],
      trainingTurns: 1,
      requires: ["barracks"]
    },
    note: "Design note: the baseline: two or three divisions of foot with their guns and trains."
  },
  {
    id: "garrison-division",
    name: "Garrison division",
    attack: 1,
    defence: 4,
    kind: "ground",
    foot: true,
    symbol: "security",
    orders: ["move", "withdraw", "replenish", "disband"],
    upkeep: { funds: 0.25, manpower: 0.25 },
    effects: [],
    recruit: {
      cost: { funds: 3, manpower: 1 },
      establishment: establishment["garrison-division"],
      trainingTurns: 1,
      requires: []
    },
    note: "Design note: colonial troops, fortress battalions and militia; cheap, raised anywhere, poor in attack."
  },
  {
    id: "artillery-corps",
    name: "Artillery corps",
    attack: 2,
    defence: 3,
    kind: "ground",
    symbol: "artillery",
    orders: ["move", "withdraw", "replenish", "disband"],
    upkeep: { funds: 0.5, manpower: 0.1 },
    effects: [
      { "@type": "roll-bonus-per-points", "@data": { role: "attack", per: 2, bonus: 1, max: 3 } },
      { "@type": "cannot-attack-alone" }
    ],
    recruit: {
      cost: { funds: 8, manpower: 1 },
      establishment: establishment["artillery-corps"],
      trainingTurns: 1,
      requires: ["barracks", "industry"]
    },
    note: "Design note: the army's heavy guns; it adds to an attack but cannot make one."
  },
  {
    id: "armoured-corps",
    name: "Armoured corps",
    attack: 6,
    defence: 4,
    kind: "ground",
    symbol: "armour",
    orders: ["move", "withdraw", "replenish", "disband"],
    upkeep: { funds: 0.75, manpower: 0.15 },
    effects: [
      {
        "@type": "roll-bonus-per-points",
        "@data": { role: "attack", per: 3, bonus: 1, max: 2, exceptWeather: ["mud", "snow"] }
      },
      { "@type": "transport", "@data": { carries: 1 } },
      { "@type": "mobile" }
    ],
    recruit: {
      cost: { funds: 14, manpower: 2 },
      establishment: establishment["armoured-corps"],
      trainingTurns: 2,
      requires: ["industry", "depot"]
    },
    note: "Design note: tanks with motorized infantry; fast and strong in attack, weak in mud and snow."
  },
  {
    id: "motor-transport",
    name: "Motor transport",
    attack: 0,
    defence: 0,
    kind: "ground",
    symbol: "transport",
    orders: ["move", "withdraw", "replenish", "disband"],
    upkeep: { funds: 0.25, manpower: 0.1 },
    effects: [{ "@type": "transport", "@data": { carries: 2 } }],
    recruit: {
      cost: { funds: 5, manpower: 1 },
      establishment: establishment["motor-transport"],
      trainingTurns: 1,
      requires: ["depot"]
    },
    note: "Design note: lorries that carry two corps by road."
  },
  {
    id: "anti-aircraft",
    name: "Anti-aircraft command",
    attack: 0,
    defence: 1,
    kind: "ground",
    symbol: "air-defence",
    orders: ["move", "withdraw", "replenish", "disband"],
    upkeep: { funds: 0.25, manpower: 0.1 },
    effects: [{ "@type": "raid-defence", "@data": { roll: -3 } }],
    recruit: {
      cost: { funds: 5, manpower: 1 },
      establishment: establishment["anti-aircraft"],
      trainingTurns: 1,
      requires: ["depot"]
    },
    note: "Design note: guns, searchlights and balloons around the cities."
  },
  {
    id: "fighter-wing",
    name: "Fighter wing",
    attack: 0,
    defence: 1,
    kind: "air",
    symbol: "fixed-wing",
    orders: ["move", "air-mission", "disband"],
    moveRequires: { buildings: ["airfield"] },
    upkeep: { funds: 0.5, manpower: 0.05 },
    effects: [
      { "@type": "battle-support", "@data": { roll: 3 } },
      { "@type": "air-battle", "@data": { roll: 2 } }
    ],
    air: { range: 2, missions: ["support", "patrol"] },
    recruit: {
      cost: { funds: 10, manpower: 1 },
      establishment: establishment["fighter-wing"],
      trainingTurns: 2,
      requires: ["airfield"]
    },
    note: "Design note: some hundreds of fighters; they win the air over a battle and guard against raids."
  },
  {
    id: "bomber-wing",
    name: "Bomber wing",
    attack: 0,
    defence: 1,
    kind: "air",
    symbol: "fixed-wing",
    orders: ["move", "air-mission", "disband"],
    moveRequires: { buildings: ["airfield"] },
    upkeep: { funds: 0.5, manpower: 0.05 },
    effects: [
      { "@type": "battle-support", "@data": { roll: 3 } },
      { "@type": "air-battle", "@data": { roll: 1 } }
    ],
    air: { range: 3, missions: ["support", "raid"] },
    recruit: {
      cost: { funds: 12, manpower: 1 },
      establishment: establishment["bomber-wing"],
      trainingTurns: 2,
      requires: ["airfield"]
    },
    note: "Design note: medium and dive bombers; they support battles and raid nearby industry."
  },
  {
    id: "heavy-bomber-wing",
    name: "Heavy bomber wing",
    attack: 0,
    defence: 1,
    kind: "air",
    symbol: "fixed-wing",
    orders: ["move", "air-mission", "disband"],
    moveRequires: { buildings: ["airfield"] },
    upkeep: { funds: 0.75, manpower: 0.05 },
    effects: [{ "@type": "air-battle", "@data": { roll: 1 } }],
    air: { range: 5, missions: ["raid"] },
    recruit: {
      cost: { funds: 16, manpower: 1 },
      establishment: establishment["heavy-bomber-wing"],
      trainingTurns: 2,
      requires: ["airfield", "industry"]
    },
    note: "Design note: four-engined bombers that raid industry far behind the front; they do not support battles."
  },
  {
    id: "general",
    name: "General",
    attack: 0,
    defence: 0,
    kind: "general",
    foot: true,
    symbol: "headquarters",
    orders: ["move", "withdraw", "sack"],
    effects: [{ "@type": "command-bonus", "@data": { roll: 1 } }, { "@type": "rally" }],
    note: "Design note: an army or army group commander and his staff."
  }
];

// ---------------------------------------------------------------------------------------------
// Economy

const income = new Map<string, { funds: number; manpower: number }>();
for (const { sub, territory } of subs) {
  const side = holderOf(sub, territory);
  const entry = income.get(side) ?? { funds: 0, manpower: 0 };
  entry.funds += (sub.ind ?? 0) + (sub.oil ?? 0);
  entry.manpower += (sub.farm ?? 0) * 0.5;
  income.set(side, entry);
}

const development = [
  {
    id: "farmland",
    name: "Farmland",
    icon: "farms",
    resource: "manpower",
    yieldPerLevel: 0.5,
    maxLevel: 5,
    upgrade: { cost: { funds: 4 }, turns: 1 },
    note: "Design note: farms and villages feed the army and fill its ranks; one Manpower is about 1,000 men a season."
  },
  {
    id: "industry",
    name: "Industry",
    icon: "factory",
    resource: "funds",
    yieldPerLevel: 1,
    maxLevel: 6,
    effects: [{ "@type": "recruit-slots", "@data": { extra: 1 } }],
    upgrade: { cost: { funds: 10, manpower: 2 }, turns: 2 },
    note: "Design note: mills, mines and arms works; each level is a point of Production a season and one more Recruit order in its territory."
  },
  {
    id: "oil",
    name: "Oil",
    icon: "mines",
    resource: "funds",
    yieldPerLevel: 1,
    maxLevel: 6,
    upgrade: { cost: { funds: 12 }, turns: 2 },
    note: "Design note: oilfields and refineries; Production, as there is no fuel rule."
  }
];
const shipTypes = [
  {
    id: "destroyer",
    name: "Destroyer flotilla",
    attack: 3,
    defence: 3,
    kind: "naval",
    symbol: "naval",
    orders: ["move", "disband"],
    upkeep: { funds: 0.25, manpower: 0.05 },
    effects: [],
    recruit: {
      cost: { funds: 6, manpower: 1 },
      establishment: shipEstablishment.destroyer,
      trainingTurns: 1,
      requires: []
    },
    seaMoves: 4,
    note: "Design note: destroyers and escorts; cheap and quick, built in any port, four zones a season."
  },
  {
    id: "cruiser",
    name: "Cruiser squadron",
    attack: 5,
    defence: 4,
    kind: "naval",
    symbol: "naval",
    orders: ["move", "disband"],
    upkeep: { funds: 0.5, manpower: 0.05 },
    effects: [],
    recruit: {
      cost: { funds: 14, manpower: 1 },
      establishment: shipEstablishment.cruiser,
      trainingTurns: 2,
      requires: ["dockyard"]
    },
    seaMoves: 4,
    shoreSupport: 1,
    note: "Design note: heavy and light cruisers; as dear as an armoured corps, it needs a Dockyard, and its guns can cover a landing."
  },
  {
    id: "battleship",
    name: "Battleship squadron",
    attack: 10,
    defence: 9,
    kind: "naval",
    symbol: "naval",
    orders: ["move", "disband"],
    upkeep: { funds: 1, manpower: 0.1 },
    effects: [],
    recruit: {
      cost: { funds: 28, manpower: 2 },
      establishment: shipEstablishment.battleship,
      trainingTurns: 3,
      requires: ["dry-dock"]
    },
    seaMoves: 3,
    shoreSupport: 2,
    note: "Design note: the battle line; about two armoured corps in price and punch, it needs a Dry dock and sails three zones a season."
  }
];
const buildings = [
  { id: "barracks", name: "Barracks", icon: "barracks", cost: { funds: 6 }, turns: 1, capitalOnly: true },
  {
    id: "depot",
    name: "Depot",
    icon: "depot",
    cost: { funds: 5 },
    turns: 1,
    effects: [{ "@type": "replenish-discount", "@data": { resource: "funds", share: 0.25 } }]
  },
  {
    id: "fortifications",
    name: "Fortifications",
    icon: "fortifications",
    cost: { funds: 4, manpower: 2 },
    turns: 2,
    effects: [{ "@type": "defence-roll", "@data": { roll: 2 } }]
  },
  {
    id: "hospital",
    name: "Hospital",
    icon: "hospital",
    cost: { funds: 5 },
    turns: 1,
    effects: [{ "@type": "replenish-cap", "@data": { share: 0.25 } }]
  },
  {
    id: "airfield",
    name: "Airfield",
    icon: "airfield",
    cost: { funds: 6 },
    turns: 1,
    effects: [{ "@type": "airbase" }]
  },
  {
    id: "paved-airfield",
    name: "Paved airfield",
    icon: "paved-airfield",
    cost: { funds: 4 },
    turns: 1,
    upgradeOf: "airfield",
    effects: [{ "@type": "all-weather-airbase" }]
  },
  {
    id: "rail-yard",
    name: "Rail yard",
    icon: "rail-yard",
    cost: { funds: 6 },
    turns: 1,
    effects: [{ "@type": "rail-capacity", "@data": { units: 2 } }]
  },
  {
    id: "dockyard",
    name: "Dockyard",
    icon: "foundry",
    cost: { funds: 12 },
    turns: 2,
    needsPort: true,
    note: "Design note: a naval yard in a port; it builds Cruisers."
  },
  {
    id: "dry-dock",
    name: "Dry dock",
    icon: "foundry",
    cost: { funds: 18 },
    turns: 3,
    upgradeOf: "dockyard",
    needsPort: true,
    note: "Design note: the upgrade of a Dockyard; it builds Battleships."
  }
].map((building) => ({ note: "Design note: prices for season-long turns.", ...building }));

// ---------------------------------------------------------------------------------------------
// Weather: four seasons; the southern zone has them the other way round.

type Row = readonly (readonly [string, number])[];
const table = (rows: Row): Json[] => rows.map(([outcome, upTo]) => ({ outcome, upTo }));
const zoneTables: Record<Zone, { name: string; coastal: boolean; tables: Record<string, Row> }> = {
  maritime: {
    name: "Maritime",
    coastal: true,
    tables: {
      winter: [
        ["clear", 5],
        ["rain", 13],
        ["mud", 16],
        ["snow", 19],
        ["severe-cold", 20]
      ],
      spring: [
        ["clear", 10],
        ["rain", 17],
        ["mud", 20]
      ],
      summer: [
        ["clear", 15],
        ["hot", 16],
        ["rain", 20]
      ],
      autumn: [
        ["clear", 8],
        ["rain", 16],
        ["mud", 20]
      ]
    }
  },
  continental: {
    name: "Continental",
    coastal: false,
    tables: {
      winter: [
        ["clear", 4],
        ["mud", 7],
        ["snow", 15],
        ["severe-cold", 20]
      ],
      spring: [
        ["clear", 7],
        ["rain", 11],
        ["mud", 20]
      ],
      summer: [
        ["clear", 15],
        ["hot", 18],
        ["rain", 20]
      ],
      autumn: [
        ["clear", 7],
        ["rain", 12],
        ["mud", 18],
        ["snow", 20]
      ]
    }
  },
  arctic: {
    name: "Arctic",
    coastal: true,
    tables: {
      winter: [
        ["clear", 2],
        ["snow", 10],
        ["severe-cold", 20]
      ],
      spring: [
        ["clear", 4],
        ["mud", 10],
        ["snow", 17],
        ["severe-cold", 20]
      ],
      summer: [
        ["clear", 12],
        ["rain", 16],
        ["mud", 20]
      ],
      autumn: [
        ["clear", 5],
        ["mud", 11],
        ["snow", 18],
        ["severe-cold", 20]
      ]
    }
  },
  mediterranean: {
    name: "Mediterranean",
    coastal: true,
    tables: {
      winter: [
        ["clear", 8],
        ["rain", 16],
        ["mud", 19],
        ["snow", 20]
      ],
      spring: [
        ["clear", 14],
        ["rain", 18],
        ["mud", 20]
      ],
      summer: [
        ["clear", 12],
        ["hot", 20]
      ],
      autumn: [
        ["clear", 12],
        ["rain", 17],
        ["mud", 20]
      ]
    }
  },
  desert: {
    name: "Desert",
    coastal: false,
    tables: {
      winter: [
        ["clear", 17],
        ["rain", 20]
      ],
      spring: [
        ["clear", 14],
        ["hot", 20]
      ],
      summer: [
        ["clear", 6],
        ["hot", 20]
      ],
      autumn: [
        ["clear", 14],
        ["hot", 20]
      ]
    }
  },
  tropical: {
    name: "Tropical",
    coastal: true,
    tables: {
      winter: [
        ["clear", 12],
        ["hot", 15],
        ["rain", 20]
      ],
      spring: [
        ["clear", 8],
        ["hot", 15],
        ["rain", 20]
      ],
      summer: [
        ["clear", 4],
        ["rain", 14],
        ["mud", 20]
      ],
      autumn: [
        ["clear", 6],
        ["rain", 14],
        ["mud", 20]
      ]
    }
  },
  southern: {
    name: "Southern",
    coastal: true,
    tables: {
      winter: [
        ["clear", 12],
        ["hot", 18],
        ["rain", 20]
      ],
      spring: [
        ["clear", 12],
        ["rain", 17],
        ["mud", 20]
      ],
      summer: [
        ["clear", 8],
        ["rain", 15],
        ["mud", 19],
        ["snow", 20]
      ],
      autumn: [
        ["clear", 12],
        ["rain", 18],
        ["mud", 20]
      ]
    }
  }
};
const spainWeather = spain["weather"] as { outcomes: Json[]; seasons: Json[] };
const weather = {
  outcomes: spainWeather.outcomes,
  seasons: spainWeather.seasons,
  zones: (Object.entries(zoneTables) as [Zone, (typeof zoneTables)[Zone]][]).map(([id, zone]) => ({
    id,
    name: zone.name,
    coastal: zone.coastal,
    tables: Object.fromEntries(Object.entries(zone.tables).map(([season, rows]) => [season, table(rows)]))
  })),
  note: "Design note: one weather roll a season for each climate. The outcomes are the Spain scenario's; the southern zone has its seasons the other way round, and the tropics have their wet season in summer and autumn."
};

// ---------------------------------------------------------------------------------------------
// Diplomacy and the computer players

const europeDiplomacy = europe["diplomacy"] as Json;
const europeTrust = europeDiplomacy["trust"] as Json;
const both = (a: string, b: string, value: number): Json[] => [
  { from: a, to: b, value },
  { from: b, to: a, value }
];
const diplomacy = {
  clauses: europeDiplomacy["clauses"],
  crisisTurns: 1,
  consent: { turns: caseTurnsDefault, cost: caseCost, turnsByFaction: caseTurns },
  giftCap: { turnsOfIncome: 1 },
  limits: {
    ...(europeDiplomacy["limits"] as Json),
    maxLifetime: 16,
    maxPacts: 4,
    maxTreatiesPerSide: 6,
    maxParties: 8
  },
  trust: {
    ...europeTrust,
    rivals: rivals.map(([a, b]) => [a, b]),
    start: trust.flatMap(([a, b, value]) => both(a, b, value))
  },
  // 1805's sea trade through a Commercial port is left out: this map has no such building.
  trade: Object.fromEntries(Object.entries(europeDiplomacy["trade"] as Json).filter(([key]) => key !== "commercial")),
  start: {
    wars: wars.map(({ between, note, source }) => ({ between, sources: [cite(source)], note })),
    treaties: treaties.map(({ id, note, pact, parties, sources: articles }) => ({
      id,
      parties,
      clauses: [{ "@type": "non-aggression", "@data": { members: parties, ...(pact === undefined ? {} : { pact }) } }],
      endTurn: 12,
      sources: articles.map(cite),
      note: `${note} Each treaty in force is kept as a non-aggression pact for its first three years.`
    }))
  },
  note: "Design note: see project/scenarios/world-war-1938.md. The trust and limit numbers are the 1805 scenario's, with room for more pacts a side; the wars and treaties in force on 1 January 1938 are in start."
};

const spainAi = spain["ai"] as { profiles: Record<string, Json> };
const europeAi = europe["ai"] as {
  diplomacy: Json & { factions: Record<string, Json> };
  profiles: Record<string, Json>;
};
const fighter = spainAi.profiles["republic"] as Json;
const defender = europeAi.profiles["naples"] as Json;
const profiles = Object.fromEntries(
  sides.map((side) => {
    const hold = holdStances[side.id];
    const base =
      great.has(side.id) || ["china", "spanish-republic", "nationalist-spain"].includes(side.id) ? fighter : defender;
    return [side.id, { ...(hold === undefined ? {} : { stance: "hold", holdUntil: hold }), ...base }];
  })
);
const boldTemper = (europeAi.diplomacy.factions["france"] as Json)["temperament"];
const calmTemper = (europeAi.diplomacy.factions["naples"] as Json)["temperament"];
const ai = {
  diplomacy: {
    ...Object.fromEntries(
      ["scorer", "leader", "breaks", "drafting", "ultimatum"].map((key) => [key, europeAi.diplomacy[key]])
    ),
    factions: Object.fromEntries(
      sides.map((side) => {
        const motive = motives[side.id];
        if (motive === undefined) throw new Error(`No motives for ${side.id}`);
        return [
          side.id,
          {
            outlook: motive.outlook,
            wants: motive.wants.map(([territory, value]) => ({ territory, value })),
            fears: motive.fears.map(([faction, weight]) => ({ faction, weight })),
            opposeLeader: great.has(side.id) ? 0.3 : 0.5,
            treasuryNeed: 0.3,
            temperament: motive.bold === true ? boldTemper : calmTemper
          }
        ];
      })
    ),
    note: "Design note: the scorer and temperament numbers are the 1805 scenario's; what each side wants and fears is its outlook on 1 January 1938."
  },
  profiles,
  note: "Design note: the great powers, China and the two Spains use the weights tuned for the Spain scenario; the smaller states those of 1805's minor powers. Most sides hold (never attack) until a turn or until they are attacked; see project/scenarios/world-war-1938.md."
};

// ---------------------------------------------------------------------------------------------
// The document

const factions = sides.map((side) => {
  const stock = income.get(side.id) ?? { funds: 0, manpower: 0 };
  return {
    id: side.id,
    name: side.name,
    abbreviation: side.abbreviation,
    color: side.color,
    motivation: side.motivation,
    defaultActor: side.human === true ? "local-human" : "computer",
    flag: { layers: side.flag, note: side.flagNote },
    objectiveTerritoryIds: side.objectives,
    briefing: { objective: side.objective, firstTurnHint: side.hint },
    startingStock: {
      funds: Math.max(4, Math.round(stock.funds * 1.5)),
      manpower: Math.max(3, Math.round(stock.manpower * 2))
    },
    seatTerritoryId: side.seat,
    sources: [cite(side.army)],
    note: "Design note: starting stock is about a season and a half of income; objectives and colour are for play."
  };
});

const goalEntries = Object.fromEntries(
  sides.map((side) => [
    side.id,
    goals[side.id] ?? {
      requires: [{ "@type": "holds-count", "@data": { count: 1, of: [side.seat] } }],
      ends: false
    }
  ])
);

const traits = (europe["generals"] as Json)["traits"];
const spainD20 = spain["d20"] as Json;
const theme = {
  forecastBands: (spain["theme"] as Json)["forecastBands"],
  ui: {
    ...((europe["theme"] as Json)["ui"] as Json),
    accent: "hsla(4, 50%, 33%, 1)",
    accentDark: "hsla(4, 53%, 24%, 1)"
  }
};

const scenario = {
  $schema: "../scenario.schema.json",
  specVersion: 2,
  id: "world-war-1938",
  name: "The World, January 1938",
  experimental: true,
  snapshotLabel: "1 January 1938",
  ruleset: "rule-modules",
  rules: spain["rules"],
  map: "./map.json",
  theme,
  victory: {
    territoryShare: 0.5,
    cityShare: 0.6,
    tieBreak: ["cities", "territories"],
    endTurn: 32,
    goals: goalEntries
  },
  combat: spain["combat"],
  ai,
  unitTypes: [...unitTypes, ...shipTypes],
  factions,
  territories: territoryEntries,
  connections,
  cities,
  units: [...units, ...ships],
  seaZones,
  subTerritories,
  subTerritoryBorders: topology.subTerritoryBorders,
  links,
  linkModifiers: [
    { "@type": "road", "@data": { label: "Road", motorLevel: "track", motorRange: 3 } },
    { "@type": "rail", "@data": { label: "Railway", rangeByLevel: { single: 3, main: 6 }, unitsPerLevel: 3 } }
  ],
  resources: [
    { id: "funds", name: "Production" },
    { id: "manpower", name: "Manpower", display: { unit: 1000, suffix: "k" } }
  ],
  development,
  buildings,
  improvements: {
    rail: { cost: { funds: 4, manpower: 1 }, turns: 1, maxLevel: 2 },
    port: { cost: { funds: 8 }, turns: 2, maxLevel: 2 },
    railDamageOnContest: 1,
    note: "Design note: prices for season-long turns."
  },
  upkeep: { maxLossShare: 0.1, minStrengthShare: 0.5 },
  recruitment: {
    maxPerTerritory: 3,
    replenishCostShare: 0.5,
    replenishShare: 0.5,
    note: "Design note: carried over from the Spain scenario, with one more recruit a territory."
  },
  movement: {
    landingsPerPortLevel: 2,
    modeNames: { march: "March", motor: "Motor", rail: "Rail", sea: "Sea" },
    armyAtSea: 2,
    note: "Design note: two corps a season for each port level. Armies at sea cross two sea zones a season. A ship may put into a port and leave by any zone its territory touches, which the Turkish Straits, Suez, Panama and the Kiel Canal rely on."
  },
  d20: {
    ...spainD20,
    modifiers: { ...((spainD20["modifiers"] ?? {}) as Json), atSeaDefence: -4 },
    note: "Design note: the battle table and its numbers are the Spain scenario's; an army caught at sea defends at -4, as in 1805."
  },
  weather,
  calendar: { start: { year: 1938, month: 1 }, turnsPerYear: 4, note: "Seasonal turns from Winter 1938." },
  air: { ...(spain["air"] as Json), note: "Design note: the Spain scenario's air tables." },
  generals: {
    traits,
    roster: sides.flatMap((side) =>
      side.generals.map((general) => ({
        id: slug(general.name),
        name: general.name,
        factionId: side.id,
        trait: general.trait,
        sources: [cite(general.page === "" ? side.army : wiki(general.name, general.page))]
      }))
    ),
    deathRoll: 3,
    replacementTurns: 1,
    note: "Design note: real commanders of 1938-1945, in the order they could take command. Each trait is a nudge for play, not a historical verdict."
  },
  diplomacy,
  sources: [...sources.values()].sort((left, right) => String(left["id"]).localeCompare(String(right["id"])))
};

writeFileSync(output, asciiJson(scenario));

// The map's unit pictures follow the unit types.
const map = read(mapDocument);
map["unitSymbols"] = {
  "infantry-corps": symbol("infantry"),
  "garrison-division": symbol("security"),
  "artillery-corps": symbol("artillery"),
  "armoured-corps": symbol("armor"),
  "motor-transport": symbol("transport"),
  "anti-aircraft": symbol("air-defence"),
  "fighter-wing": symbol("fighter"),
  "bomber-wing": symbol("bomber"),
  "heavy-bomber-wing": symbol("bomber"),
  destroyer: symbol("destroyer"),
  cruiser: symbol("cruiser"),
  battleship: symbol("battleship"),
  general: symbol("headquarters")
};
writeFileSync(mapDocument, asciiJson(map));

const byFaction = new Map<string, number>();
for (const unit of units) byFaction.set(unit.factionId, (byFaction.get(unit.factionId) ?? 0) + 1);
console.log(
  `wrote ${output}: ${String(sides.length)} factions, ${String(territories.length)} territories, ${String(subTerritories.length)} sub-territories, ${String(units.length)} units, ${String(ships.length)} fleets, ${String(seaZones.length)} sea zones, ${String(sources.size)} sources`
);
console.log([...income].map(([id, value]) => `${id} ${String(value.funds)}/${String(value.manpower)}`).join(", "));
