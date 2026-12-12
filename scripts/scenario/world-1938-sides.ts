// The sides of the world-war-1938 scenario: who they are, what they field on 1 January 1938, their
// commanders, the wars and treaties in force, and what their computer players want. The ground (territories,
// provinces, development) is in scripts/map/world-1938-areas.ts. `scripts/build-world-scenario.ts`
// reads both and writes src/scenarios/world-war-1938/scenario.json.
//
// Numbers are design notes for play, sized after the shape of the classic grand-strategy board games
// (the Axis strong in arms at the start, the Allies stronger in industry later), not copied from any.

/** A Wikipedia article, cited as `enwiki-<slug>`. */
export interface Article {
  readonly title: string;
  readonly page: string;
}
export const wiki = (title: string, page = title.replaceAll(" ", "_")): Article => ({ title, page });

export type Trait = "aggressive" | "tenacious" | "cautious" | "rigid" | "uninspiring" | "master-of-war";

export interface General {
  readonly name: string;
  readonly trait: Trait;
  /** The article's page name when it is not the name; empty: cite the army's article instead. */
  readonly page?: string;
  /** Where the general starts as a counter, if fielded at the start. */
  readonly fielded?: string;
}

/** Counters on 1 January 1938: [territory, unit type, how many]. */
export type Placement = readonly [string, UnitTypeId, number];

export type UnitTypeId =
  | "infantry-corps"
  | "garrison-division"
  | "artillery-corps"
  | "armoured-corps"
  | "motor-transport"
  | "anti-aircraft"
  | "fighter-wing"
  | "bomber-wing"
  | "heavy-bomber-wing";

export type FlagLayer = { readonly "@type": string; readonly "@data": Readonly<Record<string, unknown>> };

export interface Side {
  readonly id: string;
  readonly name: string;
  readonly abbreviation: string;
  /** Used in unit names: "German 1st Infantry Corps". */
  readonly adjective: string;
  readonly color: string;
  readonly flag: readonly FlagLayer[];
  readonly flagNote: string;
  readonly motivation: string;
  readonly objective: string;
  readonly hint: string;
  readonly seat: string;
  readonly objectives: readonly string[];
  readonly human?: boolean;
  /** The army's article: the citation for its counters. */
  readonly army: Article;
  readonly generals: readonly General[];
  readonly units: readonly Placement[];
}

const h = (hue: number, saturation: number, lightness: number): string =>
  `hsla(${String(hue)}, ${String(saturation)}%, ${String(lightness)}%, 1)`;
const white = h(0, 0, 100);
const red = h(354, 75, 42);
const blue = h(222, 70, 34);
const field = (colour: string): FlagLayer => ({ "@type": "field", "@data": { colour } });
const hstripes = (...colours: string[]): FlagLayer => ({ "@type": "hstripes", "@data": { colours } });
const vstripes = (...colours: string[]): FlagLayer => ({ "@type": "vstripes", "@data": { colours } });
const disc = (colour: string, r = 0.3, cx = 0.5): FlagLayer => ({
  "@type": "disc",
  "@data": { colour, cx, cy: 0.5, r }
});
const nordic = (colour: string, width = 0.2): FlagLayer => ({ "@type": "cross", "@data": { colour, width, x: 0.36 } });
const canton = (colour: string, w = 0.45, h2 = 0.5): FlagLayer => ({
  "@type": "canton",
  "@data": { colour, w, h: h2 }
});

