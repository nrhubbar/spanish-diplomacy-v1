// The navies of 1 January 1938 for the `world-war-1938` scenario: naval yards and starting fleets.
// A counter is one fleet, squadron or flotilla at its base, not one ship; the counts and stations
// are estimates for play.

import { type Article, wiki } from "./world-1938-sides.ts";

export type ShipTypeId = "destroyer" | "cruiser" | "battleship";

/** A naval yard: a Dockyard builds cruisers, a Dry dock (its upgrade) battleships too. */
export const yards: Readonly<Record<string, "dockyard" | "dry-dock">> = {
  // British Empire
  portsmouth: "dry-dock",
  highlands: "dry-dock",
  belfast: "dockyard",
  valletta: "dry-dock",
  "gibraltar-rock": "dockyard",
  alexandria: "dockyard",
  singapore: "dry-dock",
  "hong-kong-island": "dockyard",
  bombay: "dockyard",
  "cape-town": "dockyard",
  halifax: "dockyard",
  sydney: "dockyard",
  // United States
  "new-york": "dry-dock",
  norfolk: "dry-dock",
  "san-francisco": "dry-dock",
  seattle: "dry-dock",
  honolulu: "dockyard",
  manila: "dockyard",
  balboa: "dockyard",
  // Japan
  tokyo: "dry-dock",
  hiroshima: "dry-dock",
  fukuoka: "dockyard",
  // France
  brest: "dry-dock",
  marseille: "dry-dock",
  tunis: "dockyard",
  saigon: "dockyard",
  dakar: "dockyard",
  // Italy
  genoa: "dry-dock",
  bari: "dry-dock",
  trieste: "dry-dock",
  naples: "dockyard",
  // Germany
  hamburg: "dry-dock",
  pomerania: "dockyard",
  // Soviet Union
  "leningrad-city": "dry-dock",
  odessa: "dry-dock",
  crimea: "dockyard",
  vladivostok: "dockyard",
  // Minor navies
  coruna: "dockyard",
  murcia: "dockyard",
  rotterdam: "dockyard",
  surabaya: "dockyard",
  istanbul: "dockyard",
  stockholm: "dockyard"
};

export interface Fleet {
  readonly id: string;
  readonly name: string;
  readonly factionId: string;
  readonly type: ShipTypeId;
  /** The territory whose port it lies in on 1 January 1938. */
  readonly base: string;
  readonly note: string;
}

export const navies: Readonly<Record<string, Article>> = {
  "united-kingdom": wiki("Royal Navy"),
  "united-states": wiki("United States Navy"),
  japan: wiki("Imperial Japanese Navy"),
  france: wiki("French Navy"),
  italy: wiki("Regia Marina"),
  germany: wiki("Kriegsmarine"),
  "soviet-union": wiki("Soviet Navy"),
  "nationalist-spain": wiki("Spanish Navy"),
  "spanish-republic": wiki("Spanish Republican Navy"),
  netherlands: wiki("Royal Netherlands Navy")
};

const fleet = (factionId: string, id: string, name: string, type: ShipTypeId, base: string, note: string): Fleet => ({
  id,
  name,
  factionId,
  type,
  base,
  note
});

