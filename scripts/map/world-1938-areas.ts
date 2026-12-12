// The territories and sub-territories of the `world-1938` scenario: names, chief towns, who held them
// on 1 January 1938, and the modern Natural Earth provinces each is drawn from. One source for the
// map build (`scripts/world-geometry.mjs`, `scripts/build-world-map.ts`) and the scenario build
// (`scripts/build-world-1938.ts`).
//
// Province pools. A sub-territory takes every province named for it; then each remaining province of
// a country listed in a pool goes to the nearest chief town among the sub-territories that list the
// country. Entries:
//   "DEU"                  every unclaimed province of the country, by nearest chief town
//   "POL:Lubusz, Opole"     these provinces, by Natural Earth name
//   "~RUS:Leningrad @ 60.6, 29.0"  a share of one province, split between the sub-territories that
//                           name it by nearest seed (the seed defaults to the chief town)
// A territory's `pool` is added to each of its sub-territories' pools. Provinces no pool reaches are
// neutral scenery (Portugal, Ireland, Switzerland, Denmark, the Americas south of the United States,
// Arabia, Tibet...).

export type Zone = "maritime" | "continental" | "arctic" | "mediterranean" | "desert" | "tropical" | "southern";

export interface SubArea {
  readonly id: string;
  readonly name: string;
  readonly lat: number;
  readonly lon: number;
  /** A city that stands here (named), counted for victory when `vc` is set. */
  readonly city?: string;
  readonly vc?: boolean;
  readonly pool?: readonly string[];
  /** Holder on 1 January 1938 when not the territory's side. */
  readonly holder?: string;
  readonly terrain?: "mountain" | "swamp";
  /** Port level when not the default (coastal 1, inland 0). */
  readonly port?: number;
  /** Development: industry (Production), farmland (Manpower), oil (Production). */
  readonly ind?: number;
  readonly farm?: number;
  readonly oil?: number;
}

export interface TerritoryArea {
  readonly id: string;
  readonly name: string;
  readonly side: string;
  readonly zone: Zone;
  readonly pool?: readonly string[];
  /** Too small for the simplified geometry: drawn as a circle at its first sub-territory. */
  readonly enclave?: boolean;
  /** The side attacking in the standing battle of a territory held by two sides on day one. */
  readonly attacker?: string;
  readonly subs: readonly SubArea[];
}

type Options = Omit<SubArea, "id" | "name" | "lat" | "lon">;
const s = (id: string, name: string, lat: number, lon: number, options: Options = {}): SubArea => ({
  id,
  name,
  lat,
  lon,
  ...options
});
const t = (
  id: string,
  name: string,
  side: string,
  zone: Zone,
  subs: readonly SubArea[],
  options: Omit<TerritoryArea, "id" | "name" | "side" | "zone" | "subs"> = {}
): TerritoryArea => ({ id, name, side, zone, subs, ...options });