export const sides: readonly Side[] = [
  {
    id: "germany",
    name: "German Reich",
    abbreviation: "GER",
    adjective: "German",
    color: h(80, 7, 38),
    flag: [field(red), disc(white, 0.3), disc(h(0, 0, 8), 0.18)],
    flagNote: "Design note: the red flag with a white disc; the black emblem is drawn as a plain disc.",
    motivation: "Undo Versailles, gather the German-speaking lands, and win living space in the East.",
    objective:
      "Make Germany master of Europe. You hold the Reich of 1937, rearmed but short of oil. Win by holding Brandenburg and seven of Austria, Bohemia, Mazovia, Belgium, the Netherlands, northern France, southern England, Moscow, Leningrad and Kiev.",
    hint: "Vienna is restless and Prague has its forts on the mountain rim. The West Wall is half built, and the French have the Maginot Line. Do we move on Austria first, or build first?",
    seat: "brandenburg",
    objectives: ["austria", "bohemia", "mazovia", "northern-france", "moscow", "southern-england"],
    army: wiki("Wehrmacht"),
    generals: [
      { name: "Gerd von Rundstedt", trait: "tenacious", fielded: "brandenburg" },
      { name: "Fedor von Bock", trait: "aggressive", fielded: "saxony" },
      { name: "Wilhelm Ritter von Leeb", trait: "rigid", fielded: "southern-germany" },
      { name: "Walther von Reichenau", trait: "aggressive" },
      { name: "Wilhelm List", trait: "tenacious" },
      { name: "Günther von Kluge", trait: "cautious" },
      { name: "Heinz Guderian", trait: "aggressive" },
      { name: "Erich von Manstein", trait: "master-of-war" },
      { name: "Ewald von Kleist", trait: "aggressive" },
      { name: "Erwin Rommel", trait: "aggressive" },
      { name: "Walter Model", trait: "tenacious" },
      { name: "Erich Hoepner", trait: "aggressive" }
    ],
    units: [
      ["brandenburg", "infantry-corps", 3],
      ["brandenburg", "armoured-corps", 1],
      ["brandenburg", "fighter-wing", 2],
      ["brandenburg", "bomber-wing", 2],
      ["brandenburg", "anti-aircraft", 1],
      ["brandenburg", "motor-transport", 1],
      ["east-prussia", "infantry-corps", 2],
      ["silesia", "infantry-corps", 2],
      ["saxony", "infantry-corps", 2],
      ["saxony", "artillery-corps", 1],
      ["hanover", "infantry-corps", 2],
      ["rhineland", "infantry-corps", 3],
      ["rhineland", "fighter-wing", 1],
      ["southern-germany", "infantry-corps", 3],
      ["southern-germany", "armoured-corps", 1],
      ["southern-germany", "bomber-wing", 1]
    ]
  },
  {
    id: "italy",
    name: "Kingdom of Italy",
    abbreviation: "ITA",
    adjective: "Italian",
    color: h(28, 42, 36),
    flag: [vstripes(h(140, 60, 30), white, red)],
    flagNote: "Design note: the green, white and red tricolour; the royal arms are left out.",
    motivation: "Make the Mediterranean an Italian sea and hold the new empire in Africa.",
    objective:
      "Build the new Roman empire. You hold Italy, Libya and the Horn of Africa, with Albania under your hand. Your goal is to hold Rome and four of Egypt, Malta, Tunisia, Greece, Croatia, Provence, Palestine and the Sudan when the war ends.",
    hint: "The legions in Ethiopia are still fighting rebels, and Balbo wants more men for Libya. Malta sits across the sea lanes to Tripoli. Where do we strike first?",
    seat: "rome",
    objectives: ["egypt", "malta", "tunisia", "greece"],
    army: wiki("Royal Italian Army"),
    generals: [
      { name: "Pietro Badoglio", trait: "cautious", fielded: "rome" },
      { name: "Italo Balbo", trait: "aggressive", fielded: "tripolitania" },
      { name: "Prince Amedeo, Duke of Aosta", trait: "tenacious", fielded: "ethiopia" },
      { name: "Rodolfo Graziani", trait: "cautious" },
      { name: "Ugo Cavallero", trait: "uninspiring" },
      { name: "Mario Roatta", trait: "cautious" },
      { name: "Ettore Bastico", trait: "rigid" },
      { name: "Alfredo Guzzoni", trait: "rigid" },
      { name: "Giovanni Messe", trait: "tenacious" }
    ],
    units: [
      ["northern-italy", "infantry-corps", 3],
      ["venetia", "infantry-corps", 2],
      ["central-italy", "infantry-corps", 1],
      ["rome", "infantry-corps", 2],
      ["rome", "fighter-wing", 1],
      ["rome", "bomber-wing", 1],
      ["southern-italy", "infantry-corps", 1],
      ["sicily", "infantry-corps", 1],
      ["sicily", "bomber-wing", 1],
      ["sardinia", "garrison-division", 1],
      ["albania", "garrison-division", 1],
      ["dodecanese", "garrison-division", 1],
      ["tripolitania", "infantry-corps", 2],
      ["cyrenaica", "infantry-corps", 1],
      ["eritrea", "garrison-division", 1],
      ["ethiopia", "infantry-corps", 2],
      ["ethiopia", "garrison-division", 1],
      ["italian-somaliland", "garrison-division", 1]
    ]
  },
  {
    id: "japan",
    name: "Empire of Japan",
    abbreviation: "JPN",
    adjective: "Japanese",
    color: h(46, 82, 44),
    flag: [field(white), disc(h(352, 80, 42), 0.3)],
    flagNote: "The Hinomaru: a red disc on white.",
    motivation: "Finish the war in China and make East Asia Japan's sphere, by force if need be.",
    objective:
      "Bring China to terms and secure the resources of the South. You hold the home islands, Korea, Formosa, Manchukuo and the coast of northern China. Win by holding eastern Honshu and seven of northern China, Kiangsu, the Central Plains, Hupeh, Szechwan, south China, Luzon, Java, Malaya, Burma, Bengal, Hawaii and New South Wales.",
    hint: "Nanking fell last month, but Chiang has moved his government up the Yangtze to Hankow and will not treat. The army wants Hsuchow next; the navy looks south. Which comes first?",
    seat: "eastern-honshu",
    objectives: ["central-plains", "hupeh", "szechwan", "luzon", "java"],
    army: wiki("Imperial Japanese Army"),
    generals: [
      { name: "Hisaichi Terauchi", trait: "aggressive", fielded: "north-china" },
      { name: "Iwane Matsui", trait: "uninspiring", fielded: "kiangsu" },
      { name: "Kenkichi Ueda", trait: "tenacious", fielded: "manchuria" },
      { name: "Shunroku Hata", trait: "tenacious" },
      { name: "Yasuji Okamura", trait: "aggressive" },
      { name: "Seishirō Itagaki", trait: "aggressive" },
      { name: "Kenji Doihara", trait: "cautious" },
      { name: "Rikichi Andō", trait: "rigid" },
      { name: "Tomoyuki Yamashita", trait: "master-of-war" },
      { name: "Masaharu Homma", trait: "cautious" },
      { name: "Hitoshi Imamura", trait: "tenacious" }
    ],
    units: [
      ["eastern-honshu", "infantry-corps", 2],
      ["eastern-honshu", "fighter-wing", 1],
      ["eastern-honshu", "bomber-wing", 1],
      ["western-honshu", "infantry-corps", 1],
      ["kyushu", "infantry-corps", 1],
      ["kyushu", "bomber-wing", 1],
      ["hokkaido", "garrison-division", 1],
      ["korea", "infantry-corps", 1],
      ["formosa", "garrison-division", 1],
      ["formosa", "bomber-wing", 1],
      ["karafuto", "garrison-division", 1],
      ["carolines", "garrison-division", 1],
      ["manchuria", "infantry-corps", 2],
      ["manchuria", "armoured-corps", 1],
      ["northern-manchuria", "infantry-corps", 2],
      ["mengjiang", "infantry-corps", 1],
      ["north-china", "infantry-corps", 3],
      ["north-china", "artillery-corps", 1],
      ["shansi", "infantry-corps", 2],
      ["kiangsu", "infantry-corps", 3],
      ["kiangsu", "artillery-corps", 1],
      ["kiangsu", "fighter-wing", 1],
      ["kiangsu", "motor-transport", 1]
    ]
  },
  {
    id: "united-kingdom",
    name: "British Empire",
    abbreviation: "GBR",
    adjective: "British",
    color: h(36, 40, 52),
    flag: [
      field(blue),
      { "@type": "saltire", "@data": { colour: white, width: 0.2 } },
      { "@type": "saltire", "@data": { colour: red, width: 0.07 } },
      { "@type": "cross", "@data": { colour: white, width: 0.32 } },
      { "@type": "cross", "@data": { colour: red, width: 0.18 } }
    ],
    flagNote: "Design note: the Union Flag, its crosses simplified.",
    motivation: "Keep the peace if it can be kept, and the Empire whole if it cannot.",
    objective:
      "Hold the Empire together and see the aggressors beaten. You hold Britain, the Dominions, India and a world of bases, but your army is small and spread thin. Win when you hold southern England while Germany has lost Brandenburg and Italy has lost Rome.",
    hint: "The Cabinet wants peace and the Treasury wants economy. The fleet bases at Malta, Singapore and Gibraltar are thinly held, and Egypt has a single mobile division. Where do we rearm first?",
    seat: "southern-england",
    objectives: ["southern-england", "egypt", "malaya", "northern-india"],
    army: wiki("British Army"),
    generals: [
      { name: "John Vereker, 6th Viscount Gort", trait: "tenacious", fielded: "southern-england" },
      { name: "Archibald Wavell", trait: "cautious", fielded: "palestine" },
      { name: "Claude Auchinleck", trait: "tenacious", fielded: "northwest-india" },
      { name: "Edmund Ironside", trait: "rigid" },
      { name: "Alan Brooke", trait: "tenacious" },
      { name: "Bernard Montgomery", trait: "cautious" },
      { name: "Harold Alexander", trait: "tenacious" },
      { name: "Richard O'Connor", trait: "aggressive" },
      { name: "William Slim", trait: "master-of-war" },
      { name: "Henry Maitland Wilson", trait: "cautious" },
      { name: "Thomas Blamey", trait: "tenacious" },
      { name: "Andrew McNaughton", trait: "cautious" }
    ],
    units: [
      ["southern-england", "infantry-corps", 2],
      ["southern-england", "fighter-wing", 2],
      ["southern-england", "bomber-wing", 1],
      ["southern-england", "anti-aircraft", 1],
      ["midlands", "infantry-corps", 1],
      ["midlands", "heavy-bomber-wing", 1],
      ["northern-england", "infantry-corps", 1],
      ["scotland", "infantry-corps", 1],
      ["ulster", "garrison-division", 1],
      ["gibraltar", "garrison-division", 1],
      ["malta", "garrison-division", 1],
      ["cyprus", "garrison-division", 1],
      ["egypt", "infantry-corps", 1],
      ["egypt", "armoured-corps", 1],
      ["egypt", "bomber-wing", 1],
      ["palestine", "infantry-corps", 1],
      ["iraq", "garrison-division", 1],
      ["iraq", "bomber-wing", 1],
      ["aden", "garrison-division", 1],
      ["sudan", "garrison-division", 1],
      ["british-somaliland", "garrison-division", 1],
      ["kenya", "garrison-division", 1],
      ["nigeria", "garrison-division", 1],
      ["gold-coast", "garrison-division", 1],
      ["south-africa", "infantry-corps", 1],
      ["northwest-india", "infantry-corps", 2],
      ["northern-india", "infantry-corps", 1],
      ["western-india", "infantry-corps", 1],
      ["bengal", "garrison-division", 1],
      ["southern-india", "garrison-division", 1],
      ["ceylon", "garrison-division", 1],
      ["burma", "garrison-division", 1],
      ["malaya", "infantry-corps", 1],
      ["malaya", "fighter-wing", 1],
      ["hong-kong", "garrison-division", 1],
      ["ontario", "infantry-corps", 1],
      ["maritimes", "garrison-division", 1],
      ["british-columbia", "garrison-division", 1],
      ["new-south-wales", "infantry-corps", 1],
      ["western-australia", "garrison-division", 1],
      ["new-zealand", "garrison-division", 1]
    ]
  },
  {
    id: "france",
    name: "French Republic",
    abbreviation: "FRA",
    adjective: "French",
    color: h(218, 62, 44),
    flag: [vstripes(blue, white, red)],
    flagNote: "The tricolour, blue at the hoist.",
    motivation: "Keep Germany behind the Rhine and hold the alliances of the East together.",
    objective:
      "Stand behind the Maginot Line and keep your allies. You hold France and an empire across Africa, the Levant and Indochina. Win when you hold northern France while Germany has lost Brandenburg.",
    hint: "Prague and Warsaw look to Paris, and the Line runs from Switzerland to Luxembourg but not along Belgium. Do we keep the army behind the forts, or ready it to march?",
    seat: "northern-france",
    objectives: ["northern-france", "eastern-france", "algeria", "syria"],
    army: wiki("French Army"),
    generals: [
      { name: "Maurice Gamelin", trait: "cautious", fielded: "northern-france" },
      { name: "Alphonse Georges", trait: "rigid", fielded: "eastern-france" },
      { name: "Charles Noguès", trait: "cautious", fielded: "morocco" },
      { name: "Gaston Billotte", trait: "rigid" },
      { name: "Henri Giraud", trait: "aggressive" },
      { name: "Charles Huntziger", trait: "cautious" },
      { name: "André-Gaston Prételat", trait: "rigid" },
      { name: "Maxime Weygand", trait: "tenacious" },
      { name: "Jean de Lattre de Tassigny", trait: "aggressive" },
      { name: "Charles de Gaulle", trait: "aggressive" },
      { name: "Alphonse Juin", trait: "master-of-war" },
      { name: "Georges Catroux", trait: "tenacious" }
    ],
    units: [
      ["northern-france", "infantry-corps", 3],
      ["northern-france", "armoured-corps", 1],
      ["northern-france", "fighter-wing", 2],
      ["northern-france", "bomber-wing", 1],
      ["northern-france", "anti-aircraft", 1],
      ["eastern-france", "infantry-corps", 4],
      ["eastern-france", "artillery-corps", 1],
      ["western-france", "infantry-corps", 1],
      ["aquitaine", "infantry-corps", 1],
      ["provence", "infantry-corps", 2],
      ["provence", "fighter-wing", 1],
      ["algeria", "infantry-corps", 1],
      ["morocco", "infantry-corps", 1],
      ["tunisia", "infantry-corps", 1],
      ["syria", "infantry-corps", 1],
      ["djibouti", "garrison-division", 1],
      ["senegal", "garrison-division", 1],
      ["ivory-coast", "garrison-division", 1],
      ["french-equatorial-africa", "garrison-division", 1],
      ["madagascar", "garrison-division", 1],
      ["tonkin", "infantry-corps", 1],
      ["cochinchina", "garrison-division", 1],
      ["new-caledonia", "garrison-division", 1]
    ]
  },
  {
    id: "soviet-union",
    name: "Soviet Union",
    abbreviation: "SOV",
    adjective: "Soviet",
    color: h(358, 62, 38),
    flag: [field(h(358, 80, 42)), canton(h(48, 90, 55), 0.12, 0.12)],
    flagNote: "Design note: the red banner; the hammer, sickle and star drawn as a small gold square.",
    motivation: "Build socialism in one country, and keep the capitalist powers fighting each other.",
    objective:
      "Survive and outbuild. You hold a sixth of the world, but the purges have gutted the officer corps. Win when you hold Moscow while Germany has lost Brandenburg.",
    hint: "The Far Eastern army faces the Japanese across the Amur, and the western districts face Poland and the Baltic. The five-year plan wants steel. Do we build factories or divisions?",
    seat: "moscow",
    objectives: ["moscow", "leningrad", "kiev", "soviet-far-east"],
    army: wiki("Red Army"),
    generals: [
      { name: "Kliment Voroshilov", trait: "uninspiring", fielded: "moscow" },
      { name: "Vasily Blyukher", trait: "tenacious", fielded: "soviet-far-east" },
      { name: "Semyon Timoshenko", trait: "tenacious", fielded: "kiev" },
      { name: "Semyon Budyonny", trait: "uninspiring" },
      { name: "Boris Shaposhnikov", trait: "cautious" },
      { name: "Georgy Zhukov", trait: "master-of-war" },
      { name: "Kirill Meretskov", trait: "cautious" },
      { name: "Ivan Konev", trait: "aggressive" },
      { name: "Grigory Kulik", trait: "uninspiring" },
      { name: "Dmitry Pavlov", trait: "rigid", page: "Dmitry_Pavlov_(general)" },
      { name: "Konstantin Rokossovsky", trait: "aggressive" },
      { name: "Nikolai Vatutin", trait: "aggressive" }
    ],
    units: [
      ["leningrad", "infantry-corps", 2],
      ["leningrad", "fighter-wing", 1],
      ["soviet-karelia", "infantry-corps", 1],
      ["archangel", "garrison-division", 1],
      ["byelorussia", "infantry-corps", 3],
      ["byelorussia", "armoured-corps", 1],
      ["smolensk", "infantry-corps", 1],
      ["moscow", "infantry-corps", 2],
      ["moscow", "fighter-wing", 2],
      ["moscow", "bomber-wing", 1],
      ["moscow", "heavy-bomber-wing", 1],
      ["moscow", "anti-aircraft", 1],
      ["kiev", "infantry-corps", 3],
      ["kiev", "armoured-corps", 1],
      ["kiev", "bomber-wing", 1],
      ["southern-ukraine", "infantry-corps", 1],
      ["eastern-ukraine", "infantry-corps", 1],
      ["black-earth", "infantry-corps", 1],
      ["lower-volga", "infantry-corps", 1],
      ["north-caucasus", "infantry-corps", 1],
      ["transcaucasia", "infantry-corps", 2],
      ["kuibyshev", "infantry-corps", 1],
      ["urals", "infantry-corps", 1],
      ["western-siberia", "infantry-corps", 1],
      ["turkestan", "infantry-corps", 1],
      ["transbaikalia", "infantry-corps", 2],
      ["mongolia", "infantry-corps", 1],
      ["soviet-far-east", "infantry-corps", 3],
      ["soviet-far-east", "armoured-corps", 1],
      ["soviet-far-east", "fighter-wing", 1],
      ["kamchatka", "garrison-division", 1],
      ["north-sakhalin", "garrison-division", 1]
    ]
  },
  {
    id: "united-states",
    human: true,
    name: "United States",
    abbreviation: "USA",
    adjective: "American",
    color: h(110, 30, 38),
    flag: [
      hstripes(red, white, red, white, red, white, red, white, red, white, red, white, red),
      canton(blue, 0.4, 0.54)
    ],
    flagNote: "Design note: the Stars and Stripes, the stars left out.",
    motivation: "Stay out of the quarrels of Europe and Asia, until they come to America.",
    objective:
      "Wake the arsenal of democracy. You have the greatest industry in the world and an army smaller than Portugal's. Win when you hold the Northeast while Japan has lost eastern Honshu and Germany has lost Brandenburg.",
    hint: "Congress has passed the Neutrality Acts, and the Philippines are promised their independence. The Panay was sunk on the Yangtze last month. Do we build an army now, or factories?",
    seat: "northeast",
    objectives: ["northeast", "hawaii", "luzon", "canal-zone"],
    army: wiki("United States Army"),
    generals: [
      { name: "Malin Craig", trait: "cautious", fielded: "northeast" },
      { name: "Douglas MacArthur", trait: "aggressive", fielded: "luzon" },
      { name: "George Marshall", trait: "tenacious" },
      { name: "Walter Krueger", trait: "tenacious" },
      { name: "Dwight D. Eisenhower", trait: "tenacious" },
      { name: "George S. Patton", trait: "aggressive" },
      { name: "Omar Bradley", trait: "master-of-war" },
      { name: "Joseph Stilwell", trait: "aggressive" },
      { name: "Mark W. Clark", trait: "cautious" },
      { name: "Lesley J. McNair", trait: "rigid" }
    ],
    units: [
      ["northeast", "infantry-corps", 1],
      ["northeast", "bomber-wing", 1],
      ["great-lakes", "infantry-corps", 1],
      ["southeast", "infantry-corps", 1],
      ["gulf-coast", "infantry-corps", 1],
      ["west-coast", "infantry-corps", 1],
      ["west-coast", "fighter-wing", 1],
      ["hawaii", "infantry-corps", 1],
      ["hawaii", "fighter-wing", 1],
      ["luzon", "infantry-corps", 1],
      ["southern-philippines", "garrison-division", 1],
      ["canal-zone", "garrison-division", 1]
    ]
  },
  {
    id: "china",
    name: "Republic of China",
    abbreviation: "CHN",
    adjective: "Chinese",
    color: h(176, 42, 30),
    flag: [field(h(355, 80, 42)), canton(h(225, 70, 30), 0.5, 0.5), disc(white, 0.1, 0.25)],
    flagNote: "Design note: Blue Sky, White Sun and a Wholly Red Earth; the sun is drawn as a disc.",
    motivation: "Trade space for time, and hold out until the world turns against Japan.",
    objective:
      "Survive. Shanghai and Nanking are lost and the government has gone up the Yangtze, but China is vast. Win when you hold Szechwan while Japan has lost northern China, Kiangsu, the Central Plains and Hupeh.",
    hint: "The Japanese will drive on Hsuchow to join their northern and southern armies. Li Zongren holds the Grand Canal. Do we stand at Taierchwang, or fall back on Hankow?",
    seat: "hupeh",
    objectives: ["central-plains", "hupeh", "szechwan", "kiangsu"],
    army: wiki("National Revolutionary Army"),
    generals: [
      { name: "Chiang Kai-shek", trait: "rigid", fielded: "hupeh" },
      { name: "Li Zongren", trait: "aggressive", fielded: "central-plains" },
      { name: "Xue Yue", trait: "tenacious", fielded: "kiangsi" },
      { name: "Bai Chongxi", trait: "master-of-war" },
      { name: "Chen Cheng", trait: "cautious" },
      { name: "Yan Xishan", trait: "cautious" },
      { name: "Zhu De", trait: "tenacious" },
      { name: "Zhang Zizhong", trait: "tenacious" },
      { name: "Sun Lianzhong", trait: "tenacious" },
      { name: "Wei Lihuang", trait: "cautious" },
      { name: "Hu Zongnan", trait: "rigid" }
    ],
    units: [
      ["central-plains", "infantry-corps", 3],
      ["hupeh", "infantry-corps", 3],
      ["hupeh", "fighter-wing", 1],
      ["kiangsi", "infantry-corps", 2],
      ["south-china", "infantry-corps", 2],
      ["szechwan", "infantry-corps", 2],
      ["southwest-china", "infantry-corps", 1],
      ["northwest-china", "infantry-corps", 2],
      ["sinkiang", "garrison-division", 1]
    ]
  },
  {
    id: "spanish-republic",
    name: "Spanish Republic",
    abbreviation: "REP",
    adjective: "Republican",
    color: h(285, 36, 40),
    flag: [hstripes(red, h(47, 95, 52), h(285, 50, 20))],
    flagNote: "The Second Republic's red, yellow and purple tricolour.",
    motivation: "Hold Madrid, Valencia and Barcelona, and keep the Republic alive.",
    objective:
      "Hold out. Madrid still stands, and the Popular Army has just taken Teruel. Your goal is to hold New Castile, Levante and Catalonia when the war ends.",
    hint: "Teruel is ours, but the Nationalists are gathering to take it back, and their next blow may cut Catalonia from Valencia. Where do we put the reserves?",
    seat: "levante",
    objectives: ["new-castile", "levante", "catalonia", "aragon"],
    army: wiki("Spanish Republican Army"),
    generals: [
      { name: "José Miaja", trait: "tenacious", fielded: "new-castile" },
      { name: "Vicente Rojo Lluch", trait: "cautious", fielded: "levante" },
      { name: "Juan Modesto", trait: "aggressive" },
      { name: "Enrique Líster", trait: "aggressive" },
      { name: "Juan Hernández Saravia", trait: "cautious" }
    ],
    units: [
      ["catalonia", "infantry-corps", 2],
      ["catalonia", "fighter-wing", 1],
      ["levante", "infantry-corps", 2],
      ["new-castile", "infantry-corps", 3]
    ]
  },
  {
    id: "nationalist-spain",
    name: "Nationalist Spain",
    abbreviation: "NAT",
    adjective: "Nationalist",
    color: h(42, 30, 28),
    flag: [hstripes(red, h(47, 95, 52), red)],
    flagNote: "Design note: the red and gold flag, the arms left out; the middle stripe is drawn as a third.",
    motivation: "Win the civil war and make Spain one and Catholic.",
    objective:
      "Finish the war. You hold most of Spain, with German and Italian help, but Madrid still holds out. Your goal is to hold eight of Spain's ten territories when the war ends.",
    hint: "The Reds have taken Teruel in the snow. Do we retake it at once, or strike down the Ebro to the sea and cut their zone in two?",
    seat: "old-castile",
    objectives: ["new-castile", "catalonia", "levante", "aragon"],
    army: wiki("Nationalist faction (Spanish Civil War)"),
    generals: [
      { name: "Francisco Franco", trait: "cautious", fielded: "old-castile" },
      { name: "Gonzalo Queipo de Llano", trait: "aggressive", fielded: "andalusia" },
      { name: "Juan Yagüe", trait: "aggressive", fielded: "aragon" },
      { name: "Fidel Dávila Arrondo", trait: "rigid" },
      { name: "José Solchaga", trait: "tenacious" },
      { name: "José Enrique Varela", trait: "aggressive" },
      { name: "Antonio Aranda", trait: "tenacious" }
    ],
    units: [
      ["old-castile", "infantry-corps", 2],
      ["old-castile", "fighter-wing", 1],
      ["old-castile", "bomber-wing", 1],
      ["aragon", "infantry-corps", 2],
      ["andalusia", "infantry-corps", 2],
      ["northern-spain", "infantry-corps", 2],
      ["spanish-morocco", "infantry-corps", 1],
      ["balearics", "garrison-division", 1]
    ]
  },
  minor(
    "poland",
    "Republic of Poland",
    "POL",
    "Polish",
    h(350, 42, 70),
    [hstripes(white, h(350, 80, 45))],
    "The white and red flag.",
    "Stand between Germany and the Soviet Union, and bow to neither.",
    "Warsaw looks west to Berlin and east to Moscow, and trusts neither. The cavalry is famous; the tanks are few. Where do we dig in?",
    "mazovia",
    wiki("Polish Armed Forces"),
    [
      { name: "Edward Rydz-Śmigły", trait: "rigid", fielded: "mazovia" },
      { name: "Tadeusz Kutrzeba", trait: "aggressive" },
      { name: "Władysław Bortnowski", trait: "cautious" },
      { name: "Juliusz Rómmel", trait: "tenacious" },
      { name: "Kazimierz Sosnkowski", trait: "tenacious" },
      { name: "Władysław Anders", trait: "aggressive" }
    ],
    [
      ["greater-poland", "infantry-corps", 2],
      ["mazovia", "infantry-corps", 3],
      ["mazovia", "fighter-wing", 1],
      ["lesser-poland", "infantry-corps", 2],
      ["eastern-borderlands", "infantry-corps", 2]
    ]
  ),
  minor(
    "czechoslovakia",
    "Czechoslovak Republic",
    "CZE",
    "Czechoslovak",
    h(200, 40, 66),
    [hstripes(white, red), { "@type": "canton", "@data": { colour: blue, x: 0, y: 0, w: 0.4, h: 1 } }],
    "Design note: the white and red flag with a blue wedge, drawn as a band at the hoist.",
    "Hold the mountain rim of Bohemia and the alliances that guarantee it.",
    "The forts along the German border are nearly finished, and the Sudeten Germans are agitating. Paris and Moscow have promised help. Do we trust them?",
    "bohemia",
    wiki("Czechoslovak Army"),
    [
      { name: "Ludvík Krejčí", trait: "tenacious", fielded: "bohemia" },
      { name: "Jan Syrový", trait: "cautious" },
      { name: "Sergej Ingr", trait: "tenacious" },
      { name: "Lev Prchala", trait: "aggressive" }
    ],
    [
      ["bohemia", "infantry-corps", 3],
      ["bohemia", "fighter-wing", 1],
      ["moravia", "infantry-corps", 2],
      ["slovakia", "infantry-corps", 1]
    ]
  ),
  minor(
    "austria",
    "Federal State of Austria",
    "AUT",
    "Austrian",
    h(0, 30, 80),
    [hstripes(red, white, red)],
    "The red, white and red flag.",
    "Keep Austria independent of Hitler's Reich.",
    "Berlin presses for Nazi ministers in Vienna, and Rome no longer guards the Brenner. Do we stand alone?",
    "austria",
    wiki("Austrian Armed Forces"),
    [
      { name: "Alfred Jansa", trait: "tenacious", fielded: "austria" },
      { name: "Wilhelm Zehner", trait: "cautious" },
      { name: "Alexander Löhr", trait: "aggressive" }
    ],
    [["austria", "infantry-corps", 2]]
  ),
  minor(
    "hungary",
    "Kingdom of Hungary",
    "HUN",
    "Hungarian",
    h(120, 25, 62),
    [hstripes(red, white, h(140, 60, 30))],
    "The red, white and green tricolour.",
    "Win back the lands lost at Trianon.",
    "Hungary wants back Slovakia, Ruthenia and Transylvania. Germany and Italy may help; Czechoslovakia and Romania are allied against us. Do we wait?",
    "hungary",
    wiki("Royal Hungarian Army"),
    [
      { name: "Henrik Werth", trait: "aggressive", fielded: "hungary" },
      { name: "Ferenc Szombathelyi", trait: "cautious" },
      { name: "Gusztáv Jány", trait: "rigid" }
    ],
    [
      ["hungary", "infantry-corps", 2],
      ["great-plain", "infantry-corps", 1]
    ]
  ),
  minor(
    "romania",
    "Kingdom of Romania",
    "ROU",
    "Romanian",
    h(55, 50, 60),
    [vstripes(blue, h(50, 95, 50), red)],
    "The blue, yellow and red tricolour.",
    "Keep Greater Romania whole, from the Dniester to the Tisza.",
    "Hungary covets Transylvania, the Soviets Bessarabia, Bulgaria the Dobruja. Our oil at Ploiești is wanted by everyone. Who do we trust?",
    "wallachia",
    wiki("Romanian Land Forces"),
    [
      { name: "Ion Antonescu", trait: "aggressive", fielded: "wallachia" },
      { name: "Petre Dumitrescu", trait: "tenacious" },
      { name: "Iosif Iacobici", trait: "cautious" }
    ],
    [
      ["wallachia", "infantry-corps", 2],
      ["transylvania", "infantry-corps", 1],
      ["moldavia", "infantry-corps", 2],
      ["dobruja", "infantry-corps", 1]
    ]
  ),
  minor(
    "yugoslavia",
    "Kingdom of Yugoslavia",
    "YUG",
    "Yugoslav",
    h(230, 30, 70),
    [hstripes(blue, white, red)],
    "The blue, white and red tricolour.",
    "Hold the South Slav kingdom together, between Italy and Hungary.",
    "Italy is across the Adriatic and in Albania's councils; Croatian discontent grows. Do we lean on Paris, or make terms with Rome?",
    "serbia",
    wiki("Royal Yugoslav Army"),
    [
      { name: "Milan Nedić", trait: "cautious", fielded: "serbia" },
      { name: "Dušan Simović", trait: "aggressive" },
      { name: "Petar Pešić", trait: "rigid" }
    ],
    [
      ["serbia", "infantry-corps", 2],
      ["croatia", "infantry-corps", 1],
      ["bosnia", "infantry-corps", 1]
    ]
  ),
  minor(
    "greece",
    "Kingdom of Greece",
    "GRC",
    "Greek",
    h(205, 55, 72),
    [
      hstripes(blue, white, blue, white, blue, white, blue, white, blue),
      canton(blue, 0.38, 0.56),
      { "@type": "cross", "@data": { colour: white, width: 0.11, x: 0.19, length: 0.56 } }
    ],
    "Design note: the blue and white stripes with a cross in the canton, simplified.",
    "Keep Greece out of the great powers' war, and Italy out of Greece.",
    "Metaxas has fortified the Bulgarian border, but Italy sits in the Dodecanese and its eyes are on Epirus. Where do we stand?",
    "greece",
    wiki("Hellenic Army"),
    [
      { name: "Alexandros Papagos", trait: "tenacious", fielded: "greece" },
      { name: "Georgios Tsolakoglou", trait: "cautious" },
      { name: "Ioannis Pitsikas", trait: "rigid" }
    ],
    [
      ["greek-macedonia", "infantry-corps", 1],
      ["greece", "infantry-corps", 2],
      ["crete", "garrison-division", 1]
    ]
  ),
  minor(
    "bulgaria",
    "Kingdom of Bulgaria",
    "BGR",
    "Bulgarian",
    h(150, 30, 58),
    [hstripes(white, h(140, 60, 30), red)],
    "The white, green and red tricolour.",
    "Win back the Dobruja and an outlet to the Aegean.",
    "Our neighbours took land from us in 1913 and 1919. Germany buys our tobacco and offers arms. Do we wait for our chance?",
    "bulgaria",
    wiki("Bulgarian Land Forces"),
    [
      { name: "Hristo Lukov", trait: "aggressive", fielded: "bulgaria" },
      { name: "Teodosi Daskalov", trait: "cautious" },
      { name: "Nikola Mihov", trait: "rigid" }
    ],
    [["bulgaria", "infantry-corps", 2]]
  ),
  minor(
    "turkey",
    "Republic of Turkey",
    "TUR",
    "Turkish",
    h(10, 40, 64),
    [
      field(h(355, 80, 45)),
      { "@type": "crescent", "@data": { colour: white, cx: 0.38, cy: 0.5, r: 0.25, star: true } }
    ],
    "The red flag with the white crescent and star.",
    "Keep the Straits Turkish and the republic out of the war.",
    "The Montreux Convention has given us back the Straits. Italy covets Anatolia's coast; the Soviets would like the Straits. Do we arm Thrace, or the east?",
    "western-anatolia",
    wiki("Turkish Land Forces"),
    [
      { name: "Fevzi Çakmak", trait: "tenacious", fielded: "central-anatolia" },
      { name: "Kâzım Orbay", trait: "cautious" },
      { name: "Fahrettin Altay", trait: "aggressive" },
      { name: "Asım Gündüz", trait: "rigid" }
    ],
    [
      ["eastern-thrace", "infantry-corps", 2],
      ["western-anatolia", "infantry-corps", 1],
      ["central-anatolia", "infantry-corps", 1],
      ["eastern-anatolia", "infantry-corps", 2]
    ]
  ),
  minor(
    "sweden",
    "Kingdom of Sweden",
    "SWE",
    "Swedish",
    h(210, 50, 62),
    [field(h(208, 70, 38)), nordic(h(48, 95, 55))],
    "The yellow Nordic cross on blue.",
    "Stay neutral, and sell iron ore to whoever pays.",
    "The iron mines of Kiruna feed the German furnaces through Narvik and Luleå. Both sides would like them. Do we arm the north?",
    "svealand",
    wiki("Swedish Army"),
    [
      { name: "Olof Thörnell", trait: "cautious", fielded: "svealand" },
      { name: "Helge Jung", trait: "tenacious" },
      { name: "Ivar Holmquist", trait: "rigid" }
    ],
    [
      ["svealand", "infantry-corps", 2],
      ["norrland", "infantry-corps", 1]
    ]
  ),
  minor(
    "norway",
    "Kingdom of Norway",
    "NOR",
    "Norwegian",
    h(0, 45, 70),
    [field(h(354, 75, 42)), nordic(white, 0.26), nordic(h(222, 70, 30), 0.12)],
    "Design note: the red flag with a blue Nordic cross edged in white.",
    "Stay neutral and keep the sea lanes open.",
    "Narvik ships Swedish ore to Germany, and the British watch our coast. Our army is small. Do we mobilize?",
    "southern-norway",
    wiki("Norwegian Army"),
    [
      { name: "Kristian Laake", trait: "cautious", fielded: "southern-norway" },
      { name: "Otto Ruge", trait: "tenacious" },
      { name: "Carl Gustav Fleischer", trait: "aggressive" }
    ],
    [
      ["southern-norway", "infantry-corps", 1],
      ["northern-norway", "garrison-division", 1]
    ]
  ),
  minor(
    "finland",
    "Republic of Finland",
    "FIN",
    "Finnish",
    h(190, 30, 74),
    [field(white), nordic(h(212, 80, 35))],
    "The blue Nordic cross on white.",
    "Keep Finland free of the Soviet Union, with the Karelian forts.",
    "Leningrad is thirty kilometres from our border, and Moscow knows it. The Mannerheim Line is unfinished. Do we build it, or the army?",
    "southern-finland",
    wiki("Finnish Army"),
    [
      { name: "Carl Gustaf Emil Mannerheim", trait: "master-of-war", fielded: "finnish-karelia" },
      { name: "Hugo Österman", trait: "cautious" },
      { name: "Erik Heinrichs", trait: "tenacious" },
      { name: "Harald Öhquist", trait: "tenacious" }
    ],
    [
      ["southern-finland", "infantry-corps", 2],
      ["finnish-karelia", "infantry-corps", 1],
      ["finnish-lapland", "garrison-division", 1]
    ]
  ),
  minor(
    "baltic-states",
    "Baltic States",
    "BAL",
    "Baltic",
    h(170, 25, 60),
    [hstripes(h(210, 70, 45), h(0, 0, 8), white)],
    "Design note: Estonia's blue, black and white tricolour stands for the three states.",
    "Keep Estonia, Latvia and Lithuania independent between the two giants.",
    "Three small armies, one Baltic Entente, and two great neighbours. Do we look to Berlin, to Moscow, or to each other?",
    "latvia",
    wiki("Baltic states"),
    [
      { name: "Johan Laidoner", trait: "tenacious", fielded: "estonia" },
      { name: "Krišjānis Berķis", trait: "cautious" },
      { name: "Stasys Raštikis", trait: "rigid" }
    ],
    [
      ["estonia", "infantry-corps", 1],
      ["latvia", "infantry-corps", 1],
      ["lithuania", "infantry-corps", 1]
    ]
  ),
  minor(
    "netherlands",
    "Kingdom of the Netherlands",
    "NLD",
    "Dutch",
    h(28, 70, 64),
    [hstripes(h(354, 70, 42), white, h(215, 70, 34))],
    "The red, white and blue tricolour.",
    "Stay neutral at home and hold the Indies' oil against all comers.",
    "The Water Line can flood the approaches to Holland, but the Indies are far away and rich in oil. Where do we send the money?",
    "netherlands",
    wiki("Royal Netherlands Army"),
    [
      { name: "Izaak Reijnders", trait: "cautious", page: "", fielded: "netherlands" },
      { name: "Henri Winkelman", trait: "tenacious" },
      { name: "Hein ter Poorten", trait: "rigid" }
    ],
    [
      ["netherlands", "infantry-corps", 2],
      ["java", "infantry-corps", 1],
      ["sumatra", "garrison-division", 1],
      ["dutch-borneo", "garrison-division", 1]
    ]
  ),
  minor(
    "belgium",
    "Kingdom of Belgium",
    "BEL",
    "Belgian",
    h(48, 45, 70),
    [vstripes(h(0, 0, 8), h(48, 95, 50), h(354, 75, 45))],
    "The black, yellow and red tricolour.",
    "Stay neutral, and hold the Meuse and the forts of Liège.",
    "The king has left the French alliance for neutrality. The forts at Eben-Emael and Liège face Germany. Do we trust neutrality?",
    "belgium",
    wiki("Belgian Army"),
    [
      { name: "Leopold III of Belgium", trait: "tenacious", fielded: "belgium" },
      { name: "Raoul Van Overstraeten", trait: "cautious" },
      { name: "Édouard Van den Bergen", trait: "rigid", page: "" }
    ],
    [
      ["belgium", "infantry-corps", 3],
      ["congo", "garrison-division", 1]
    ]
  ),
  minor(
    "thailand",
    "Kingdom of Siam",
    "THA",
    "Siamese",
    h(300, 25, 70),
    [hstripes(red, white, h(235, 60, 30), white, red)],
    "The Trairanga, red, white and blue.",
    "Keep Siam independent between the British and the French, and win back the lost provinces.",
    "France holds lands in Laos and Cambodia that were once ours, and Japan offers friendship. Do we wait for France to weaken?",
    "siam",
    wiki("Royal Thai Army"),
    [
      { name: "Plaek Phibunsongkhram", trait: "aggressive", fielded: "siam" },
      { name: "Phin Choonhavan", trait: "tenacious" },
      { name: "Phraya Phahonphonphayuhasena", trait: "cautious" }
    ],
    [
      ["siam", "infantry-corps", 2],
      ["southern-siam", "garrison-division", 1]
    ]
  ),
  minor(
    "iran",
    "Imperial State of Iran",
    "IRN",
    "Iranian",
    h(160, 35, 48),
    [hstripes(h(140, 60, 30), white, red), disc(h(45, 90, 50), 0.12)],
    "Design note: the green, white and red tricolour, the lion and sun drawn as a gold disc.",
    "Modernize Iran and keep the British and the Soviets out.",
    "The British run the oil at Abadan and the Soviets watch from the Caucasus. Germany builds our railway. Do we arm the north or the south?",
    "northern-persia",
    wiki("Imperial Iranian Army"),
    [
      { name: "Reza Shah", trait: "rigid", fielded: "northern-persia" },
      { name: "Fazlollah Zahedi", trait: "aggressive" },
      { name: "Haj Ali Razmara", trait: "cautious" }
    ],
    [
      ["northern-persia", "infantry-corps", 2],
      ["southern-persia", "infantry-corps", 1]
    ]
  )
];