export const fleets: readonly Fleet[] = [
  // British Empire: the largest navy, spread over the world's stations.
  fleet("united-kingdom", "gbr-home-fleet", "Home Fleet", "battleship", "scotland", "the Home Fleet's battleships"),
  fleet(
    "united-kingdom",
    "gbr-battlecruisers",
    "Battlecruiser Squadron",
    "battleship",
    "southern-england",
    "Hood, Renown and Repulse"
  ),
  fleet(
    "united-kingdom",
    "gbr-home-cruisers",
    "Home Fleet cruisers",
    "cruiser",
    "scotland",
    "the Home Fleet's cruiser squadrons"
  ),
  fleet(
    "united-kingdom",
    "gbr-home-destroyers",
    "Home Fleet destroyers",
    "destroyer",
    "southern-england",
    "the Home Fleet's destroyer flotillas"
  ),
  fleet(
    "united-kingdom",
    "gbr-mediterranean-fleet",
    "Mediterranean Fleet",
    "battleship",
    "malta",
    "the Mediterranean Fleet's battleships at Malta"
  ),
  fleet(
    "united-kingdom",
    "gbr-alexandria-squadron",
    "Alexandria squadron",
    "battleship",
    "egypt",
    "the battleships sent to Alexandria in the Abyssinian crisis"
  ),
  fleet(
    "united-kingdom",
    "gbr-mediterranean-cruisers",
    "Mediterranean cruisers",
    "cruiser",
    "malta",
    "the Mediterranean Fleet's cruiser squadrons"
  ),
  fleet(
    "united-kingdom",
    "gbr-mediterranean-destroyers",
    "Mediterranean destroyers",
    "destroyer",
    "malta",
    "the Mediterranean Fleet's destroyer flotillas"
  ),
  fleet("united-kingdom", "gbr-china-station", "China Station", "cruiser", "hong-kong", "the China Station's cruisers"),
  fleet(
    "united-kingdom",
    "gbr-east-indies",
    "East Indies Station",
    "cruiser",
    "ceylon",
    "the East Indies Station at Trincomalee"
  ),
  fleet(
    "united-kingdom",
    "gbr-america-west-indies",
    "America and West Indies Station",
    "cruiser",
    "maritimes",
    "the America and West Indies Station's cruisers"
  ),
  fleet(
    "united-kingdom",
    "gbr-australian-squadron",
    "Australian Squadron",
    "cruiser",
    "new-south-wales",
    "the Royal Australian Navy's cruisers"
  ),
  // United States: the Battle Force in the Pacific, a squadron in the Atlantic, the Asiatic Fleet.
  fleet(
    "united-states",
    "usa-battle-force",
    "Battle Force",
    "battleship",
    "west-coast",
    "the Battle Force's battleships at San Pedro"
  ),
  fleet(
    "united-states",
    "usa-battleship-division-two",
    "Battleship Division Two",
    "battleship",
    "west-coast",
    "more of the Battle Force's battleships"
  ),
  fleet(
    "united-states",
    "usa-battleship-division-four",
    "Battleship Division Four",
    "battleship",
    "west-coast",
    "more of the Battle Force's battleships"
  ),
  fleet(
    "united-states",
    "usa-scouting-force",
    "Scouting Force",
    "cruiser",
    "west-coast",
    "the Scouting Force's heavy cruisers"
  ),
  fleet(
    "united-states",
    "usa-destroyers-battle-force",
    "Destroyers, Battle Force",
    "destroyer",
    "west-coast",
    "the Battle Force's destroyer squadrons"
  ),
  fleet(
    "united-states",
    "usa-hawaiian-detachment",
    "Hawaiian detachment",
    "cruiser",
    "hawaii",
    "the ships based at Pearl Harbor"
  ),
  fleet(
    "united-states",
    "usa-hawaiian-destroyers",
    "Pearl Harbor destroyers",
    "destroyer",
    "hawaii",
    "the destroyers based at Pearl Harbor"
  ),
  fleet(
    "united-states",
    "usa-training-squadron",
    "Training Squadron",
    "battleship",
    "southeast",
    "the Atlantic's old battleships at Norfolk"
  ),
  fleet(
    "united-states",
    "usa-atlantic-cruisers",
    "Atlantic cruisers",
    "cruiser",
    "northeast",
    "the cruisers kept in the Atlantic"
  ),
  fleet(
    "united-states",
    "usa-asiatic-fleet",
    "Asiatic Fleet",
    "cruiser",
    "luzon",
    "Augusta, the Asiatic Fleet's flagship, at Manila"
  ),
  fleet(
    "united-states",
    "usa-asiatic-destroyers",
    "Asiatic destroyers",
    "destroyer",
    "luzon",
    "the Asiatic Fleet's destroyers at Cavite"
  ),
  // Japan: the Combined Fleet in home waters and a fleet off China.
  fleet(
    "japan",
    "jpn-first-fleet",
    "First Fleet",
    "battleship",
    "western-honshu",
    "the First Fleet's battleships at Kure"
  ),
  fleet(
    "japan",
    "jpn-first-fleet-second-division",
    "Battleship Division Three",
    "battleship",
    "eastern-honshu",
    "the fast battleships at Yokosuka"
  ),
  fleet(
    "japan",
    "jpn-second-fleet",
    "Second Fleet",
    "cruiser",
    "kyushu",
    "the Second Fleet's heavy cruisers at Sasebo"
  ),
  fleet(
    "japan",
    "jpn-cruiser-division-four",
    "Cruiser Division Four",
    "cruiser",
    "eastern-honshu",
    "the heavy cruisers at Yokosuka"
  ),
  fleet(
    "japan",
    "jpn-destroyer-squadron-one",
    "Destroyer Squadron One",
    "destroyer",
    "western-honshu",
    "the First Fleet's destroyers"
  ),
  fleet(
    "japan",
    "jpn-destroyer-squadron-two",
    "Destroyer Squadron Two",
    "destroyer",
    "kyushu",
    "the Second Fleet's destroyers"
  ),
  fleet("japan", "jpn-china-area-fleet", "China Area Fleet", "cruiser", "kiangsu", "the China Area Fleet off Shanghai"),
  // France: an Atlantic and a Mediterranean squadron.
  fleet(
    "france",
    "fra-atlantic-squadron",
    "Atlantic Squadron",
    "battleship",
    "western-france",
    "the Atlantic squadron at Brest"
  ),
  fleet(
    "france",
    "fra-mediterranean-squadron",
    "Mediterranean Squadron",
    "battleship",
    "provence",
    "the Mediterranean squadron at Toulon"
  ),
  fleet("france", "fra-brest-cruisers", "Brest cruisers", "cruiser", "western-france", "the light cruisers at Brest"),
  fleet("france", "fra-toulon-cruisers", "Toulon cruisers", "cruiser", "provence", "the heavy cruisers at Toulon"),
  fleet(
    "france",
    "fra-contre-torpilleurs",
    "Contre-torpilleurs",
    "destroyer",
    "provence",
    "the large destroyers at Toulon"
  ),
  fleet("france", "fra-far-east", "Far East Naval Forces", "cruiser", "cochinchina", "Lamotte-Picquet at Saigon"),
  // Italy: the battle squadron at Taranto and the cruisers.
  fleet(
    "italy",
    "ita-first-squadron",
    "First Squadron",
    "battleship",
    "southern-italy",
    "Cesare and Cavour at Taranto"
  ),
  fleet(
    "italy",
    "ita-taranto-cruisers",
    "Taranto cruisers",
    "cruiser",
    "southern-italy",
    "the heavy cruisers at Taranto"
  ),
  fleet(
    "italy",
    "ita-second-squadron",
    "Second Squadron",
    "cruiser",
    "northern-italy",
    "the light cruisers at La Spezia"
  ),
  fleet("italy", "ita-third-division", "Third Cruiser Division", "cruiser", "sicily", "the heavy cruisers at Messina"),
  fleet("italy", "ita-destroyers", "Destroyer flotillas", "destroyer", "southern-italy", "the fleet's destroyers"),
  fleet(
    "italy",
    "ita-sicily-destroyers",
    "Sicily flotillas",
    "destroyer",
    "sicily",
    "the destroyers and torpedo boats at Messina and Augusta"
  ),
  // Germany: the panzerschiffe, the cruisers and the destroyers.
  fleet(
    "germany",
    "ger-panzerschiffe",
    "Panzerschiffe",
    "battleship",
    "hanover",
    "Deutschland, Admiral Scheer and Admiral Graf Spee at Wilhelmshaven"
  ),
  fleet("germany", "ger-cruisers", "Cruisers", "cruiser", "hanover", "the light cruisers"),
  fleet("germany", "ger-destroyers", "Destroyers", "destroyer", "brandenburg", "the first destroyers, at Swinemünde"),
  // Soviet Union: the Baltic, Black Sea and Pacific fleets.
  fleet(
    "soviet-union",
    "sov-baltic-fleet",
    "Baltic Fleet",
    "battleship",
    "leningrad",
    "Marat and Oktyabrskaya Revolutsiya at Kronstadt"
  ),
  fleet(
    "soviet-union",
    "sov-baltic-destroyers",
    "Baltic destroyers",
    "destroyer",
    "leningrad",
    "the Baltic Fleet's destroyers"
  ),
  fleet(
    "soviet-union",
    "sov-black-sea-fleet",
    "Black Sea Fleet",
    "battleship",
    "southern-ukraine",
    "Parizhskaya Kommuna at Sevastopol"
  ),
  fleet(
    "soviet-union",
    "sov-black-sea-cruisers",
    "Black Sea cruisers",
    "cruiser",
    "southern-ukraine",
    "the Black Sea Fleet's cruisers"
  ),
  fleet(
    "soviet-union",
    "sov-pacific-fleet",
    "Pacific Fleet",
    "destroyer",
    "soviet-far-east",
    "the Pacific Fleet's destroyers at Vladivostok"
  ),
  // Minor navies that mattered: the two Spains' cruisers and the Dutch in the Indies.
  fleet(
    "nationalist-spain",
    "nat-cruiser-division",
    "Cruiser division",
    "cruiser",
    "northern-spain",
    "Canarias and Almirante Cervera, who worked from Palma, based here at Ferrol, as the Balearics are contested"
  ),
  fleet(
    "spanish-republic",
    "rep-fleet",
    "Republican fleet",
    "cruiser",
    "levante",
    "Libertad, Méndez Núñez and the destroyers at Cartagena"
  ),
  fleet(
    "netherlands",
    "ned-east-indies-squadron",
    "East Indies Squadron",
    "cruiser",
    "java",
    "the cruisers at Surabaya"
  )
];