export const territories: readonly TerritoryArea[] = [
  // ---------------------------------------------------------------------------------------------
  // Germany (borders of 1937: East Prussia, Pomerania and Silesia; no Austria, no Sudetenland)
  t("brandenburg", "Brandenburg", "germany", "maritime", [
    s("berlin", "Berlin", 52.52, 13.4, {
      city: "Berlin",
      vc: true,
      pool: ["DEU:Berlin, Brandenburg"],
      ind: 5,
      farm: 3
    }),
    s("pomerania", "Pomerania", 53.43, 14.55, {
      city: "Stettin",
      pool: ["DEU:Mecklenburg-Vorpommern", "POL:West Pomeranian, Lubusz"],
      ind: 1,
      farm: 2
    })
  ]),
  t("east-prussia", "East Prussia", "germany", "continental", [
    s("konigsberg", "Königsberg", 54.71, 20.51, { city: "Königsberg", pool: ["RUS:Kaliningrad"], ind: 1, farm: 1 }),
    s("masuria", "Masuria", 53.78, 20.49, { pool: ["POL:Warmian-Masurian"], terrain: "swamp", farm: 1 })
  ]),
  t("silesia", "Silesia", "germany", "continental", [
    s("breslau", "Lower Silesia", 51.11, 17.03, { city: "Breslau", pool: ["POL:Lower Silesian"], ind: 2, farm: 2 }),
    s("oppeln", "Upper Silesia", 50.67, 17.93, { city: "Gleiwitz", pool: ["POL:Opole"], ind: 2, farm: 1 })
  ]),
  t("saxony", "Saxony", "germany", "maritime", [
    s("dresden", "Saxony", 51.05, 13.74, { city: "Dresden", pool: ["DEU:Sachsen"], ind: 3, farm: 2 }),
    s("magdeburg", "Anhalt", 52.13, 11.63, { city: "Magdeburg", pool: ["DEU:Sachsen-Anhalt"], ind: 2, farm: 2 }),
    s("erfurt", "Thuringia", 50.98, 11.03, { pool: ["DEU:Thüringen"], ind: 1, farm: 1 })
  ]),
  t("hanover", "Hanover", "germany", "maritime", [
    s("hamburg", "Hamburg", 53.55, 9.99, {
      city: "Hamburg",
      vc: true,
      pool: ["DEU:Hamburg, Schleswig-Holstein"],
      port: 2,
      ind: 3,
      farm: 2
    }),
    s("hanover-city", "Lower Saxony", 52.37, 9.73, {
      city: "Hanover",
      pool: ["DEU:Niedersachsen, Bremen"],
      ind: 2,
      farm: 3
    })
  ]),
  t("rhineland", "Rhineland", "germany", "maritime", [
    s("ruhr", "Ruhr", 51.45, 7.01, { city: "Essen", pool: ["DEU:Nordrhein-Westfalen"], ind: 5, farm: 3 }),
    s("hesse", "Hesse", 50.11, 8.68, { city: "Frankfurt", pool: ["DEU:Hessen"], ind: 2, farm: 2 }),
    s("palatinate", "Palatinate", 49.44, 7.77, { pool: ["DEU:Rheinland-Pfalz, Saarland"], ind: 2, farm: 1 })
  ]),
  t("southern-germany", "Southern Germany", "germany", "maritime", [
    s("bavaria", "Bavaria", 48.14, 11.58, { city: "Munich", vc: true, pool: ["DEU:Bayern"], ind: 3, farm: 3 }),
    s("wurttemberg", "Württemberg", 48.78, 9.18, {
      city: "Stuttgart",
      pool: ["DEU:Baden-Württemberg"],
      ind: 3,
      farm: 2
    })
  ]),

  // Austria
  t("austria", "Austria", "austria", "continental", [
    s("vienna", "Vienna", 48.21, 16.37, {
      city: "Vienna",
      vc: true,
      pool: ["AUT:Wien, Niederösterreich, Burgenland"],
      ind: 2,
      farm: 2
    }),
    s("linz", "Upper Austria", 48.31, 14.29, { pool: ["AUT:Oberösterreich, Salzburg"], ind: 1, farm: 1 }),
    s("tyrol", "Tyrol", 47.27, 11.39, {
      city: "Innsbruck",
      pool: ["AUT:Tirol, Vorarlberg"],
      terrain: "mountain",
      farm: 1
    }),
    s("styria", "Styria", 47.07, 15.44, {
      city: "Graz",
      pool: ["AUT:Steiermark, Kärnten"],
      terrain: "mountain",
      ind: 1,
      farm: 1
    })
  ]),

  // Czechoslovakia
  t("bohemia", "Bohemia", "czechoslovakia", "continental", [
    s("prague", "Prague", 50.08, 14.43, { city: "Prague", vc: true, pool: ["CZE"], ind: 3, farm: 2 }),
    s("sudetenland", "Sudetenland", 50.66, 14.03, { pool: ["CZE"], terrain: "mountain", ind: 2, farm: 1 }),
    s("pilsen", "Western Bohemia", 49.75, 13.38, {
      city: "Pilsen",
      pool: ["CZE:Plzeňský, Karlovarský"],
      ind: 2,
      farm: 1
    })
  ]),
  t("moravia", "Moravia", "czechoslovakia", "continental", [
    s("brno", "Moravia", 49.2, 16.61, { city: "Brno", pool: ["CZE"], ind: 2, farm: 2 }),
    s("ostrava", "Moravian Silesia", 49.82, 18.26, { pool: ["CZE:Moravskoslezský"], ind: 1, farm: 1 })
  ]),
  t("slovakia", "Slovakia", "czechoslovakia", "continental", [
    s("bratislava", "Western Slovakia", 48.15, 17.11, {
      city: "Bratislava",
      pool: ["SVK:Bratislavský, Trnavský, Nitriansky, Trenciansky, Žilinský"],
      ind: 1,
      farm: 2
    }),
    s("kosice", "Eastern Slovakia", 48.72, 21.26, { pool: ["SVK"], terrain: "mountain", farm: 1 }),
    s("ruthenia", "Ruthenia", 48.62, 22.3, { pool: ["UKR:Transcarpathia"], terrain: "mountain", farm: 1 })
  ]),

  // Poland (the eastern borderlands of 1921 included)
  t("greater-poland", "Greater Poland", "poland", "continental", [
    s("poznan", "Poznań", 52.41, 16.93, { city: "Poznań", pool: ["POL:Greater Poland"], ind: 1, farm: 2 }),
    s("pomerelia", "Pomerelia", 53.12, 18.0, {
      city: "Gdynia",
      pool: ["POL:Kuyavian-Pomeranian, Pomeranian"],
      ind: 1,
      farm: 2
    })
  ]),
  t("mazovia", "Masovia", "poland", "continental", [
    s("warsaw", "Warsaw", 52.23, 21.01, { city: "Warsaw", vc: true, pool: ["POL:Masovian"], ind: 2, farm: 2 }),
    s("lodz", "Łódź", 51.76, 19.46, { city: "Łódź", pool: ["POL:Łódź"], ind: 1, farm: 2 }),
    s("bialystok", "Białystok", 53.13, 23.16, { pool: ["POL:Podlachian"], farm: 1 })
  ]),
  t("lesser-poland", "Lesser Poland", "poland", "continental", [
    s("krakow", "Kraków", 50.06, 19.94, {
      city: "Kraków",
      pool: ["POL:Lesser Poland, Silesian, Świętokrzyskie"],
      ind: 2,
      farm: 2
    }),
    s("lublin", "Lublin", 51.25, 22.57, { pool: ["POL:Lublin, Subcarpathian"], farm: 2 })
  ]),
  t("eastern-borderlands", "Eastern Borderlands", "poland", "continental", [
    s("lwow", "Lwów", 49.84, 24.03, {
      city: "Lwów",
      pool: ["UKR:L'viv, Ivano-Frankivs'k, Ternopil'"],
      ind: 1,
      farm: 2,
      oil: 1
    }),
    s("volhynia", "Volhynia", 50.75, 25.34, { pool: ["UKR:Volyn, Rivne"], terrain: "swamp", farm: 1 }),
    s("wilno", "Wilno", 54.69, 25.28, { city: "Wilno", pool: ["LTU:Vilniaus", "BLR:Grodno"], farm: 1 }),
    s("polesie", "Polesie", 52.09, 23.69, { city: "Brześć", pool: ["BLR:Brest"], terrain: "swamp", farm: 1 })
  ]),

  // Hungary
  t("hungary", "Hungary", "hungary", "continental", [
    s("budapest", "Budapest", 47.5, 19.04, { city: "Budapest", vc: true, pool: ["HUN"], ind: 2, farm: 2 }),
    s("transdanubia", "Transdanubia", 46.9, 17.6, { pool: ["HUN"], farm: 2 })
  ]),
  t("great-plain", "Great Hungarian Plain", "hungary", "continental", [
    s("debrecen", "Tiszántúl", 47.53, 21.63, { city: "Debrecen", pool: ["HUN"], farm: 2 }),
    s("szeged", "Southern Plain", 46.25, 20.15, { city: "Szeged", pool: ["HUN"], farm: 2 })
  ]),

  // Romania (Bessarabia, Bukovina and the southern Dobruja included)
  t("wallachia", "Wallachia", "romania", "continental", [
    s("bucharest", "Bucharest", 44.43, 26.1, { city: "Bucharest", vc: true, pool: ["ROU"], ind: 1, farm: 2 }),
    s("ploiesti", "Ploiești", 44.94, 26.03, {
      city: "Ploiești",
      pool: ["ROU:Prahova, Dâmbovita, Buzau"],
      ind: 1,
      oil: 3
    }),
    s("craiova", "Oltenia", 44.32, 23.8, { pool: ["ROU"], farm: 2 })
  ]),
  t("transylvania", "Transylvania", "romania", "continental", [
    s("cluj", "Northern Transylvania", 46.77, 23.59, { city: "Cluj", pool: ["ROU"], terrain: "mountain", farm: 1 }),
    s("brasov", "Southern Transylvania", 45.66, 25.61, { pool: ["ROU"], terrain: "mountain", ind: 1, farm: 1 }),
    s("timisoara", "Banat", 45.75, 21.23, { city: "Timișoara", pool: ["ROU"], farm: 2 })
  ]),
  t("moldavia", "Moldavia", "romania", "continental", [
    s("iasi", "Moldavia", 47.16, 27.59, { city: "Iași", pool: ["ROU"], farm: 2 }),
    s("bessarabia", "Bessarabia", 47.01, 28.86, { city: "Kishinev", pool: ["MDA"], farm: 2 }),
    s("bukovina", "Bukovina", 48.29, 25.94, {
      city: "Cernăuți",
      pool: ["UKR:Chernivtsi", "ROU:Suceava, Botosani"],
      farm: 1
    })
  ]),
  t("dobruja", "Dobruja", "romania", "continental", [
    s("constanta", "Dobruja", 44.18, 28.63, {
      city: "Constanța",
      pool: ["ROU:Constanta, Tulcea", "BGR:Dobrich, Silistra"],
      farm: 1
    })
  ]),

  // Yugoslavia
  t("serbia", "Serbia", "yugoslavia", "continental", [
    s("belgrade", "Belgrade", 44.79, 20.45, { city: "Belgrade", vc: true, pool: ["SRB"], ind: 1, farm: 2 }),
    s("nis", "Southern Serbia", 43.32, 21.9, { pool: ["SRB", "KOS"], terrain: "mountain", farm: 1 }),
    s("skopje", "Vardar Macedonia", 41.99, 21.43, { city: "Skopje", pool: ["MKD"], terrain: "mountain", farm: 1 })
  ]),
  t("croatia", "Croatia and Slovenia", "yugoslavia", "mediterranean", [
    s("zagreb", "Croatia", 45.81, 15.98, { city: "Zagreb", pool: ["HRV"], ind: 1, farm: 2 }),
    s("dalmatia", "Dalmatia", 43.51, 16.44, { city: "Split", pool: ["HRV"], terrain: "mountain", farm: 1 }),
    s("ljubljana", "Slovenia", 46.06, 14.51, { city: "Ljubljana", pool: ["SVN"], terrain: "mountain", ind: 1, farm: 1 })
  ]),
  t("bosnia", "Bosnia and Montenegro", "yugoslavia", "mediterranean", [
    s("sarajevo", "Bosnia", 43.86, 18.41, { city: "Sarajevo", pool: ["BIH"], terrain: "mountain", farm: 1 }),
    s("cetinje", "Montenegro", 42.44, 19.26, { city: "Kotor", pool: ["MNE"], terrain: "mountain" })
  ]),

  // Greece and Bulgaria
  t("greek-macedonia", "Greek Macedonia", "greece", "mediterranean", [
    s("salonika", "Macedonia", 40.64, 22.94, {
      city: "Salonika",
      pool: ["GRC:Kentriki Makedonia, Dytiki Makedonia, Ayion Oros"],
      terrain: "mountain",
      ind: 1,
      farm: 1
    }),
    s("western-thrace", "Western Thrace", 41.12, 25.4, {
      pool: ["GRC:Anatoliki Makedonia kai Thraki, Voreio Aigaio"],
      farm: 1
    })
  ]),
  t("greece", "Greece", "greece", "mediterranean", [
    s("athens", "Attica", 37.98, 23.73, {
      city: "Athens",
      vc: true,
      pool: ["GRC:Attiki, Stereá Elláda", "~GRC:Notio Aigaio @ 37.0, 25.2"],
      port: 2,
      ind: 1,
      farm: 1
    }),
    s("peloponnese", "Peloponnese", 37.5, 22.4, {
      pool: ["GRC:Peloponnisos, Dytiki Ellada, Ionioi Nisoi"],
      terrain: "mountain",
      farm: 1
    }),
    s("thessaly", "Epirus and Thessaly", 39.64, 22.42, {
      city: "Larissa",
      pool: ["GRC:Ipeiros, Thessalia"],
      terrain: "mountain",
      farm: 1
    })
  ]),
  t("crete", "Crete", "greece", "mediterranean", [
    s("heraklion", "Crete", 35.34, 25.13, { pool: ["GRC:Kriti"], terrain: "mountain" })
  ]),
  t("bulgaria", "Bulgaria", "bulgaria", "continental", [
    s("sofia", "Sofia", 42.7, 23.32, { city: "Sofia", vc: true, pool: ["BGR"], terrain: "mountain", ind: 1, farm: 1 }),
    s("plovdiv", "Thrace", 42.14, 24.75, { city: "Plovdiv", pool: ["BGR"], farm: 2 }),
    s("varna", "Danubian Bulgaria", 43.21, 27.91, { city: "Varna", pool: ["BGR"], farm: 2 })
  ]),

  // Turkey
  t("eastern-thrace", "Eastern Thrace", "turkey", "mediterranean", [
    s("istanbul", "Istanbul", 41.01, 28.98, {
      city: "Istanbul",
      vc: true,
      pool: ["TUR:Istanbul, Edirne, Kirklareli, Tekirdag, Çanakkale"],
      port: 2,
      ind: 1,
      farm: 1
    })
  ]),
  t("western-anatolia", "Western Anatolia", "turkey", "mediterranean", [
    s("izmir", "Aegean Coast", 38.42, 27.14, { city: "Izmir", pool: ["TUR"], farm: 2 }),
    s("bursa", "Marmara", 40.19, 29.06, { city: "Bursa", pool: ["TUR"], farm: 1 })
  ]),
  t("central-anatolia", "Central Anatolia", "turkey", "continental", [
    s("ankara", "Ankara", 39.93, 32.86, { city: "Ankara", pool: ["TUR"], terrain: "mountain", ind: 1, farm: 1 }),
    s("konya", "Konya", 37.87, 32.48, { pool: ["TUR"], farm: 1 }),
    s("adana", "Cilicia", 37.0, 35.32, { city: "Adana", pool: ["TUR"], farm: 1 })
  ]),
  t("eastern-anatolia", "Eastern Anatolia", "turkey", "continental", [
    s("erzurum", "Erzurum", 39.9, 41.27, { pool: ["TUR"], terrain: "mountain", farm: 1 }),
    s("trabzon", "Pontus", 41.0, 39.72, { pool: ["TUR"], terrain: "mountain" }),
    s("diyarbakir", "Kurdistan", 37.91, 40.24, { pool: ["TUR"], terrain: "mountain", farm: 1 })
  ]),

  // Scandinavia and the Baltic
  t("svealand", "Central Sweden", "sweden", "maritime", [
    s("stockholm", "Stockholm", 59.33, 18.07, { city: "Stockholm", vc: true, pool: ["SWE"], port: 2, ind: 2, farm: 1 }),
    s("gothenburg", "Götaland", 57.71, 11.97, { city: "Gothenburg", pool: ["SWE"], ind: 1, farm: 2 }),
    s("malmo", "Scania", 55.6, 13.0, { city: "Malmö", pool: ["SWE:Skåne, Blekinge, Halland"], farm: 1 })
  ]),
  t("norrland", "Norrland", "sweden", "arctic", [
    s("kiruna", "Swedish Lapland", 67.86, 20.23, { pool: ["SWE:Norrbotten"], terrain: "mountain", ind: 2 }),
    s("sundsvall", "Norrland", 62.39, 17.31, { pool: ["SWE"], farm: 1 })
  ]),
  t("southern-norway", "Southern Norway", "norway", "maritime", [
    s("oslo", "Oslo", 59.91, 10.75, { city: "Oslo", vc: true, pool: ["NOR"], ind: 1, farm: 1 }),
    s("bergen", "Western Norway", 60.39, 5.32, { city: "Bergen", pool: ["NOR"], terrain: "mountain" }),
    s("trondheim", "Trøndelag", 63.43, 10.39, { city: "Trondheim", pool: ["NOR"], terrain: "mountain" })
  ]),
  t("northern-norway", "Northern Norway", "norway", "arctic", [
    s("narvik", "Narvik", 68.44, 17.43, { pool: ["NOR:Nordland, Troms"], terrain: "mountain" }),
    s("finnmark", "Finnmark", 69.97, 23.27, { pool: ["NOR:Finnmark"], terrain: "mountain" })
  ]),
  t("southern-finland", "Southern Finland", "finland", "continental", [
    s("helsinki", "Helsinki", 60.17, 24.94, { city: "Helsinki", vc: true, pool: ["FIN"], ind: 1, farm: 1 }),
    s("turku", "Finland Proper", 60.45, 22.27, { city: "Turku", pool: ["FIN"], farm: 1 }),
    s("tampere", "Tavastia", 61.5, 23.76, { pool: ["FIN"], ind: 1 })
  ]),
  t("finnish-karelia", "Finnish Karelia", "finland", "continental", [
    s("viipuri", "Karelian Isthmus", 60.71, 28.75, {
      city: "Viipuri",
      pool: ["FIN:South Karelia", "~RUS:Leningrad @ 60.75, 29.4"],
      terrain: "swamp",
      farm: 1
    }),
    s("sortavala", "Ladoga Karelia", 62.6, 30.2, {
      pool: ["FIN:North Karelia, Southern Savonia", "~RUS:Karelia @ 61.9, 31.2"],
      terrain: "swamp"
    })
  ]),
  t("finnish-lapland", "Lapland", "finland", "arctic", [
    s("oulu", "Ostrobothnia", 65.01, 25.47, { city: "Oulu", pool: ["FIN"] }),
    s("rovaniemi", "Lapland", 66.5, 25.73, { pool: ["FIN:Lapland", "~RUS:Murmansk @ 69.3, 30.5"], terrain: "swamp" })
  ]),
  t("estonia", "Estonia", "baltic-states", "continental", [
    s("tallinn", "Tallinn", 59.44, 24.75, { city: "Tallinn", vc: true, pool: ["EST"], farm: 1 }),
    s("tartu", "Livonia", 58.38, 26.72, { pool: ["EST"], farm: 1 })
  ]),
  t("latvia", "Latvia", "baltic-states", "continental", [
    s("riga", "Riga", 56.95, 24.11, { city: "Riga", vc: true, pool: ["LVA"], ind: 1, farm: 1 }),
    s("latgale", "Latgale", 55.87, 26.53, { city: "Daugavpils", pool: ["LVA"], farm: 1 })
  ]),
  t("lithuania", "Lithuania", "baltic-states", "continental", [
    s("kaunas", "Kaunas", 54.9, 23.9, { city: "Kaunas", vc: true, pool: ["LTU"], farm: 1 }),
    s("memel", "Memel Territory", 55.71, 21.13, { city: "Memel", pool: ["LTU:Klaipedos, Taurages, Telšiai"], farm: 1 })
  ]),

  // The Low Countries
  t("netherlands", "Netherlands", "netherlands", "maritime", [
    s("amsterdam", "North Holland", 52.37, 4.9, { city: "Amsterdam", vc: true, pool: ["NLD"], ind: 1, farm: 1 }),
    s("rotterdam", "South Holland", 51.92, 4.48, { city: "Rotterdam", pool: ["NLD"], port: 2, ind: 2, farm: 1 }),
    s("arnhem", "Gelderland", 51.98, 5.91, { pool: ["NLD"], farm: 1 })
  ]),
  t("belgium", "Belgium", "belgium", "maritime", [
    s("brussels", "Brabant", 50.85, 4.35, { city: "Brussels", vc: true, pool: ["BEL"], ind: 2, farm: 1 }),
    s("antwerp", "Flanders", 51.22, 4.4, { city: "Antwerp", pool: ["BEL"], port: 2, ind: 1, farm: 1 }),
    s("liege", "Wallonia", 50.63, 5.57, { city: "Liège", pool: ["BEL", "LUX"], terrain: "mountain", ind: 2 })
  ]),

  // France
  t("northern-france", "Northern France", "france", "maritime", [
    s("paris", "Paris", 48.86, 2.35, { city: "Paris", vc: true, pool: ["FRA"], ind: 5, farm: 2 }),
    s("lille", "Flanders and Picardy", 50.63, 3.06, {
      city: "Lille",
      pool: ["FRA:Nord, Pas-de-Calais, Somme, Aisne"],
      ind: 2,
      farm: 2
    }),
    s("rouen", "Normandy", 49.44, 1.1, { city: "Rouen", pool: ["FRA"], ind: 1, farm: 2 })
  ]),
  t("eastern-france", "Eastern France", "france", "maritime", [
    s("metz", "Lorraine", 49.12, 6.18, {
      city: "Metz",
      pool: ["FRA:Moselle, Meurthe-et-Moselle, Meuse, Vosges"],
      ind: 2,
      farm: 1
    }),
    s("strasbourg", "Alsace", 48.57, 7.75, {
      city: "Strasbourg",
      pool: ["FRA:Bas-Rhin, Haute-Rhin, Territoire de Belfort"],
      ind: 1,
      farm: 1
    }),
    s("reims", "Champagne", 49.26, 4.03, { city: "Reims", pool: ["FRA:Marne, Ardennes, Aube, Haute-Marne"], farm: 2 }),
    s("dijon", "Burgundy", 47.32, 5.04, { city: "Dijon", pool: ["FRA"], farm: 2 })
  ]),
  t("western-france", "Western France", "france", "maritime", [
    s("brest", "Brittany", 48.39, -4.49, { city: "Brest", pool: ["FRA"], port: 2, farm: 2 }),
    s("nantes", "Loire", 47.22, -1.55, { city: "Nantes", pool: ["FRA"], ind: 1, farm: 2 }),
    s("tours", "Touraine", 47.39, 0.69, { pool: ["FRA"], farm: 2 })
  ]),
  t("aquitaine", "Aquitaine", "france", "maritime", [
    s("bordeaux", "Gascony", 44.84, -0.58, { city: "Bordeaux", pool: ["FRA"], ind: 1, farm: 2 }),
    s("toulouse", "Languedoc", 43.6, 1.44, { city: "Toulouse", pool: ["FRA"], ind: 1, farm: 2 }),
    s("limoges", "Limousin", 45.83, 1.26, { pool: ["FRA"], farm: 1 })
  ]),
  t("provence", "Provence and the Rhône", "france", "mediterranean", [
    s("marseille", "Provence", 43.3, 5.37, { city: "Marseille", pool: ["FRA"], port: 2, ind: 1, farm: 1 }),
    s("lyon", "Lyonnais", 45.76, 4.84, { city: "Lyon", pool: ["FRA"], ind: 2, farm: 1 }),
    s("grenoble", "Savoy and the Alps", 45.19, 5.72, {
      pool: ["FRA:Savoie, Haute-Savoie, Isère, Hautes-Alpes, Alpes-Maritimes, Alpes-de-Haute-Provence"],
      terrain: "mountain",
      farm: 1
    }),
    s("corsica", "Corsica", 42.04, 9.0, {
      city: "Ajaccio",
      pool: ["FRA:Haute-Corse, Corse-du-Sud"],
      terrain: "mountain"
    })
  ]),

  // The British Isles
  t("southern-england", "Southern England", "united-kingdom", "maritime", [
    s("london", "London", 51.51, -0.13, { city: "London", vc: true, pool: ["GBR"], port: 2, ind: 4, farm: 2 }),
    s("portsmouth", "Wessex", 50.82, -1.09, { city: "Portsmouth", pool: ["GBR"], port: 2, ind: 1, farm: 2 }),
    s("bristol", "West Country", 50.9, -3.6, { city: "Plymouth", pool: ["GBR"], port: 2, ind: 1, farm: 1 })
  ]),
  t("midlands", "Midlands and Wales", "united-kingdom", "maritime", [
    s("birmingham", "Midlands", 52.49, -1.89, { city: "Birmingham", pool: ["GBR"], ind: 3, farm: 2 }),
    s("wales", "Wales", 52.3, -3.7, { city: "Cardiff", pool: ["GBR"], terrain: "mountain", ind: 1, farm: 1 })
  ]),
  t("northern-england", "Northern England", "united-kingdom", "maritime", [
    s("manchester", "Lancashire", 53.48, -2.24, { city: "Liverpool", pool: ["GBR"], port: 2, ind: 3, farm: 1 }),
    s("leeds", "Yorkshire", 53.9, -1.2, { city: "Leeds", pool: ["GBR"], ind: 2, farm: 1 }),
    s("newcastle", "Northumbria", 54.98, -1.9, { city: "Newcastle", pool: ["GBR"], ind: 2, farm: 1 })
  ]),
  t("scotland", "Scotland", "united-kingdom", "maritime", [
    s("glasgow", "Lowlands", 55.86, -4.25, { city: "Glasgow", pool: ["GBR"], port: 2, ind: 2, farm: 1 }),
    s("highlands", "Highlands", 57.48, -4.22, {
      city: "Scapa Flow",
      pool: ["GBR"],
      port: 2,
      terrain: "mountain",
      farm: 1
    })
  ]),
  t("ulster", "Northern Ireland", "united-kingdom", "maritime", [
    s("belfast", "Ulster", 54.6, -6.3, {
      city: "Belfast",
      pool: [
        "GBR:Derry, Strabane, Fermanagh, Dungannon, Armagh, Newry and Mourne, Limavady, Coleraine, Moyle, Larne, Carrickfergus, Newtownabbey, Belfast, North Down, Ards, Down, Magherafelt, Omagh, Mid Ulster, Craigavon, Banbridge, Antrim, Lisburn, Ballymoney, Ballymena, Castlereagh"
      ],
      ind: 1,
      farm: 1
    })
  ]),
  t(
    "gibraltar",
    "Gibraltar",
    "united-kingdom",
    "mediterranean",
    [s("gibraltar-rock", "Gibraltar", 36.14, -5.35, { pool: ["GIB"], port: 2 })],
    { enclave: true }
  ),
  t(
    "malta",
    "Malta",
    "united-kingdom",
    "mediterranean",
    [s("valletta", "Malta", 35.9, 14.51, { city: "Valletta", pool: ["MLT"], port: 2 })],
    { enclave: true }
  ),
  t("cyprus", "Cyprus", "united-kingdom", "mediterranean", [
    s("nicosia", "Cyprus", 35.17, 33.36, { pool: ["CYP", "CYN", "ESB", "WSB"], terrain: "mountain" })
  ]),

  // Italy and its possessions
  t("northern-italy", "Piedmont and Lombardy", "italy", "mediterranean", [
    s("milan", "Lombardy", 45.46, 9.19, { city: "Milan", vc: true, pool: ["ITA"], ind: 4, farm: 2 }),
    s("turin", "Piedmont", 45.07, 7.69, { city: "Turin", pool: ["ITA"], terrain: "mountain", ind: 2, farm: 1 }),
    s("genoa", "Liguria", 44.41, 8.93, { city: "Genoa", pool: ["ITA"], port: 2, ind: 1 })
  ]),
  t("venetia", "Venetia", "italy", "mediterranean", [
    s("venice", "Veneto", 45.44, 12.32, { city: "Venice", pool: ["ITA"], ind: 1, farm: 2 }),
    s("trieste", "Venezia Giulia", 45.65, 13.78, {
      city: "Trieste",
      pool: ["ITA:Trieste, Gorizia", "HRV:Istarska", "SVN"],
      ind: 1
    }),
    s("trento", "South Tyrol", 46.07, 11.12, { pool: ["ITA:Trento, Bozen, Belluno"], terrain: "mountain" })
  ]),
  t("central-italy", "Central Italy", "italy", "mediterranean", [
    s("bologna", "Emilia", 44.49, 11.34, { city: "Bologna", pool: ["ITA"], ind: 1, farm: 2 }),
    s("florence", "Tuscany", 43.77, 11.25, { city: "Florence", pool: ["ITA"], ind: 1, farm: 1 }),
    s("ancona", "The Marches", 43.62, 13.52, { pool: ["ITA"], farm: 1 })
  ]),
  t("rome", "Lazio and Abruzzo", "italy", "mediterranean", [
    s("rome-city", "Lazio", 41.9, 12.5, { city: "Rome", vc: true, pool: ["ITA"], ind: 1, farm: 1 }),
    s("pescara", "Abruzzo", 42.2, 13.9, { pool: ["ITA"], terrain: "mountain", farm: 1 })
  ]),
  t("southern-italy", "Southern Italy", "italy", "mediterranean", [
    s("naples", "Campania", 40.85, 14.27, { city: "Naples", pool: ["ITA"], port: 2, ind: 1, farm: 2 }),
    s("bari", "Apulia", 41.12, 16.87, { city: "Taranto", pool: ["ITA"], port: 2, farm: 1 }),
    s("calabria", "Calabria", 38.9, 16.4, { pool: ["ITA"], terrain: "mountain", farm: 1 })
  ]),
  t("sicily", "Sicily", "italy", "mediterranean", [
    s("palermo", "Western Sicily", 38.12, 13.36, { city: "Palermo", pool: ["ITA"], farm: 1 }),
    s("catania", "Eastern Sicily", 37.5, 15.09, { city: "Syracuse", pool: ["ITA"], terrain: "mountain", farm: 1 })
  ]),
  t("sardinia", "Sardinia", "italy", "mediterranean", [
    s("cagliari", "Sardinia", 39.6, 9.0, { city: "Cagliari", pool: ["ITA"], terrain: "mountain" })
  ]),
  t("albania", "Albania", "italy", "mediterranean", [
    s("tirana", "Northern Albania", 41.33, 19.82, { city: "Tirana", pool: ["ALB"], terrain: "mountain" }),
    s("vlore", "Southern Albania", 40.47, 19.49, { city: "Valona", pool: ["ALB"], terrain: "mountain" })
  ]),
  t("dodecanese", "Dodecanese", "italy", "mediterranean", [
    s("rhodes", "Rhodes", 36.43, 28.22, { pool: ["~GRC:Notio Aigaio @ 36.3, 27.8"] })
  ]),
  t("tripolitania", "Tripolitania", "italy", "desert", [
    s("tripoli", "Tripoli", 32.89, 13.19, { city: "Tripoli", pool: ["LBY"], port: 2, farm: 1 }),
    s("sirte", "Sirtica", 31.2, 16.59, { pool: ["LBY"] }),
    s("fezzan", "Fezzan", 26.5, 14.0, { pool: ["LBY"] })
  ]),
  t("cyrenaica", "Cyrenaica", "italy", "desert", [
    s("benghazi", "Benghazi", 32.12, 20.07, { city: "Benghazi", pool: ["LBY"], farm: 1 }),
    s("tobruk", "Marmarica", 32.08, 23.96, { city: "Tobruk", pool: ["LBY:Al Butnan"] }),
    s("kufra", "Libyan Desert", 25.5, 21.5, { pool: ["LBY:Al Kufrah"] })
  ]),
  t("eritrea", "Eritrea", "italy", "tropical", [
    s("massawa", "Eritrea", 15.32, 38.93, { city: "Massawa", pool: ["ERI"], port: 2, terrain: "mountain" })
  ]),
  t("ethiopia", "Ethiopia", "italy", "tropical", [
    s("addis-ababa", "Shewa", 9.03, 38.74, { city: "Addis Ababa", pool: ["ETH"], terrain: "mountain", farm: 1 }),
    s("gondar", "Amhara", 12.6, 37.47, {
      pool: ["ETH:Amhara, Tigray, Benshangul-Gumaz"],
      terrain: "mountain",
      farm: 1
    }),
    s("jimma", "Galla-Sidamo", 7.0, 37.5, { pool: ["ETH"], terrain: "mountain" })
  ]),
  t("italian-somaliland", "Italian Somaliland", "italy", "tropical", [
    s("mogadishu", "Benadir", 2.05, 45.32, { city: "Mogadishu", pool: ["SOM"] }),
    s("harar", "Harar and the Ogaden", 8.5, 43.5, { pool: ["ETH:Somali, Harari People, Dire Dawa, Afar"] })
  ]),

  // Spain: the Republic and the Nationalists, 1 January 1938
  t("catalonia", "Catalonia", "spanish-republic", "mediterranean", [
    s("barcelona", "Barcelona", 41.39, 2.17, {
      city: "Barcelona",
      vc: true,
      pool: ["ESP:Barcelona, Gerona, Tarragona"],
      port: 2,
      ind: 2,
      farm: 1
    }),
    s("lerida", "Lérida", 41.62, 0.62, { pool: ["ESP:Lérida"], terrain: "mountain", farm: 1 })
  ]),
  t(
    "aragon",
    "Aragon",
    "nationalist-spain",
    "continental",
    [
      s("zaragoza", "Zaragoza", 41.65, -0.89, { city: "Zaragoza", pool: ["ESP:Zaragoza"], farm: 1 }),
      s("huesca", "Huesca", 42.14, -0.41, { pool: ["ESP:Huesca"], terrain: "mountain" }),
      s("teruel", "Teruel", 40.34, -1.11, { pool: ["ESP:Teruel"], terrain: "mountain", holder: "spanish-republic" })
    ],
    { attacker: "nationalist-spain" }
  ),
  t("levante", "Valencia and Murcia", "spanish-republic", "mediterranean", [
    s("valencia", "Valencia", 39.47, -0.38, {
      city: "Valencia",
      pool: ["ESP:Valencia, Castellón, Alicante"],
      ind: 1,
      farm: 2
    }),
    s("murcia", "Murcia", 37.6, -0.98, { city: "Cartagena", pool: ["ESP:Murcia, Albacete"], port: 2, farm: 1 })
  ]),
  t(
    "new-castile",
    "New Castile",
    "spanish-republic",
    "continental",
    [
      s("madrid", "Madrid", 40.42, -3.7, {
        city: "Madrid",
        vc: true,
        pool: ["ESP:Madrid, Guadalajara"],
        ind: 1,
        farm: 1
      }),
      s("toledo", "Toledo", 39.86, -4.02, {
        city: "Toledo",
        pool: ["ESP:Toledo"],
        holder: "nationalist-spain",
        farm: 1
      }),
      s("la-mancha", "La Mancha", 39.3, -3.0, { pool: ["ESP:Ciudad Real, Cuenca"], farm: 1 })
    ],
    { attacker: "nationalist-spain" }
  ),
  t(
    "andalusia",
    "Andalusia",
    "nationalist-spain",
    "mediterranean",
    [
      s("seville", "Seville and Cádiz", 37.39, -5.98, {
        city: "Seville",
        pool: ["ESP:Sevilla, Huelva, Cádiz"],
        port: 2,
        farm: 2
      }),
      s("malaga", "Málaga and Granada", 36.9, -4.0, {
        city: "Málaga",
        pool: ["ESP:Málaga, Granada, Córdoba"],
        farm: 1
      }),
      s("jaen", "Jaén and Almería", 37.3, -2.9, {
        city: "Almería",
        pool: ["ESP:Jaén, Almería"],
        holder: "spanish-republic",
        farm: 1
      })
    ],
    { attacker: "nationalist-spain" }
  ),
  t("old-castile", "Old Castile", "nationalist-spain", "continental", [
    s("valladolid", "Old Castile", 41.65, -4.72, {
      city: "Valladolid",
      pool: ["ESP:Valladolid, Palencia, Burgos, Soria, Segovia, Ávila, La Rioja"],
      farm: 2
    }),
    s("salamanca", "León", 40.97, -5.66, { city: "Salamanca", pool: ["ESP:Salamanca, Zamora, León"], farm: 1 }),
    s("extremadura", "Extremadura", 39.2, -6.4, { city: "Badajoz", pool: ["ESP:Cáceres, Badajoz"], farm: 1 })
  ]),
  t("northern-spain", "Galicia and the Basque Country", "nationalist-spain", "maritime", [
    s("coruna", "Galicia", 43.0, -8.0, {
      city: "El Ferrol",
      pool: ["ESP:La Coruña, Lugo, Orense, Pontevedra"],
      port: 2,
      farm: 1
    }),
    s("oviedo", "Asturias", 43.36, -5.85, {
      city: "Oviedo",
      pool: ["ESP:Asturias, Cantabria"],
      terrain: "mountain",
      ind: 1
    }),
    s("bilbao", "Basque Country and Navarre", 43.0, -2.4, {
      city: "Bilbao",
      pool: ["ESP:Bizkaia, Gipuzkoa, Álava, Navarra"],
      ind: 1,
      farm: 1
    })
  ]),
  t(
    "balearics",
    "Balearic Islands",
    "nationalist-spain",
    "mediterranean",
    [
      s("majorca", "Majorca and Ibiza", 39.57, 2.65, { city: "Palma", pool: ["~ESP:Baleares @ 39.4, 2.3"] }),
      s("minorca", "Minorca", 39.95, 4.05, {
        city: "Mahón",
        pool: ["~ESP:Baleares @ 39.95, 4.1"],
        holder: "spanish-republic"
      })
    ],
    { attacker: "nationalist-spain" }
  ),
  t("spanish-morocco", "Spanish Morocco", "nationalist-spain", "mediterranean", [
    s("tetuan", "Spanish Morocco", 35.57, -5.37, {
      city: "Tetuán",
      pool: ["MAR:Tanger - Tétouan", "ESP:Ceuta, Melilla"]
    }),
    s("canaries", "Canary Islands", 28.12, -15.43, {
      city: "Las Palmas",
      pool: ["ESP:Las Palmas, Santa Cruz de Tenerife"]
    })
  ]),
  t("rio-de-oro", "Río de Oro", "nationalist-spain", "desert", [
    s("villa-cisneros", "Río de Oro", 24.0, -14.5, {
      pool: ["SAH", "MAR:Oued el Dahab, Laâyoune - Boujdour - Sakia El Hamra"]
    })
  ]),

  // The Soviet Union
  t("leningrad", "Leningrad", "soviet-union", "continental", [
    s("leningrad-city", "Leningrad", 59.93, 30.34, {
      city: "Leningrad",
      vc: true,
      pool: ["RUS:City of St. Petersburg", "~RUS:Leningrad @ 59.6, 31.0"],
      port: 2,
      ind: 2,
      farm: 1
    }),
    s("novgorod", "Novgorod and Pskov", 57.9, 30.5, {
      city: "Novgorod",
      pool: ["RUS:Novgorod, Pskov"],
      terrain: "swamp",
      farm: 1
    })
  ]),
  t("soviet-karelia", "Karelia and Murmansk", "soviet-union", "arctic", [
    s("petrozavodsk", "Soviet Karelia", 61.79, 34.36, { pool: ["~RUS:Karelia @ 62.4, 34.0"], terrain: "swamp" }),
    s("murmansk", "Kola", 68.97, 33.07, {
      city: "Murmansk",
      pool: ["~RUS:Murmansk @ 68.0, 35.0", "~RUS:Karelia @ 64.8, 33.0"],
      port: 2
    })
  ]),
  t("archangel", "Archangel", "soviet-union", "arctic", [
    s("arkhangelsk", "Archangel", 64.54, 40.54, { city: "Archangel", pool: ["RUS:Arkhangel'sk, Nenets"], port: 1 }),
    s("vologda", "Vologda", 59.22, 39.89, { pool: ["RUS:Vologda"], terrain: "swamp", farm: 1 }),
    s("komi", "Komi", 63.0, 54.0, { pool: ["RUS:Komi"], terrain: "swamp" })
  ]),
  t("byelorussia", "Byelorussia", "soviet-union", "continental", [
    s("minsk", "Minsk", 53.9, 27.57, { city: "Minsk", vc: true, pool: ["BLR:Minsk, City of Minsk"], ind: 1, farm: 2 }),
    s("vitebsk", "Vitebsk", 55.19, 29.2, { pool: ["BLR:Vitebsk"], farm: 1 }),
    s("gomel", "Polesia", 52.44, 30.2, { city: "Gomel", pool: ["BLR:Gomel, Mogilev"], terrain: "swamp", farm: 1 })
  ]),
  t("smolensk", "Smolensk", "soviet-union", "continental", [
    s("smolensk-city", "Smolensk", 54.78, 32.05, { city: "Smolensk", pool: ["RUS:Smolensk, Tver'"], farm: 2 }),
    s("bryansk", "Bryansk and Orel", 53.24, 34.9, { city: "Bryansk", pool: ["RUS:Bryansk, Kaluga, Orel"], farm: 2 })
  ]),
  t("moscow", "Moscow", "soviet-union", "continental", [
    s("moscow-city", "Moscow", 55.76, 37.62, {
      city: "Moscow",
      vc: true,
      pool: ["RUS:Moskva, Moskovskaya"],
      ind: 4,
      farm: 2
    }),
    s("tula", "Tula and Ryazan", 54.19, 38.6, { city: "Tula", pool: ["RUS:Tula, Ryazan'"], ind: 1, farm: 2 }),
    s("yaroslavl", "Upper Volga", 57.63, 40.5, {
      city: "Yaroslavl",
      pool: ["RUS:Yaroslavl', Ivanovo, Kostroma, Vladimir"],
      ind: 1,
      farm: 2
    })
  ]),
  t("gorky", "Gorky and Kazan", "soviet-union", "continental", [
    s("gorky-city", "Gorky", 56.33, 44.0, { city: "Gorky", pool: ["RUS:Nizhegorod, Mordovia"], ind: 2, farm: 2 }),
    s("kazan", "Tatarstan", 55.79, 49.11, {
      city: "Kazan",
      pool: ["RUS:Tatarstan, Chuvash, Mariy-El, Kirov, Udmurt"],
      farm: 2
    })
  ]),
  t("kiev", "Kiev", "soviet-union", "continental", [
    s("kiev-city", "Kiev", 50.45, 30.52, {
      city: "Kiev",
      vc: true,
      pool: ["UKR:Kiev, Kiev City, Zhytomyr, Chernihiv, Cherkasy"],
      ind: 2,
      farm: 3
    }),
    s("vinnitsa", "Podolia", 49.23, 28.47, { city: "Vinnitsa", pool: ["UKR:Vinnytsya, Khmel'nyts'kyy"], farm: 2 })
  ]),
  t("southern-ukraine", "Southern Ukraine", "soviet-union", "continental", [
    s("odessa", "Odessa", 46.48, 30.73, {
      city: "Odessa",
      pool: ["UKR:Odessa, Mykolayiv, Kirovohrad"],
      port: 2,
      ind: 1,
      farm: 2
    }),
    s("crimea", "Crimea", 44.95, 34.1, {
      city: "Sevastopol",
      pool: ["RUS:Crimea, Sevastopol", "UKR:Kherson"],
      port: 2,
      farm: 1
    })
  ]),
  t("eastern-ukraine", "Eastern Ukraine", "soviet-union", "continental", [
    s("kharkov", "Kharkov", 49.99, 36.23, { city: "Kharkov", pool: ["UKR:Kharkiv, Sumy, Poltava"], ind: 2, farm: 2 }),
    s("dnepropetrovsk", "Dnieper Bend", 48.0, 35.1, {
      city: "Zaporozhye",
      pool: ["UKR:Dnipropetrovs'k, Zaporizhzhya"],
      ind: 1,
      farm: 2
    }),
    s("stalino", "Donbas", 48.4, 38.4, { city: "Stalino", pool: ["UKR:Donets'k, Luhans'k"], ind: 2, farm: 1 })
  ]),
  t("black-earth", "Kursk and Voronezh", "soviet-union", "continental", [
    s("kursk", "Kursk", 51.73, 36.19, { city: "Kursk", pool: ["RUS:Kursk, Belgorod"], farm: 2 }),
    s("voronezh", "Voronezh", 51.67, 39.9, { city: "Voronezh", pool: ["RUS:Voronezh, Lipetsk, Tambov"], farm: 2 })
  ]),
  t("lower-volga", "Lower Volga", "soviet-union", "continental", [
    s("stalingrad", "Stalingrad", 48.71, 44.51, {
      city: "Stalingrad",
      vc: true,
      pool: ["RUS:Volgograd"],
      ind: 2,
      farm: 1
    }),
    s("rostov", "Rostov", 47.6, 40.6, { city: "Rostov", pool: ["RUS:Rostov"], farm: 2 }),
    s("saratov", "Saratov", 51.53, 46.03, { city: "Saratov", pool: ["RUS:Saratov, Penza"], farm: 2 }),
    s("astrakhan", "Astrakhan", 46.35, 47.0, { city: "Astrakhan", pool: ["RUS:Astrakhan', Kalmyk"] })
  ]),
  t("north-caucasus", "North Caucasus", "soviet-union", "continental", [
    s("krasnodar", "Kuban", 45.04, 38.98, { city: "Novorossiysk", pool: ["RUS:Krasnodar, Adygey"], farm: 2 }),
    s("stavropol", "Stavropol", 45.04, 42.5, { pool: ["RUS:Stavropol', Karachay-Cherkess, Kabardin-Balkar"], farm: 2 }),
    s("grozny", "Chechnya and Dagestan", 43.0, 46.0, {
      city: "Grozny",
      pool: ["RUS:Chechnya, Ingush, North Ossetia, Dagestan"],
      terrain: "mountain",
      oil: 1
    })
  ]),
  t("transcaucasia", "Transcaucasia", "soviet-union", "continental", [
    s("baku", "Azerbaijan", 40.41, 49.87, { city: "Baku", vc: true, pool: ["AZE"], ind: 1, oil: 4 }),
    s("tbilisi", "Georgia", 41.72, 44.79, { city: "Tbilisi", pool: ["GEO"], terrain: "mountain", farm: 1 }),
    s("yerevan", "Armenia", 40.18, 44.51, { pool: ["ARM"], terrain: "mountain", farm: 1 })
  ]),
  t("kuibyshev", "Middle Volga", "soviet-union", "continental", [
    s("kuibyshev-city", "Kuibyshev", 53.2, 50.15, {
      city: "Kuibyshev",
      pool: ["RUS:Samara, Ul'yanovsk"],
      ind: 1,
      farm: 2
    }),
    s("orenburg", "Orenburg", 51.77, 55.1, { pool: ["RUS:Orenburg"], farm: 1 })
  ]),
  t("urals", "Urals", "soviet-union", "continental", [
    s("sverdlovsk", "Sverdlovsk", 56.84, 60.61, {
      city: "Sverdlovsk",
      pool: ["RUS:Sverdlovsk, Perm'"],
      ind: 2,
      farm: 1
    }),
    s("chelyabinsk", "Chelyabinsk", 55.16, 61.4, {
      city: "Magnitogorsk",
      pool: ["RUS:Chelyabinsk, Kurgan"],
      ind: 2,
      farm: 1
    }),
    s("ufa", "Bashkiria", 54.73, 55.97, { city: "Ufa", pool: ["RUS:Bashkortostan"], farm: 1 })
  ]),
  t("western-siberia", "Western Siberia", "soviet-union", "continental", [
    s("omsk", "Omsk", 54.99, 73.37, {
      city: "Omsk",
      pool: ["RUS:Omsk, Tyumen', Khanty-Mansiy, Yamal-Nenets"],
      farm: 1
    }),
    s("novosibirsk", "Novosibirsk", 55.03, 82.92, {
      city: "Novosibirsk",
      pool: ["RUS:Novosibirsk, Tomsk, Altay, Gorno-Altay, Kemerovo"],
      ind: 1,
      farm: 1
    })
  ]),
  t("central-siberia", "Central Siberia", "soviet-union", "continental", [
    s("krasnoyarsk", "Krasnoyarsk", 56.01, 92.87, { city: "Krasnoyarsk", pool: ["RUS:Krasnoyarsk, Khakass, Tuva"] }),
    s("irkutsk", "Irkutsk", 52.29, 104.28, { city: "Irkutsk", pool: ["RUS:Irkutsk, Buryat"] })
  ]),
  t("yakutia", "Yakutia", "soviet-union", "arctic", [
    s("yakutsk", "Yakutia", 62.03, 129.73, { pool: ["RUS:Sakha (Yakutia)"] })
  ]),
  t("transbaikalia", "Transbaikalia", "soviet-union", "continental", [
    s("chita", "Chita", 52.03, 113.5, { city: "Chita", pool: ["RUS:Chita"] })
  ]),
  t("soviet-far-east", "Soviet Far East", "soviet-union", "continental", [
    s("khabarovsk", "Amur", 48.48, 135.07, { city: "Khabarovsk", pool: ["RUS:Khabarovsk, Yevrey, Amur"] }),
    s("vladivostok", "Primorye", 43.12, 131.89, {
      city: "Vladivostok",
      vc: true,
      pool: ["RUS:Primor'ye"],
      port: 2,
      ind: 1
    })
  ]),
  t("kamchatka", "Kamchatka", "soviet-union", "arctic", [
    s("petropavlovsk", "Kamchatka", 53.04, 158.65, {
      pool: ["RUS:Kamchatka, Maga Buryatdan, Chukchi Autonomous Okrug"]
    })
  ]),
  t("north-sakhalin", "Northern Sakhalin", "soviet-union", "arctic", [
    s("okha", "Northern Sakhalin", 52.0, 142.9, { pool: ["~RUS:Sakhalin @ 51.5, 142.8"] })
  ]),
  t("kazakhstan", "Kazakhstan", "soviet-union", "desert", [
    s("karaganda", "Karaganda", 49.8, 73.1, { pool: ["KAZ", "KAB"] }),
    s("alma-ata", "Semirechye", 43.24, 76.95, { city: "Alma-Ata", pool: ["KAZ"], farm: 1 }),
    s("aktyubinsk", "Western Kazakhstan", 48.0, 55.0, { pool: ["KAZ"] })
  ]),
  t("turkestan", "Turkestan", "soviet-union", "desert", [
    s("tashkent", "Uzbekistan", 41.3, 69.24, {
      city: "Tashkent",
      pool: ["UZB", "KGZ", "TJK", "KAZ:South Kazakhstan, Qyzylorda"],
      farm: 2
    }),
    s("ashkhabad", "Turkmenistan", 38.5, 58.4, { city: "Ashkhabad", pool: ["TKM"] })
  ]),
  t("mongolia", "Mongolia", "soviet-union", "continental", [
    s("ulan-bator", "Central Mongolia", 47.89, 106.91, { city: "Ulan Bator", pool: ["MNG"] }),
    s("khovd", "Western Mongolia", 48.0, 93.0, { pool: ["MNG"], terrain: "mountain" }),
    s("choibalsan", "Eastern Mongolia", 47.0, 114.5, { pool: ["MNG"] })
  ]),

  // Persia and the Middle East
  t("northern-persia", "Northern Persia", "iran", "desert", [
    s("tehran", "Tehran", 35.69, 51.39, {
      city: "Tehran",
      vc: true,
      pool: ["IRN"],
      terrain: "mountain",
      ind: 1,
      farm: 1
    }),
    s("tabriz", "Persian Azerbaijan", 38.08, 46.29, { city: "Tabriz", pool: ["IRN"], terrain: "mountain", farm: 1 }),
    s("meshed", "Khorasan", 35.5, 59.0, { city: "Meshed", pool: ["IRN"] })
  ]),
  t("southern-persia", "Southern Persia", "iran", "desert", [
    s("isfahan", "Isfahan and Fars", 31.5, 53.0, { city: "Isfahan", pool: ["IRN"], terrain: "mountain", farm: 1 }),
    s("abadan", "Khuzestan", 31.0, 49.0, {
      city: "Abadan",
      pool: ["IRN:Khuzestan, Kohgiluyeh and Buyer Ahmad, Ilam, Bushehr"],
      oil: 4
    })
  ]),
  t("iraq", "Iraq", "united-kingdom", "desert", [
    s("baghdad", "Baghdad", 33.31, 44.36, { city: "Baghdad", pool: ["IRQ"], farm: 1 }),
    s("basra", "Basra", 30.51, 47.78, { city: "Basra", pool: ["IRQ", "KWT"], oil: 1 }),
    s("mosul", "Mosul and Kirkuk", 35.9, 43.6, { city: "Mosul", pool: ["IRQ"], oil: 1 })
  ]),
  t("syria", "Syria and Lebanon", "france", "desert", [
    s("damascus", "Damascus", 33.51, 36.29, { city: "Damascus", pool: ["SYR"], farm: 1 }),
    s("aleppo", "Aleppo", 36.2, 37.13, { city: "Aleppo", pool: ["SYR", "TUR:Hatay"], farm: 1 }),
    s("beirut", "Lebanon", 33.89, 35.6, { city: "Beirut", pool: ["LBN"], terrain: "mountain" })
  ]),
  t("palestine", "Palestine and Transjordan", "united-kingdom", "desert", [
    s("haifa", "Palestine", 32.3, 34.9, { city: "Haifa", pool: ["ISR", "PSX"], port: 2 }),
    s("amman", "Transjordan", 31.0, 36.5, { city: "Amman", pool: ["JOR"] })
  ]),
  t("aden", "Aden", "united-kingdom", "desert", [
    s("aden-port", "Aden", 12.79, 45.03, { city: "Aden", pool: ["YEM:`Adan, Lahij, Abyan"], port: 2 })
  ]),

  // Africa
  t("egypt", "Egypt", "united-kingdom", "desert", [
    s("cairo", "Cairo", 30.04, 31.24, { city: "Cairo", vc: true, pool: ["EGY"], farm: 2 }),
    s("alexandria", "Alexandria", 31.2, 29.92, {
      city: "Alexandria",
      pool: ["EGY:Al Iskandariyah, Al Buhayrah"],
      port: 2,
      farm: 1
    }),
    s("suez", "Suez Canal", 30.6, 32.3, {
      city: "Port Said",
      pool: ["EGY:As Suways, Al Isma`iliyah, Bur Sa`id, Shamal Sina', Janub Sina'"],
      port: 2
    }),
    s("upper-egypt", "Upper Egypt", 25.5, 31.0, {
      city: "Aswan",
      pool: ["EGY:Aswan, Qina, Luxor, Suhaj, Al Bahr al Ahmar, Al Wadi at Jadid, Asyut"],
      farm: 1
    })
  ]),
  t("western-desert", "Western Desert", "united-kingdom", "desert", [
    s("mersa-matruh", "Western Desert", 30.0, 27.0, { city: "Mersa Matruh", pool: ["EGY:Matruh"] })
  ]),
  t("sudan", "Anglo-Egyptian Sudan", "united-kingdom", "tropical", [
    s("khartoum", "Khartoum", 15.5, 32.56, { city: "Khartoum", pool: ["SDN"] }),
    s("port-sudan", "Red Sea Hills", 19.62, 37.22, { pool: ["SDN:Red Sea, Kassala"] }),
    s("darfur", "Kordofan and Darfur", 13.0, 27.0, { pool: ["SDN"] }),
    s("juba", "Southern Sudan", 7.0, 31.0, { pool: ["SDS"], terrain: "swamp" })
  ]),
  t("british-somaliland", "British Somaliland", "united-kingdom", "tropical", [
    s("berbera", "Somaliland", 10.44, 45.01, { pool: ["SOL"] })
  ]),
  t("djibouti", "French Somaliland", "france", "tropical", [
    s("djibouti-port", "Djibouti", 11.59, 43.15, { city: "Djibouti", pool: ["DJI"], port: 2 })
  ]),
  t("tunisia", "Tunisia", "france", "mediterranean", [
    s("tunis", "Tunis", 36.81, 10.18, { city: "Bizerte", pool: ["TUN"], port: 2, farm: 1 }),
    s("sfax", "Southern Tunisia", 34.0, 9.5, { pool: ["TUN"] })
  ]),
  t("algeria", "Algeria", "france", "mediterranean", [
    s("algiers", "Algiers", 36.75, 3.06, { city: "Algiers", pool: ["DZA"], farm: 2 }),
    s("oran", "Oran", 35.4, -0.8, { city: "Oran", pool: ["DZA"], port: 2, farm: 1 }),
    s("constantine", "Constantine", 36.2, 6.6, { city: "Constantine", pool: ["DZA"], farm: 1 }),
    s("algerian-sahara", "Algerian Sahara", 27.0, 3.0, {
      pool: ["DZA:Adrar, Tamanghasset, Tindouf, Béchar, Ouargla, Illizi, Ghardaïa, El Oued"]
    })
  ]),
  t("morocco", "French Morocco", "france", "mediterranean", [
    s("casablanca", "Casablanca", 33.3, -7.3, { city: "Casablanca", pool: ["MAR"], port: 2, farm: 1 }),
    s("fez", "Fez", 34.03, -4.5, { city: "Fez", pool: ["MAR"], terrain: "mountain", farm: 1 }),
    s("marrakesh", "Marrakesh", 30.8, -7.5, { city: "Marrakesh", pool: ["MAR"], terrain: "mountain" })
  ]),
  t("senegal", "Senegal and Mauritania", "france", "tropical", [
    s("dakar", "Senegal", 14.69, -16.0, { city: "Dakar", pool: ["SEN", "GMB"], port: 2 }),
    s("mauritania", "Mauritania", 20.0, -11.0, { pool: ["MRT"] })
  ]),
  t("french-sudan", "French Sudan and Niger", "france", "tropical", [
    s("bamako", "French Sudan", 14.0, -5.0, { city: "Bamako", pool: ["MLI", "BFA"] }),
    s("niamey", "Niger", 16.0, 8.0, { pool: ["NER"] })
  ]),
  t("ivory-coast", "Guinea and the Ivory Coast", "france", "tropical", [
    s("abidjan", "Ivory Coast", 7.0, -5.0, { city: "Abidjan", pool: ["CIV"] }),
    s("conakry", "French Guinea", 10.5, -11.0, { pool: ["GIN"] }),
    s("dahomey", "Dahomey and Togo", 8.0, 1.8, { city: "Porto-Novo", pool: ["BEN", "TGO"] })
  ]),
  t("french-equatorial-africa", "French Equatorial Africa", "france", "tropical", [
    s("brazzaville", "Middle Congo and Gabon", -1.0, 13.0, { city: "Brazzaville", pool: ["COG", "GAB"] }),
    s("douala", "Cameroun", 5.0, 12.0, { city: "Douala", pool: ["CMR"] }),
    s("bangui", "Ubangi-Shari", 6.5, 20.5, { pool: ["CAF"] }),
    s("fort-lamy", "Chad", 15.0, 18.5, { pool: ["TCD"] })
  ]),
  t("madagascar", "Madagascar", "france", "tropical", [
    s("tananarive", "Madagascar", -18.88, 47.51, { city: "Tananarive", pool: ["MDG"] }),
    s("diego-suarez", "Diego-Suarez", -13.5, 49.0, { pool: ["MDG"], port: 2 })
  ]),
  t("nigeria", "Nigeria", "united-kingdom", "tropical", [
    s("lagos", "Southern Nigeria", 7.0, 5.0, { city: "Lagos", pool: ["NGA"], farm: 1 }),
    s("kano", "Northern Nigeria", 11.5, 8.5, { city: "Kano", pool: ["NGA"], farm: 1 })
  ]),
  t("gold-coast", "Gold Coast and Sierra Leone", "united-kingdom", "tropical", [
    s("accra", "Gold Coast", 7.0, -1.2, { city: "Accra", pool: ["GHA"] }),
    s("freetown", "Sierra Leone", 8.48, -12.5, { city: "Freetown", pool: ["SLE"], port: 2 })
  ]),
  t("kenya", "Kenya and Uganda", "united-kingdom", "tropical", [
    s("nairobi", "Kenya", -1.0, 37.5, { city: "Mombasa", pool: ["KEN"], port: 2, farm: 1 }),
    s("kampala", "Uganda", 1.5, 32.5, { pool: ["UGA"], farm: 1 })
  ]),
  t("tanganyika", "Tanganyika", "united-kingdom", "tropical", [
    s("dar-es-salaam", "Tanganyika", -6.5, 36.0, { city: "Dar es Salaam", pool: ["TZA"] })
  ]),
  t("rhodesia", "The Rhodesias", "united-kingdom", "southern", [
    s("salisbury", "Southern Rhodesia", -19.0, 30.0, { city: "Salisbury", pool: ["ZWE", "BWA"] }),
    s("lusaka", "Northern Rhodesia and Nyasaland", -13.5, 28.5, { pool: ["ZMB", "MWI"] })
  ]),
  t("south-africa", "South Africa", "united-kingdom", "southern", [
    s("johannesburg", "Transvaal", -26.2, 28.05, {
      city: "Johannesburg",
      pool: ["ZAF", "LSO", "SWZ"],
      ind: 2,
      farm: 1
    }),
    s("cape-town", "Cape Province", -32.0, 20.5, {
      city: "Cape Town",
      pool: ["ZAF:Western Cape, Northern Cape"],
      port: 2,
      farm: 1
    }),
    s("durban", "Natal", -29.86, 30.5, { city: "Durban", pool: ["ZAF:KwaZulu-Natal, Eastern Cape"], port: 2, farm: 1 })
  ]),
  t("south-west-africa", "South West Africa", "united-kingdom", "southern", [
    s("windhoek", "South West Africa", -22.56, 17.07, { pool: ["NAM"] })
  ]),
  t("congo", "Belgian Congo", "belgium", "tropical", [
    s("leopoldville", "Lower Congo", -4.32, 17.0, { city: "Léopoldville", pool: ["COD"] }),
    s("stanleyville", "Upper Congo", 1.5, 25.0, { city: "Stanleyville", pool: ["COD", "RWA", "BDI"] })
  ]),
  t("katanga", "Katanga", "belgium", "tropical", [
    s("elisabethville", "Katanga", -9.0, 26.5, { city: "Élisabethville", pool: ["COD"], ind: 1 })
  ]),

  // India and South-East Asia
  t("northwest-india", "Northwest India", "united-kingdom", "desert", [
    s("lahore", "Punjab", 31.0, 74.0, {
      city: "Lahore",
      pool: ["PAK:Punjab, F.C.T.", "IND:Punjab, Haryana, Chandigarh, Himachal Pradesh"],
      farm: 2
    }),
    s("peshawar", "North-West Frontier", 34.01, 71.58, {
      city: "Peshawar",
      pool: ["PAK:K.P., F.A.T.A., Northern Areas, Azad Kashmir", "IND:Jammu and Kashmir, Ladakh"],
      terrain: "mountain"
    }),
    s("karachi", "Sind and Baluchistan", 26.5, 66.5, { city: "Karachi", pool: ["PAK:Sind, Baluchistan"] })
  ]),
  t("northern-india", "Northern India", "united-kingdom", "tropical", [
    s("delhi", "Delhi", 28.61, 77.21, {
      city: "Delhi",
      vc: true,
      pool: ["IND:Delhi, Uttar Pradesh, Uttarakhand"],
      farm: 3
    }),
    s("jaipur", "Rajputana", 26.91, 73.5, { pool: ["IND:Rajasthan"], farm: 1 })
  ]),
  t("bengal", "Bengal and Assam", "united-kingdom", "tropical", [
    s("calcutta", "Bengal", 22.57, 88.36, {
      city: "Calcutta",
      vc: true,
      pool: ["IND:West Bengal", "BGD"],
      port: 2,
      ind: 2,
      farm: 3
    }),
    s("patna", "Bihar and Orissa", 24.0, 85.5, { city: "Patna", pool: ["IND:Bihar, Jharkhand, Odisha"], farm: 2 }),
    s("assam", "Assam", 26.14, 92.5, {
      pool: ["IND:Assam, Arunachal Pradesh, Nagaland, Manipur, Mizoram, Tripura, Meghalaya, Sikkim"],
      terrain: "mountain"
    })
  ]),
  t("western-india", "Western India", "united-kingdom", "tropical", [
    s("bombay", "Bombay", 19.08, 72.88, {
      city: "Bombay",
      pool: ["IND:Maharashtra, Gujarat, Dadra and Nagar Haveli and Daman and Diu, Goa"],
      port: 2,
      ind: 2,
      farm: 2
    }),
    s("nagpur", "Central Provinces", 22.5, 79.5, {
      city: "Nagpur",
      pool: ["IND:Madhya Pradesh, Chhattisgarh"],
      farm: 2
    }),
    s("hyderabad", "Deccan", 17.39, 78.49, { city: "Hyderabad", pool: ["IND:Telangana"], farm: 2 })
  ]),
  t("southern-india", "Southern India", "united-kingdom", "tropical", [
    s("madras", "Madras", 13.08, 79.8, {
      city: "Madras",
      pool: ["IND:Tamil Nadu, Andhra Pradesh, Puducherry"],
      port: 2,
      farm: 2
    }),
    s("bangalore", "Mysore and Travancore", 12.5, 76.0, {
      city: "Bangalore",
      pool: ["IND:Karnataka, Kerala, Lakshadweep"],
      farm: 2
    })
  ]),
  t("ceylon", "Ceylon", "united-kingdom", "tropical", [
    s("colombo", "Ceylon", 7.5, 80.7, { city: "Colombo", pool: ["LKA"], port: 2, farm: 1 })
  ]),
  t("andaman-islands", "Andaman Islands", "united-kingdom", "tropical", [
    s("port-blair", "Andaman Islands", 11.62, 92.73, { pool: ["IND:Andaman and Nicobar"] })
  ]),
  t("burma", "Burma", "united-kingdom", "tropical", [
    s("rangoon", "Lower Burma", 17.5, 96.0, { city: "Rangoon", pool: ["MMR"], port: 2, farm: 2, oil: 1 }),
    s("mandalay", "Upper Burma", 21.98, 95.5, { city: "Mandalay", pool: ["MMR"], farm: 1 }),
    s("myitkyina", "Northern Burma", 25.38, 97.4, { pool: ["MMR:Kachin"], terrain: "mountain" })
  ]),
  t("malaya", "Malaya", "united-kingdom", "tropical", [
    s("singapore", "Singapore and Johore", 1.9, 103.5, {
      city: "Singapore",
      vc: true,
      pool: ["SGP", "MYS:Johor, Melaka, Negeri Sembilan, Pahang"],
      port: 2,
      ind: 1
    }),
    s("kuala-lumpur", "Federated Malay States", 4.5, 101.3, {
      city: "Kuala Lumpur",
      pool: ["MYS:Perlis, Kedah, Kelantan, Perak, Pulau Pinang, Selangor, Terengganu, Kuala Lumpur, Putrajaya"],
      farm: 1
    })
  ]),
  t("british-borneo", "British Borneo", "united-kingdom", "tropical", [
    s("kuching", "Sarawak and Brunei", 2.5, 113.0, { city: "Kuching", pool: ["MYS:Sarawak", "BRN"] }),
    s("jesselton", "North Borneo", 5.3, 117.0, { pool: ["MYS:Sabah, Labuan"] })
  ]),
  t(
    "hong-kong",
    "Hong Kong",
    "united-kingdom",
    "tropical",
    [s("hong-kong-island", "Hong Kong", 22.3, 114.17, { city: "Hong Kong", pool: ["HKG"], port: 2 })],
    { enclave: true }
  ),
  t("siam", "Siam", "thailand", "tropical", [
    s("bangkok", "Bangkok", 13.76, 100.5, { city: "Bangkok", vc: true, pool: ["THA"], farm: 2 }),
    s("korat", "Isan", 15.8, 103.0, { city: "Korat", pool: ["THA"], farm: 1 }),
    s("chiang-mai", "Northern Siam", 18.5, 99.5, { city: "Chiang Mai", pool: ["THA"], terrain: "mountain" })
  ]),
  t("southern-siam", "Southern Siam", "thailand", "tropical", [
    s("songkhla", "Southern Siam", 8.5, 99.5, {
      city: "Songkhla",
      pool: [
        "THA:Satun, Songkhla, Yala, Narathiwat, Pattani, Phatthalung, Trang, Krabi, Phangnga, Phuket, Nakhon Si Thammarat, Surat Thani, Ranong, Chumphon"
      ]
    })
  ]),
  t("tonkin", "Tonkin", "france", "tropical", [
    s("hanoi", "Tonkin", 21.5, 105.5, { city: "Hanoi", pool: ["VNM"], farm: 2 }),
    s("haiphong", "Haiphong", 20.86, 106.68, {
      city: "Haiphong",
      pool: ["VNM:Hải Phòng, Quảng Ninh, Thái Bình, Nam Định"],
      port: 2
    })
  ]),
  t("annam", "Annam and Laos", "france", "tropical", [
    s("hue", "Annam", 15.0, 108.5, { city: "Huế", pool: ["VNM"], terrain: "mountain", farm: 1 }),
    s("vientiane", "Laos", 18.5, 103.0, { city: "Vientiane", pool: ["LAO"], terrain: "mountain" })
  ]),
  t("cochinchina", "Cochinchina and Cambodia", "france", "tropical", [
    s("saigon", "Cochinchina", 10.5, 106.2, { city: "Saigon", pool: ["VNM"], port: 2, farm: 2 }),
    s("phnom-penh", "Cambodia", 12.5, 104.9, { city: "Phnom Penh", pool: ["KHM"], farm: 1 })
  ]),
  t("java", "Java", "netherlands", "tropical", [
    s("batavia", "West Java", -6.5, 107.0, {
      city: "Batavia",
      vc: true,
      pool: ["IDN:Jakarta Raya, Banten, Jawa Barat"],
      port: 2,
      farm: 2
    }),
    s("surabaya", "East Java", -7.5, 111.5, {
      city: "Surabaya",
      pool: ["IDN:Jawa Timur, Jawa Tengah, Yogyakarta, Bali, Nusa Tenggara Barat"],
      port: 2,
      ind: 1,
      farm: 2
    })
  ]),
  t("sumatra", "Sumatra", "netherlands", "tropical", [
    s("palembang", "Southern Sumatra", -3.0, 104.0, {
      city: "Palembang",
      pool: ["IDN:Sumatera Selatan, Jambi, Bengkulu, Lampung, Bangka-Belitung, Kepulauan Riau, Riau"],
      oil: 3
    }),
    s("medan", "Northern Sumatra", 2.5, 98.8, {
      city: "Medan",
      pool: ["IDN:Sumatera Utara, Aceh, Sumatera Barat"],
      farm: 1
    })
  ]),
  t("dutch-borneo", "Dutch Borneo", "netherlands", "tropical", [
    s("balikpapan", "East Borneo", -1.0, 116.0, {
      city: "Balikpapan",
      pool: ["IDN:Kalimantan Timur, Kalimantan Selatan"],
      oil: 2
    }),
    s("pontianak", "West Borneo", -0.5, 111.5, { pool: ["IDN:Kalimantan Barat, Kalimantan Tengah"] })
  ]),
  t("celebes", "Celebes", "netherlands", "tropical", [
    s("makassar", "Southern Celebes", -3.5, 120.0, {
      city: "Makassar",
      pool: ["IDN:Sulawesi Selatan, Sulawesi Tenggara, Sulawesi Barat, Sulawesi Tengah"]
    }),
    s("menado", "Northern Celebes", 0.8, 123.5, { pool: ["IDN:Sulawesi Utara, Gorontalo, Maluku Utara"] })
  ]),
  t("moluccas", "Moluccas and Timor", "netherlands", "tropical", [
    s("ambon", "Moluccas", -3.7, 128.17, { city: "Ambon", pool: ["IDN:Maluku"] }),
    s("kupang", "Timor and the Lesser Sundas", -9.5, 121.0, { pool: ["IDN:Nusa Tenggara Timur"] })
  ]),
  t("dutch-new-guinea", "Dutch New Guinea", "netherlands", "tropical", [
    s("hollandia", "Dutch New Guinea", -4.0, 138.0, {
      city: "Hollandia",
      pool: ["IDN:Papua, Papua Barat"],
      terrain: "swamp"
    })
  ]),

  // China, 1 January 1938
  t("manchuria", "Manchukuo", "japan", "continental", [
    s("mukden", "Fengtien", 41.8, 123.43, {
      city: "Mukden",
      vc: true,
      pool: ["CHN:Liaoning"],
      port: 2,
      ind: 2,
      farm: 2
    }),
    s("hsinking", "Kirin", 43.82, 125.9, { city: "Hsinking", pool: ["CHN:Jilin"], ind: 1, farm: 2 }),
    s("jehol", "Jehol", 42.3, 118.9, {
      city: "Chengde",
      pool: ["~CHN:Inner Mongol @ 43.0, 119.5"],
      terrain: "mountain"
    })
  ]),
  t("northern-manchuria", "Northern Manchuria", "japan", "continental", [
    s("harbin", "Heilungkiang", 46.5, 127.5, { city: "Harbin", pool: ["CHN:Heilongjiang"], ind: 1, farm: 2 }),
    s("hailar", "Hsingan", 49.21, 119.73, { pool: ["~CHN:Inner Mongol @ 48.5, 120.5"] })
  ]),
  t("mengjiang", "Mengjiang", "japan", "continental", [
    s("kalgan", "Chahar", 41.5, 114.5, { city: "Kalgan", pool: ["~CHN:Inner Mongol @ 43.5, 115.0"] }),
    s("kweisui", "Suiyuan", 41.0, 110.5, { city: "Paotow", pool: ["~CHN:Inner Mongol @ 41.3, 110.8"] })
  ]),
  t("north-china", "North China", "japan", "continental", [
    s("peiping", "Hopei", 39.0, 116.0, {
      city: "Peiping",
      vc: true,
      pool: ["CHN:Beijing, Hebei, Tianjin"],
      port: 1,
      ind: 1,
      farm: 3
    }),
    s("tsinan", "Shantung", 36.4, 118.2, { city: "Tsingtao", pool: ["CHN:Shandong"], port: 2, ind: 1, farm: 3 })
  ]),
  t(
    "shansi",
    "Shansi",
    "japan",
    "continental",
    [
      s("taiyuan", "Northern Shansi", 38.5, 112.5, {
        city: "Taiyuan",
        pool: ["~CHN:Shanxi @ 38.6, 112.5"],
        terrain: "mountain",
        ind: 1
      }),
      s("linfen", "Southern Shansi", 36.0, 111.7, {
        pool: ["~CHN:Shanxi @ 35.9, 111.7"],
        terrain: "mountain",
        holder: "china",
        farm: 1
      })
    ],
    { attacker: "japan" }
  ),
  t("kiangsu", "Kiangsu", "japan", "continental", [
    s("shanghai", "Shanghai", 31.4, 121.0, {
      city: "Shanghai",
      vc: true,
      pool: ["CHN:Shanghai", "~CHN:Jiangsu @ 31.5, 120.6", "~CHN:Zhejiang @ 30.6, 120.4"],
      port: 2,
      ind: 2,
      farm: 2
    }),
    s("nanking", "Nanking", 32.06, 118.8, { city: "Nanking", vc: true, pool: ["~CHN:Jiangsu @ 32.6, 119.3"], farm: 2 })
  ]),
  t("central-plains", "Honan and Anhwei", "china", "continental", [
    s("chengchow", "Honan", 34.0, 113.6, { city: "Chengchow", pool: ["CHN:Henan"], farm: 3 }),
    s("hofei", "Anhwei", 31.82, 117.23, { city: "Anking", pool: ["CHN:Anhui"], farm: 2 }),
    s("hsuchow", "Northern Kiangsu", 34.26, 117.5, { city: "Hsuchow", pool: ["~CHN:Jiangsu @ 34.0, 118.6"], farm: 2 })
  ]),
  t("hupeh", "Hupeh and Hunan", "china", "continental", [
    s("hankow", "Hupeh", 30.59, 114.3, { city: "Hankow", vc: true, pool: ["CHN:Hubei"], ind: 1, farm: 2 }),
    s("changsha", "Hunan", 27.5, 111.9, { city: "Changsha", pool: ["CHN:Hunan"], farm: 3 })
  ]),
  t("kiangsi", "Kiangsi and Fukien", "china", "continental", [
    s("nanchang", "Kiangsi", 27.6, 115.8, { city: "Nanchang", pool: ["CHN:Jiangxi"], farm: 2 }),
    s("foochow", "Fukien", 26.07, 118.5, { city: "Amoy", pool: ["CHN:Fujian"], terrain: "mountain", farm: 1 }),
    s("wenchow", "Southern Chekiang", 28.6, 120.0, {
      city: "Ningpo",
      pool: ["~CHN:Zhejiang @ 28.8, 120.0"],
      terrain: "mountain",
      farm: 1
    })
  ]),
  t("south-china", "Kwangtung and Kwangsi", "china", "tropical", [
    s("kwangtung", "Kwangtung", 23.5, 113.5, {
      city: "Canton",
      vc: true,
      pool: ["CHN:Guangdong"],
      port: 2,
      ind: 1,
      farm: 3
    }),
    s("kweilin", "Kwangsi", 23.8, 108.8, { city: "Kweilin", pool: ["CHN:Guangxi"], terrain: "mountain", farm: 1 }),
    s("hainan", "Hainan", 19.2, 109.7, { pool: ["CHN:Hainan, Paracel Islands"], terrain: "mountain" })
  ]),
  t("szechwan", "Szechwan", "china", "continental", [
    s("chungking", "Eastern Szechwan", 29.56, 106.55, {
      city: "Chungking",
      vc: true,
      pool: ["CHN:Chongqing", "~CHN:Sichuan @ 30.5, 105.6"],
      ind: 1,
      farm: 3
    }),
    s("chengtu", "Western Szechwan", 30.57, 103.6, { city: "Chengtu", pool: ["~CHN:Sichuan @ 30.7, 103.0"], farm: 2 }),
    s("sikang", "Sikang", 31.0, 100.5, { city: "Kangting", pool: ["~CHN:Sichuan @ 31.5, 100.3"], terrain: "mountain" })
  ]),
  t("southwest-china", "Yunnan and Kweichow", "china", "tropical", [
    s("kunming", "Yunnan", 25.04, 101.8, { city: "Kunming", pool: ["CHN:Yunnan"], terrain: "mountain", farm: 1 }),
    s("kweiyang", "Kweichow", 26.65, 106.63, { city: "Kweiyang", pool: ["CHN:Guizhou"], terrain: "mountain", farm: 1 })
  ]),
  t("northwest-china", "Shensi and Kansu", "china", "continental", [
    s("sian", "Shensi", 35.0, 109.0, { city: "Sian", pool: ["CHN:Shaanxi"], farm: 2 }),
    s("lanchow", "Kansu", 37.5, 102.5, { city: "Lanchow", pool: ["CHN:Gansu"], terrain: "mountain", farm: 1 }),
    s("ninghsia", "Ninghsia and the Ordos", 39.0, 106.0, { pool: ["CHN:Ningxia", "~CHN:Inner Mongol @ 40.0, 105.5"] }),
    s("sining", "Tsinghai", 35.5, 97.0, { pool: ["CHN:Qinghai"], terrain: "mountain" })
  ]),
  t("sinkiang", "Sinkiang", "china", "desert", [
    s("urumchi", "Dzungaria", 44.5, 86.0, { city: "Urumchi", pool: ["~CHN:Xinjiang @ 44.5, 86.0"] }),
    s("kashgar", "Kashgaria", 38.5, 80.0, {
      city: "Kashgar",
      pool: ["~CHN:Xinjiang @ 38.0, 81.0"],
      terrain: "mountain"
    })
  ]),

  // Japan and its empire
  t("eastern-honshu", "Eastern Honshu", "japan", "maritime", [
    s("tokyo", "Kantō", 35.68, 139.69, { city: "Tokyo", vc: true, pool: ["JPN"], port: 2, ind: 5, farm: 2 }),
    s("sendai", "Tōhoku", 39.0, 140.6, { city: "Sendai", pool: ["JPN"], farm: 2 })
  ]),
  t("western-honshu", "Western Honshu", "japan", "maritime", [
    s("osaka", "Kansai", 34.69, 135.5, { city: "Osaka", vc: true, pool: ["JPN"], port: 2, ind: 4, farm: 2 }),
    s("nagoya", "Chūbu", 36.0, 137.5, { city: "Nagoya", pool: ["JPN"], ind: 2, farm: 2 }),
    s("hiroshima", "Chūgoku and Shikoku", 34.3, 132.9, { city: "Kure", pool: ["JPN"], port: 2, ind: 1, farm: 1 })
  ]),
  t("kyushu", "Kyushu", "japan", "maritime", [
    s("fukuoka", "Kyushu", 32.8, 130.7, { city: "Sasebo", pool: ["JPN"], port: 2, ind: 2, farm: 2 })
  ]),
  t("hokkaido", "Hokkaido", "japan", "arctic", [
    s("sapporo", "Hokkaido", 43.06, 142.6, { city: "Sapporo", pool: ["JPN:Hokkaidō"], farm: 1 })
  ]),
  t("ryukyu", "Ryukyu Islands", "japan", "tropical", [s("naha", "Okinawa", 26.21, 127.68, { pool: ["JPN:Okinawa"] })]),
  t("karafuto", "Karafuto", "japan", "arctic", [
    s("toyohara", "Karafuto and the Kurils", 47.0, 142.73, {
      pool: ["~RUS:Sakhalin @ 47.5, 142.7", "~RUS:Sakhalin @ 45.5, 148.0"]
    })
  ]),
  t("korea", "Korea", "japan", "continental", [
    s("keijo", "Seoul", 37.0, 127.3, { city: "Keijō", vc: true, pool: ["KOR"], farm: 2, ind: 1 }),
    s("fusan", "Southern Korea", 35.5, 128.5, { city: "Fusan", pool: ["KOR"], port: 2, farm: 2 })
  ]),
  t("northern-korea", "Northern Korea", "japan", "continental", [
    s("heijo", "Pyongan", 39.6, 125.8, { city: "Heijō", pool: ["PRK"], ind: 1, farm: 1 }),
    s("hamhung", "Hamgyong", 41.0, 128.8, { city: "Hamkō", pool: ["PRK"], terrain: "mountain", ind: 1 })
  ]),
  t("formosa", "Formosa", "japan", "tropical", [
    s("taihoku", "Formosa", 23.7, 121.0, { city: "Taihoku", pool: ["TWN"], port: 2, farm: 2, ind: 1 })
  ]),
  t("palau", "Palau", "japan", "tropical", [s("koror", "Palau", 7.34, 134.48, { pool: ["PLW"] })], { enclave: true }),
  t(
    "carolines",
    "Caroline Islands",
    "japan",
    "tropical",
    [s("truk", "Truk", 7.45, 151.85, { pool: ["FSM"], port: 2 })],
    { enclave: true }
  ),
  t(
    "marshalls",
    "Marshall Islands",
    "japan",
    "tropical",
    [s("kwajalein", "Kwajalein", 9.0, 167.7, { pool: ["MHL"] })],
    { enclave: true }
  ),
  t("marianas", "Mariana Islands", "japan", "tropical", [s("saipan", "Saipan", 15.18, 145.75, { pool: ["MNP"] })], {
    enclave: true
  }),

  // The United States and its possessions
  t("northeast", "Northeast", "united-states", "maritime", [
    s("new-york", "New York", 41.5, -75.5, {
      city: "New York",
      vc: true,
      pool: ["USA:New York, New Jersey, Connecticut, Pennsylvania"],
      port: 2,
      ind: 5,
      farm: 2
    }),
    s("boston", "New England", 43.5, -71.5, {
      city: "Boston",
      pool: ["USA:Massachusetts, Rhode Island, New Hampshire, Vermont, Maine"],
      port: 2,
      ind: 2,
      farm: 1
    }),
    s("washington", "Washington", 38.9, -77.5, {
      city: "Washington",
      vc: true,
      pool: ["USA:District of Columbia, Maryland, Delaware, Virginia"],
      port: 2,
      ind: 1,
      farm: 1
    })
  ]),
  t("great-lakes", "Great Lakes", "united-states", "continental", [
    s("chicago", "Illinois and Wisconsin", 41.88, -88.5, {
      city: "Chicago",
      pool: ["USA:Illinois, Wisconsin, Indiana"],
      ind: 4,
      farm: 3
    }),
    s("detroit", "Michigan and Ohio", 42.0, -84.0, { city: "Detroit", pool: ["USA:Michigan, Ohio"], ind: 5, farm: 2 }),
    s("pittsburgh", "Appalachia", 38.5, -82.5, {
      city: "Pittsburgh",
      pool: ["USA:West Virginia, Kentucky"],
      terrain: "mountain",
      ind: 2,
      farm: 1
    })
  ]),
  t("southeast", "Southeast", "united-states", "maritime", [
    s("atlanta", "Georgia and Tennessee", 33.75, -85.5, {
      city: "Atlanta",
      pool: ["USA:Georgia, Tennessee, Alabama"],
      ind: 1,
      farm: 3
    }),
    s("norfolk", "Carolinas", 35.5, -79.5, {
      city: "Norfolk",
      pool: ["USA:North Carolina, South Carolina"],
      port: 2,
      farm: 2
    }),
    s("jacksonville", "Florida", 28.5, -82.0, { city: "Jacksonville", pool: ["USA:Florida"], farm: 1 })
  ]),
  t("gulf-coast", "Gulf Coast", "united-states", "maritime", [
    s("new-orleans", "Louisiana and Mississippi", 32.0, -91.5, {
      city: "New Orleans",
      pool: ["USA:Louisiana, Mississippi, Arkansas"],
      ind: 1,
      farm: 2,
      oil: 1
    }),
    s("houston", "Texas and Oklahoma", 32.0, -98.0, {
      city: "Houston",
      pool: ["USA:Texas, Oklahoma"],
      ind: 1,
      farm: 2,
      oil: 3
    })
  ]),
  t("central-states", "Central States", "united-states", "continental", [
    s("kansas-city", "Missouri Valley", 40.0, -95.5, {
      city: "Kansas City",
      pool: ["USA:Missouri, Kansas, Nebraska, Iowa"],
      ind: 1,
      farm: 4
    }),
    s("minneapolis", "Upper Midwest", 46.0, -97.0, {
      city: "Minneapolis",
      pool: ["USA:Minnesota, North Dakota, South Dakota"],
      farm: 2
    }),
    s("denver", "Rocky Mountains", 41.0, -107.5, {
      city: "Denver",
      pool: ["USA:Colorado, Wyoming, Utah, Montana, Idaho, New Mexico, Arizona, Nevada"],
      terrain: "mountain",
      farm: 1
    })
  ]),
  t("west-coast", "West Coast", "united-states", "maritime", [
    s("los-angeles", "Southern California", 34.5, -117.5, {
      city: "Los Angeles",
      pool: ["~USA:California @ 34.6, -117.6"],
      port: 2,
      ind: 2,
      farm: 1,
      oil: 1
    }),
    s("san-francisco", "Northern California", 38.5, -121.5, {
      city: "San Francisco",
      pool: ["~USA:California @ 38.8, -121.3"],
      port: 2,
      ind: 2,
      farm: 2
    }),
    s("seattle", "Pacific Northwest", 46.0, -121.0, {
      city: "Seattle",
      pool: ["USA:Washington, Oregon"],
      port: 2,
      ind: 1,
      farm: 1
    })
  ]),
  t("alaska", "Alaska", "united-states", "arctic", [
    s("anchorage", "Alaska", 63.0, -150.0, {
      city: "Anchorage",
      pool: ["~USA:Alaska @ 64.0, -150.0"],
      terrain: "mountain"
    }),
    s("aleutians", "Aleutian Islands", 54.5, -164.0, {
      city: "Dutch Harbor",
      pool: ["~USA:Alaska @ 53.5, -170.0"],
      port: 2
    })
  ]),
  t("hawaii", "Hawaii", "united-states", "tropical", [
    s("honolulu", "Oahu", 21.31, -157.86, { city: "Pearl Harbor", vc: true, pool: ["USA:Hawaii"], port: 2 })
  ]),
  t("midway", "Midway", "united-states", "tropical", [s("midway-atoll", "Midway", 28.21, -177.37, {})], {
    enclave: true
  }),
  t("wake", "Wake Island", "united-states", "tropical", [s("wake-atoll", "Wake Island", 19.28, 166.65, {})], {
    enclave: true
  }),
  t("guam", "Guam", "united-states", "tropical", [s("agana", "Guam", 13.45, 144.78, { pool: ["GUM"] })], {
    enclave: true
  }),
  t("luzon", "Luzon", "united-states", "tropical", [
    s("manila", "Manila", 14.6, 121.0, { city: "Manila", vc: true, pool: ["PHL"], port: 2, farm: 2 }),
    s("north-luzon", "Northern Luzon", 17.0, 121.2, { city: "Baguio", pool: ["PHL"], terrain: "mountain", farm: 1 })
  ]),
  t("southern-philippines", "Visayas and Mindanao", "united-states", "tropical", [
    s("cebu", "Visayas", 11.0, 123.5, { city: "Cebu", pool: ["PHL"], farm: 1 }),
    s("davao", "Mindanao", 7.5, 125.0, { city: "Davao", pool: ["PHL"], terrain: "mountain" })
  ]),
  t(
    "canal-zone",
    "Panama Canal Zone",
    "united-states",
    "tropical",
    [s("balboa", "Canal Zone", 9.0, -79.6, { port: 2 })],
    { enclave: true }
  ),

  // Canada and Newfoundland
  t("ontario", "Ontario", "united-kingdom", "continental", [
    s("toronto", "Southern Ontario", 44.0, -79.5, {
      city: "Toronto",
      pool: ["~CAN:Ontario @ 44.5, -79.5"],
      ind: 2,
      farm: 2
    }),
    s("port-arthur", "Northern Ontario", 50.5, -86.0, { pool: ["~CAN:Ontario @ 51.0, -86.0"] })
  ]),
  t("quebec", "Quebec", "united-kingdom", "continental", [
    s("montreal", "Lower Canada", 46.5, -72.5, {
      city: "Montreal",
      pool: ["~CAN:Québec @ 47.0, -72.5"],
      ind: 2,
      farm: 1
    }),
    s("ungava", "Ungava", 54.0, -72.0, { pool: ["~CAN:Québec @ 54.5, -72.0"] })
  ]),
  t("maritimes", "Maritime Provinces", "united-kingdom", "maritime", [
    s("halifax", "Nova Scotia and New Brunswick", 45.5, -65.0, {
      city: "Halifax",
      pool: ["CAN:Nova Scotia, New Brunswick, Prince Edward Island"],
      port: 2,
      farm: 1
    }),
    s("newfoundland", "Newfoundland", 48.5, -56.0, {
      city: "St. John's",
      pool: ["CAN:Newfoundland and Labrador"],
      port: 2
    })
  ]),
  t("prairies", "Prairie Provinces", "united-kingdom", "continental", [
    s("winnipeg", "Manitoba", 52.0, -97.5, { city: "Winnipeg", pool: ["CAN:Manitoba"], farm: 2 }),
    s("regina", "Saskatchewan", 52.0, -106.0, { pool: ["CAN:Saskatchewan"], farm: 2 }),
    s("edmonton", "Alberta", 53.55, -114.0, { city: "Edmonton", pool: ["CAN:Alberta"], farm: 1 })
  ]),
  t("british-columbia", "British Columbia", "united-kingdom", "continental", [
    s("vancouver", "British Columbia", 51.0, -122.0, {
      city: "Vancouver",
      pool: ["CAN:British Columbia"],
      port: 2,
      terrain: "mountain"
    })
  ]),

  // Australasia and the Pacific
  t("new-south-wales", "New South Wales and Victoria", "united-kingdom", "southern", [
    s("sydney", "New South Wales", -32.5, 148.0, {
      city: "Sydney",
      vc: true,
      pool: ["AUS:New South Wales, Australian Capital Territory, Jervis Bay Territory"],
      port: 2,
      ind: 1,
      farm: 2
    }),
    s("melbourne", "Victoria and Tasmania", -37.3, 144.5, {
      city: "Melbourne",
      pool: ["AUS:Victoria, Tasmania"],
      port: 2,
      ind: 1,
      farm: 2
    })
  ]),
  t("queensland", "Queensland", "united-kingdom", "southern", [
    s("brisbane", "Southern Queensland", -26.0, 150.0, {
      city: "Brisbane",
      pool: ["~AUS:Queensland @ -26.0, 148.0"],
      farm: 1
    }),
    s("townsville", "Northern Queensland", -19.0, 144.0, {
      city: "Townsville",
      pool: ["~AUS:Queensland @ -18.5, 143.0"]
    })
  ]),
  t("western-australia", "Western and South Australia", "united-kingdom", "southern", [
    s("perth", "Western Australia", -30.0, 118.0, {
      city: "Perth",
      pool: ["~AUS:Western Australia @ -29.0, 119.0"],
      farm: 1
    }),
    s("adelaide", "South Australia", -31.0, 136.0, {
      city: "Adelaide",
      pool: ["AUS:South Australia"],
      port: 2,
      farm: 1
    })
  ]),
  t("northern-australia", "Northern Territory", "united-kingdom", "desert", [
    s("darwin", "Northern Territory", -17.0, 133.0, {
      city: "Darwin",
      pool: ["AUS:Northern Territory", "~AUS:Western Australia @ -19.0, 124.0"]
    })
  ]),
  t("new-zealand", "New Zealand", "united-kingdom", "southern", [
    s("auckland", "North Island", -38.5, 175.5, { city: "Wellington", pool: ["NZL"], farm: 2 }),
    s("christchurch", "South Island", -43.8, 171.0, {
      city: "Christchurch",
      pool: ["NZL"],
      terrain: "mountain",
      farm: 1
    })
  ]),
  t("papua", "Papua and New Guinea", "united-kingdom", "tropical", [
    s("port-moresby", "Papua", -8.5, 146.0, {
      city: "Port Moresby",
      pool: ["PNG:Central, Gulf, Western, Northern, Milne Bay, National Capital District"],
      terrain: "mountain"
    }),
    s("lae", "Territory of New Guinea", -5.5, 145.0, {
      city: "Lae",
      pool: [
        "PNG:Morobe, Madang, East Sepik, Sandaun, Chimbu, Enga, Western Highlands, Southern Highlands, Eastern Highlands"
      ],
      terrain: "mountain"
    })
  ]),
  t("bismarcks", "Bismarck Archipelago", "united-kingdom", "tropical", [
    s("rabaul", "New Britain", -5.5, 151.0, {
      city: "Rabaul",
      pool: ["PNG:West New Britain, East New Britain, New Ireland, Manus, North Solomons"],
      port: 2
    })
  ]),
  t("solomons", "Solomon Islands", "united-kingdom", "tropical", [
    s("guadalcanal", "Guadalcanal", -9.5, 160.0, { city: "Tulagi", pool: ["SLB"] })
  ]),
  t("fiji", "Fiji", "united-kingdom", "tropical", [s("suva", "Fiji", -17.8, 178.0, { city: "Suva", pool: ["FJI"] })], {
    enclave: true
  }),
  t("gilberts", "Gilbert Islands", "united-kingdom", "tropical", [s("tarawa", "Tarawa", 1.45, 173.0, {})], {
    enclave: true
  }),
  t("new-caledonia", "New Caledonia", "france", "tropical", [
    s("noumea", "New Caledonia", -21.3, 165.5, { city: "Nouméa", pool: ["NCL"], port: 2 })
  ])
];