/** A smaller power: computer-played by default, objective to keep its own ground. */
function minor(
  id: string,
  name: string,
  abbreviation: string,
  adjective: string,
  color: string,
  flag: readonly FlagLayer[],
  flagNote: string,
  motivation: string,
  hint: string,
  seat: string,
  army: Article,
  generals: readonly General[],
  units: readonly Placement[]
): Side {
  return {
    abbreviation,
    adjective,
    army,
    color,
    flag,
    flagNote,
    generals,
    hint,
    id,
    motivation,
    name,
    objective: `${motivation} Your goal is to hold your capital when the war ends.`,
    objectives: [seat],
    seat,
    units
  };
}

/** Each side's goal. Majors end the game; the rest win with them if their goal holds at the end. */
export type Condition = { readonly "@type": string; readonly "@data": Readonly<Record<string, unknown>> };
const holds = (count: number, of: readonly string[]): Condition => ({
  "@type": "holds-count",
  "@data": { count, of }
});
const lost = (faction: string, of: readonly string[]): Condition => ({
  "@type": "side-holds-at-most",
  "@data": { faction, count: 0, of }
});
const spain = [
  "catalonia",
  "levante",
  "new-castile",
  "aragon",
  "andalusia",
  "old-castile",
  "northern-spain",
  "balearics",
  "spanish-morocco",
  "rio-de-oro"
];
export const goals: Readonly<Record<string, { readonly requires: readonly Condition[]; readonly ends: boolean }>> = {
  germany: {
    requires: [
      holds(1, ["brandenburg"]),
      holds(7, [
        "austria",
        "bohemia",
        "mazovia",
        "belgium",
        "netherlands",
        "northern-france",
        "southern-england",
        "moscow",
        "leningrad",
        "kiev"
      ])
    ],
    ends: true
  },
  japan: {
    requires: [
      holds(1, ["eastern-honshu"]),
      holds(7, [
        "north-china",
        "kiangsu",
        "central-plains",
        "hupeh",
        "szechwan",
        "south-china",
        "luzon",
        "java",
        "malaya",
        "burma",
        "bengal",
        "hawaii",
        "new-south-wales"
      ])
    ],
    ends: true
  },
  italy: {
    requires: [
      holds(1, ["rome"]),
      holds(4, ["egypt", "malta", "tunisia", "greece", "croatia", "provence", "palestine", "sudan"])
    ],
    ends: false
  },
  "united-kingdom": {
    requires: [holds(1, ["southern-england"]), lost("germany", ["brandenburg"]), lost("italy", ["rome"])],
    ends: true
  },
  france: { requires: [holds(1, ["northern-france"]), lost("germany", ["brandenburg"])], ends: true },
  "soviet-union": { requires: [holds(1, ["moscow"]), lost("germany", ["brandenburg"])], ends: true },
  "united-states": {
    requires: [holds(1, ["northeast"]), lost("japan", ["eastern-honshu"]), lost("germany", ["brandenburg"])],
    ends: true
  },
  china: {
    requires: [holds(1, ["szechwan"]), lost("japan", ["north-china", "kiangsu", "central-plains", "hupeh"])],
    ends: true
  },
  "spanish-republic": { requires: [holds(3, ["new-castile", "levante", "catalonia"])], ends: false },
  "nationalist-spain": { requires: [holds(8, spain)], ends: false }
};

/** Wars in force on 1 January 1938. */
export const wars: readonly {
  readonly between: readonly [string, string];
  readonly source: Article;
  readonly note: string;
}[] = [
  {
    between: ["japan", "china"],
    source: wiki("Second Sino-Japanese War"),
    note: "Fought since the Marco Polo Bridge incident of 7 July 1937; Nanking fell on 13 December 1937. Neither side declared war."
  },
  {
    between: ["spanish-republic", "nationalist-spain"],
    source: wiki("Spanish Civil War"),
    note: "The civil war since the rising of 17-18 July 1936. The Republicans took Teruel in the first week of January 1938."
  }
];

/**
 * Treaties in force on 1 January 1938. Mutual assistance treaties are defensive pacts; the Anti-Comintern
 * Pact is a coalition; the rest are plain non-aggression. Related treaties are joined so that no side is
 * in more than four pacts (the engine's limit).
 */
export const treaties: readonly {
  readonly id: string;
  readonly parties: readonly string[];
  readonly pact?: "coalition" | "defensive";
  readonly sources: readonly Article[];
  readonly note: string;
}[] = [
  {
    id: "anti-comintern-pact",
    parties: ["germany", "japan", "italy"],
    pact: "coalition",
    sources: [wiki("Anti-Comintern Pact")],
    note: "Signed by Germany and Japan on 25 November 1936; Italy joined on 6 November 1937. The Rome-Berlin Axis of October 1936 is folded in."
  },
  {
    id: "eastern-pact-system",
    parties: ["france", "soviet-union", "czechoslovakia"],
    pact: "defensive",
    sources: [wiki("Franco-Soviet Treaty of Mutual Assistance"), wiki("Locarno Treaties")],
    note: "The Franco-Soviet treaty of 2 May 1935, the Czechoslovak-Soviet treaty of 16 May 1935 (Soviet help was bound to France acting first) and the Franco-Czechoslovak treaty of mutual guarantee signed at Locarno in 1925, joined as one defensive pact."
  },
  {
    id: "franco-polish-alliance",
    parties: ["france", "poland"],
    pact: "defensive",
    sources: [wiki("Franco-Polish alliance (1921)", "Franco-Polish_alliance_(1921)")],
    note: "The political and military alliance of February 1921."
  },
  {
    id: "little-entente",
    parties: ["czechoslovakia", "romania", "yugoslavia"],
    pact: "defensive",
    sources: [wiki("Little Entente")],
    note: "The alliance of 1920-1921 against Hungarian revision, organized as a standing council in 1933."
  },
  {
    id: "balkan-pact",
    parties: ["greece", "turkey", "romania", "yugoslavia"],
    pact: "defensive",
    sources: [wiki("Balkan Pact")],
    note: "Signed in Athens on 9 February 1934; each guaranteed the others' Balkan borders."
  },
  {
    id: "german-polish-declaration",
    parties: ["germany", "poland"],
    sources: [
      wiki("German–Polish declaration of non-aggression", "German%E2%80%93Polish_declaration_of_non-aggression")
    ],
    note: "Signed on 26 January 1934 for ten years."
  },
  {
    id: "soviet-western-pacts",
    parties: ["soviet-union", "poland", "finland", "baltic-states"],
    sources: [
      wiki("Soviet–Polish Non-Aggression Pact", "Soviet%E2%80%93Polish_Non-Aggression_Pact"),
      wiki("Soviet–Finnish Non-Aggression Pact", "Soviet%E2%80%93Finnish_Non-Aggression_Pact"),
      wiki("Soviet–Lithuanian Non-Aggression Pact", "Soviet%E2%80%93Lithuanian_Non-Aggression_Pact")
    ],
    note: "The Soviet non-aggression treaties with Poland (1932), Finland (1932), Lithuania (1926), Latvia and Estonia (1932), joined as one pact; its western members were at peace with each other too."
  },
  {
    id: "sino-soviet-pact",
    parties: ["china", "soviet-union"],
    sources: [wiki("Sino-Soviet Non-Aggression Pact")],
    note: "Signed on 21 August 1937; Soviet aircraft and volunteers followed."
  },
  {
    id: "treaty-of-saadabad",
    parties: ["turkey", "iran"],
    sources: [wiki("Treaty of Saadabad")],
    note: "Signed on 8 July 1937 by Turkey, Iran, Iraq and Afghanistan; Iraq is held by Britain here, Afghanistan is outside the game."
  },
  {
    id: "rome-protocols",
    parties: ["italy", "austria", "hungary"],
    sources: [wiki("Rome Protocols")],
    note: "Signed on 17 March 1934; Italy's patronage of Austria and Hungary."
  }
];

/** Rivalries: a broken promise to one pleases the other. */
export const rivals: readonly (readonly [string, string])[] = [
  ["germany", "france"],
  ["germany", "soviet-union"],
  ["germany", "poland"],
  ["germany", "czechoslovakia"],
  ["germany", "austria"],
  ["italy", "france"],
  ["italy", "united-kingdom"],
  ["italy", "yugoslavia"],
  ["japan", "china"],
  ["japan", "soviet-union"],
  ["japan", "united-states"],
  ["soviet-union", "poland"],
  ["soviet-union", "finland"],
  ["hungary", "romania"],
  ["hungary", "czechoslovakia"],
  ["bulgaria", "romania"],
  ["spanish-republic", "nationalist-spain"],
  ["thailand", "france"]
];

/** Trust on 1 January 1938 (both ways), where it is not the base. */
export const trust: readonly (readonly [string, string, number])[] = [
  ["germany", "italy", 65],
  ["germany", "japan", 60],
  ["italy", "japan", 55],
  ["germany", "nationalist-spain", 70],
  ["italy", "nationalist-spain", 75],
  ["soviet-union", "spanish-republic", 70],
  ["france", "united-kingdom", 70],
  ["france", "czechoslovakia", 70],
  ["france", "poland", 55],
  ["france", "soviet-union", 40],
  ["united-kingdom", "united-states", 60],
  ["united-kingdom", "soviet-union", 30],
  ["united-states", "china", 60],
  ["united-kingdom", "china", 55],
  ["soviet-union", "china", 55],
  ["czechoslovakia", "romania", 65],
  ["czechoslovakia", "yugoslavia", 65],
  ["greece", "turkey", 65],
  ["germany", "france", 20],
  ["germany", "soviet-union", 10],
  ["germany", "czechoslovakia", 20],
  ["germany", "austria", 25],
  ["italy", "france", 30],
  ["italy", "united-kingdom", 30],
  ["japan", "china", 5],
  ["japan", "soviet-union", 15],
  ["japan", "united-states", 25],
  ["japan", "united-kingdom", 30],
  ["soviet-union", "poland", 20],
  ["soviet-union", "finland", 20],
  ["germany", "poland", 40],
  ["hungary", "czechoslovakia", 20],
  ["hungary", "romania", 20],
  ["spanish-republic", "nationalist-spain", 0],
  ["germany", "spanish-republic", 10],
  ["italy", "spanish-republic", 10],
  ["soviet-union", "nationalist-spain", 10]
];

export interface Motives {
  readonly outlook: string;
  readonly wants: readonly (readonly [string, number])[];
  readonly fears: readonly (readonly [string, number])[];
  readonly bold?: boolean;
}

/** What each computer player wants and fears in its diplomacy. */
export const motives: Readonly<Record<string, Motives>> = {
  germany: {
    outlook: "Rearmed and impatient, hungry for Austria, Bohemia and the East, wary of a war on two fronts",
    wants: [
      ["austria", 10],
      ["bohemia", 9],
      ["mazovia", 7],
      ["northern-france", 6],
      ["moscow", 6]
    ],
    fears: [
      ["france", 0.6],
      ["soviet-union", 0.6],
      ["united-kingdom", 0.5]
    ],
    bold: true
  },
  italy: {
    outlook: "Proud and overstretched, eager for the Mediterranean and Africa, afraid of the British fleet",
    wants: [
      ["egypt", 8],
      ["malta", 7],
      ["tunisia", 6],
      ["greece", 5],
      ["croatia", 4]
    ],
    fears: [
      ["united-kingdom", 0.6],
      ["france", 0.5],
      ["germany", 0.3]
    ],
    bold: true
  },
  japan: {
    outlook: "Bogged down in China, tempted by the oil and rubber of the South, watchful of the Soviets",
    wants: [
      ["hupeh", 9],
      ["central-plains", 8],
      ["szechwan", 6],
      ["java", 7],
      ["malaya", 6]
    ],
    fears: [
      ["soviet-union", 0.6],
      ["united-states", 0.5],
      ["united-kingdom", 0.3]
    ],
    bold: true
  },
  "united-kingdom": {
    outlook: "Wants peace and time to rearm; will fight for France, the Low Countries and the sea lanes",
    wants: [
      ["egypt", 6],
      ["malta", 6],
      ["southern-england", 10]
    ],
    fears: [
      ["germany", 0.7],
      ["italy", 0.4],
      ["japan", 0.4]
    ]
  },
  france: {
    outlook: "Defensive and divided, bound to Prague and Warsaw, needing Britain beside it",
    wants: [
      ["eastern-france", 8],
      ["northern-france", 10]
    ],
    fears: [
      ["germany", 0.8],
      ["italy", 0.4]
    ]
  },
  "soviet-union": {
    outlook:
      "Suspicious of everyone, eager to see the capitalists fight each other, hungry for the borderlands lost in 1920",
    wants: [
      ["eastern-borderlands", 6],
      ["estonia", 5],
      ["latvia", 5],
      ["moldavia", 5],
      ["southern-finland", 4]
    ],
    fears: [
      ["germany", 0.7],
      ["japan", 0.5]
    ],
    bold: true
  },
  "united-states": {
    outlook: "Isolationist and slow to move, friendly to Britain and China, hostile to Japan's empire",
    wants: [
      ["luzon", 6],
      ["hawaii", 6]
    ],
    fears: [
      ["japan", 0.5],
      ["germany", 0.4]
    ]
  },
  china: {
    outlook: "Fighting for its life, looking for any friend who will send arms",
    wants: [
      ["kiangsu", 8],
      ["north-china", 7],
      ["shansi", 5]
    ],
    fears: [["japan", 0.9]]
  },
  "spanish-republic": {
    outlook: "Besieged, dependent on Soviet arms, hoping the democracies will help",
    wants: [
      ["aragon", 8],
      ["andalusia", 6]
    ],
    fears: [
      ["nationalist-spain", 0.9],
      ["italy", 0.5],
      ["germany", 0.4]
    ]
  },
  "nationalist-spain": {
    outlook: "Winning, dependent on German and Italian help, determined to take Madrid",
    wants: [
      ["new-castile", 10],
      ["catalonia", 8],
      ["levante", 8]
    ],
    fears: [
      ["spanish-republic", 0.5],
      ["france", 0.4]
    ],
    bold: true
  },
  poland: {
    outlook: "Proud and isolated between two giants, trusting neither",
    wants: [["mazovia", 10]],
    fears: [
      ["germany", 0.7],
      ["soviet-union", 0.7]
    ]
  },
  czechoslovakia: {
    outlook: "The democracy in the middle, trusting its forts and its allies",
    wants: [["bohemia", 10]],
    fears: [
      ["germany", 0.9],
      ["hungary", 0.4]
    ]
  },
  austria: {
    outlook: "Alone and divided, its independence slipping",
    wants: [["austria", 10]],
    fears: [["germany", 0.9]]
  },
  hungary: {
    outlook: "Revisionist, wanting back the lands of Trianon",
    wants: [
      ["slovakia", 7],
      ["transylvania", 7]
    ],
    fears: [
      ["germany", 0.4],
      ["romania", 0.4]
    ]
  },
  romania: {
    outlook: "Holding Greater Romania against every neighbour",
    wants: [["wallachia", 10]],
    fears: [
      ["soviet-union", 0.6],
      ["hungary", 0.5],
      ["bulgaria", 0.3]
    ]
  },
  yugoslavia: {
    outlook: "A fragile kingdom wary of Italy",
    wants: [["serbia", 10]],
    fears: [
      ["italy", 0.6],
      ["germany", 0.4]
    ]
  },
  greece: {
    outlook: "Neutral, fortifying, wary of Italy and Bulgaria",
    wants: [["greece", 10]],
    fears: [
      ["italy", 0.6],
      ["bulgaria", 0.4]
    ]
  },
  bulgaria: {
    outlook: "Revisionist and poor, wanting the Dobruja back",
    wants: [["dobruja", 7]],
    fears: [
      ["turkey", 0.3],
      ["romania", 0.3]
    ]
  },
  turkey: {
    outlook: "Neutral and cautious, guarding the Straits",
    wants: [["eastern-thrace", 10]],
    fears: [
      ["soviet-union", 0.5],
      ["italy", 0.4]
    ]
  },
  sweden: {
    outlook: "Neutral and armed, selling ore to all",
    wants: [["svealand", 10]],
    fears: [
      ["germany", 0.5],
      ["soviet-union", 0.4]
    ]
  },
  norway: {
    outlook: "Neutral and unready",
    wants: [["southern-norway", 10]],
    fears: [
      ["germany", 0.5],
      ["united-kingdom", 0.3]
    ]
  },
  finland: {
    outlook: "Wary of the Soviet Union, looking for friends",
    wants: [["southern-finland", 10]],
    fears: [["soviet-union", 0.9]]
  },
  "baltic-states": {
    outlook: "Small and exposed between two giants",
    wants: [["latvia", 10]],
    fears: [
      ["soviet-union", 0.8],
      ["germany", 0.5]
    ]
  },
  netherlands: {
    outlook: "Neutral at home, anxious for the Indies",
    wants: [
      ["netherlands", 10],
      ["java", 8]
    ],
    fears: [
      ["germany", 0.6],
      ["japan", 0.6]
    ]
  },
  belgium: { outlook: "Neutral again, behind its forts", wants: [["belgium", 10]], fears: [["germany", 0.8]] },
  thailand: {
    outlook: "Independent and opportunist, eyeing French Indochina",
    wants: [
      ["cochinchina", 5],
      ["annam", 4]
    ],
    fears: [
      ["japan", 0.4],
      ["france", 0.3]
    ]
  },
  iran: {
    outlook: "Neutral and modernizing, resentful of Britain and the Soviets",
    wants: [["northern-persia", 10]],
    fears: [
      ["soviet-union", 0.6],
      ["united-kingdom", 0.6]
    ]
  }
};

/** How long a computer side waits before it attacks: until a turn, or until it is attacked. */
export const holdStances: Readonly<Record<string, { readonly turn?: number; readonly attacked?: boolean }>> = {
  "united-states": { turn: 16, attacked: true },
  "united-kingdom": { turn: 7, attacked: true },
  france: { turn: 7, attacked: true },
  "soviet-union": { turn: 7, attacked: true },
  italy: { turn: 5, attacked: true },
  poland: { attacked: true },
  czechoslovakia: { attacked: true },
  austria: { attacked: true },
  hungary: { turn: 4, attacked: true },
  romania: { attacked: true },
  yugoslavia: { attacked: true },
  greece: { attacked: true },
  bulgaria: { turn: 12, attacked: true },
  turkey: { attacked: true },
  sweden: { attacked: true },
  norway: { attacked: true },
  finland: { attacked: true },
  "baltic-states": { attacked: true },
  netherlands: { attacked: true },
  belgium: { attacked: true },
  thailand: { turn: 12, attacked: true },
  iran: { attacked: true }
};

/**
 * Seasons of propaganda, press campaigns and staged incidents a side needs to make a case for war
 * against another (the consent rule). Dictatorships manufacture consent quickly; democracies,
 * the United States most of all, slowly. Sides not listed take `caseTurnsDefault`.
 */
export const caseTurnsDefault = 2;
export const caseTurns: Readonly<Record<string, number>> = {
  germany: 1,
  japan: 1,
  italy: 2,
  "soviet-union": 2,
  "united-kingdom": 3,
  france: 3,
  "united-states": 4
};

/** Funds paid each season while a case is being made. */
export const caseCost = { funds: 3 };
