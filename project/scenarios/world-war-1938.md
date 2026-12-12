# The World, January 1938: design notes

The `world-war-1938` scenario: the whole world on 1 January 1938, in seasonal turns, on the existing engine. It takes the shape of the classic grand-strategy board games as its model: continent-sized fronts, a few hundred land areas, turns of a few months, the Axis strong in arms at the start and the Allies stronger in industry later. The package is marked `experimental`, so the pickers tag it Experimental. It copies no game's territory list, borders, incomes or setup. The areas come from the political units and provinces of 1938; the numbers are design notes for play, not yet tuned by the harness.

## Files

| File | What it holds |
| --- | --- |
| `scripts/map/world-1938-areas.ts` | Every territory and sub-territory: name, holder, climate zone, chief town, the modern provinces it is made of, terrain, port, and development (industry, farmland, oil), plus victory cities. |
| `scripts/world-geometry.mjs` | Merges Natural Earth provinces into the sub-territories, cuts the world at 141 W (the map wraps there: `wrapWidth` in `map.json` is one turn of longitude, and the camera pans east and west without end), writes `scripts/sources/naturalearth/world-1938.topo.json`. Needs mapshaper. |
| `scripts/fetch-world-sources.ts` | Downloads the world elevation (terrarium, zoom 4) and the river and lake subsets. The only world script that uses the network. |
| `scripts/sources/sea-zones-1938.json` | The 50 sea zones: id, name, climate zone, design note and a rough polygon in longitude and latitude (east of the cut, longitudes run on past 180 to 219). |
| `scripts/map/world-1938.ts`, `scripts/build-world-map.ts` | Projection, frame, the sea zones' grid and straits, labels, rivers and art; builds the SVGs (the zones in `world-sea-zones.svg`), the relief tiles, `map.json` and `sub-territory-topology.json`. |
| `scripts/scenario/world-1938-sides.ts` | The 27 sides: flags, briefings, generals, counters on 1 January 1938, wars and treaties in force, rivalries, trust, AI motives and holds, goals. |
| `scripts/scenario/world-1938-fleets.ts` | The navies: naval yards (Dockyard or Dry dock) by sub-territory, and the starting fleets with their bases. |
| `scripts/build-world-scenario.ts` | Writes `scenario.json` from the files above. |

Rebuild after changing the areas: `node scripts/world-geometry.mjs <admin-1 geojson> <mapshaper> <work dir>`, then `node scripts/build-world-map.ts` (`--package-only` skips the relief), then `node scripts/build-world-scenario.ts`, then `npm run maps:checksums`. After changing only the sides, run the last script alone.

## Scale

- **214 territories, 468 sub-territories.** Europe is cut finely (Germany 7 territories, France 5 at home, the Soviet Union 26 in all); the colonies, Siberia and the deserts coarsely, as the board games do. Small islands and atolls (Gibraltar, Malta, Hong Kong, Midway, Wake, Guam, the Japanese mandates, Fiji) are circles.
- **Turns are seasons** (`turnsPerYear: 4`), from Winter 1938. The game ends after turn 32, Autumn 1945.
- **Counters are corps** (infantry, armour, artillery), divisions (garrisons) and air wings. About 365 counters at the start, 45 of them generals' headquarters; 158 real commanders in the rosters; every side fields its 1938 army at roughly one counter per corps.
- **Sea movement** is through 50 sea zones (below), as in the 1805 scenario: ships sail them, armies cross them two zones a season, with two landings a season per port level. There are no sea lanes between pieces of land.

## Seas and navies

The rules are Revision 3's sea rules, the same as the 1805 scenario's (`project/specs/scenario-package.md`, `src/main/engine/movement/voyage.ts`); only the data is new.

- **50 sea zones**, drawn by hand as rough polygons and clipped to the coast on a 30 km grid (`scripts/map/seaZones.ts`, the 1805 tracer). The North Atlantic is six (the Northwest, North, Central and Eastern Atlantic, the Atlantic Seaboard and the Western Approaches), the Mediterranean three, the Indian Ocean four with the Red Sea and the Persian Gulf besides, the open Pacific twelve, and the coastal seas of Europe, East Asia, the Indies and Australia. A leg is one move, out of a port, from zone to zone, or into a port. New York to Britain is four legs (one season for destroyers and cruisers, two for battleships); California to Japan is five (two seasons for all); the long southern routes take three.
- **The cut at 141 W.** No zone crosses it: the Northeast and Eastern Pacific lie west of it, the Gulf of Alaska, Hawaiian Waters, Central and South Pacific east of it, and the zones either side of the cut touch.
- **Coasts.** Each coastal sub-territory with a port touches the zones whose water lies within two grid cells (three for an island drawn as a circle); a territory meets a zone once, through its best port. Canals and straits are ports that touch both seas: Istanbul (the Straits), Suez, Balboa (Panama) and Hamburg (the Kiel Canal), as Constantinople is in 1805. Other territories with two seas are peninsulas and big islands a ship could sail round in a season (Korea, Kamchatka, Cape York, Sumatra, New Guinea, New South Wales); a short list of coasts is kept off a zone so that no territory joins two seas across land (Aquitaine's Mediterranean coast, Palestine's Red Sea coast, the Anatolian provinces' second sea, and Finnish Lapland's Arctic coast). Narrow straits the grid cannot see are a hand list of zone borders (Gibraltar, Dover, Bab-el-Mandeb, Sunda, Malacca, Cape Horn below the map's edge, and the open water south of the Maldives). The Caspian, the Great Lakes, Hudson Bay and the Arctic coast have no zones; a territory on them that touches no zone has no port at all (port 0, and no port, Dockyard or Dry dock to build), so no ship is built where it could never sail. The old lanes across the Caspian and the Great Lakes are gone.
- **Weather.** Each zone takes a climate zone of the land (maritime, mediterranean, tropical, southern, arctic, desert). Rain closes the sea in winter, as in the scenario's weather tables, so a winter turn can shut a zone.
- **Ships.** No carriers or submarines.

| Ship | Attack / defence | Sea moves | Shore support | Built at | Cost (Production / Manpower) | Upkeep a season |
| --- | --- | --- | --- | --- | --- | --- |
| Destroyer flotilla | 3 / 3 | 4 | none | any port | 6 / 1, one season | 0.25 / 0.05 |
| Cruiser squadron | 5 / 4 | 4 | 1 | Dockyard | 14 / 1, two seasons | 0.5 / 0.05 |
| Battleship squadron | 10 / 9 | 3 | 2 | Dry dock | 28 / 2, three seasons | 1 / 0.1 |

  A battleship squadron is about two armoured corps in price and punch. A Dockyard (12 Production, two seasons) and its upgrade, the Dry dock (18, three seasons), can be built in any port. An army caught at sea defends at -4 (`d20.modifiers.atSeaDefence`, as in 1805).
- **Starting fleets**, about one counter for each fleet, squadron or flotilla of 1938, all in port at their bases:

| Navy | Counters | Where |
| --- | --- | --- |
| British Empire | 4 battleship, 6 cruiser, 2 destroyer | Home Fleet (Scotland, Southern England), Mediterranean Fleet (Malta, Alexandria), China, East Indies, America and West Indies stations, the Australian squadron |
| United States | 4 battleship, 4 cruiser, 3 destroyer | Battle and Scouting Forces (West Coast), Pearl Harbor, the Atlantic (Norfolk, the Northeast), the Asiatic Fleet (Manila) |
| Japan | 2 battleship, 3 cruiser, 2 destroyer | Kure, Yokosuka, Sasebo, the China Area Fleet off Shanghai |
| France | 2 battleship, 3 cruiser, 1 destroyer | Brest, Toulon, Saigon |
| Italy | 1 battleship, 3 cruiser, 2 destroyer | Taranto, La Spezia, Messina |
| Soviet Union | 2 battleship, 1 cruiser, 2 destroyer | Baltic, Black Sea, Vladivostok |
| Germany | 1 battleship (the panzerschiffe), 1 cruiser, 1 destroyer | Wilhelmshaven, Swinemünde |
| Nationalist Spain, Spanish Republic, Netherlands | 1 cruiser each | Ferrol (Palma is in the contested Balearics), Cartagena, Surabaya |

  Naval yards are at the great bases of each navy (the fleets file lists them); most minor navies have none and no fleet.
- **Fleets cannot start wars**: ships fight only sides at war, as in 1805, so the case for war governs the sea as it does the land. A computer counts a side across one sea zone as bordering it when it chooses whom to make its case against.

## Sides

Seven great powers (Germany, Italy, Japan, the British Empire, France, the Soviet Union, the United States), China, the two sides of the Spanish Civil War, and 17 smaller states. The British Empire includes the Dominions and India; France its empire. Portugal, Ireland, Switzerland, Denmark, Latin America, Arabia, Afghanistan, Tibet, Liberia and the Portuguese colonies are scenery.

Simplifications, each a design choice: Egypt and Iraq are British, Albania Italian (Italy ruled it in all but name, and invaded in April 1939), Mongolia and Tuva Soviet, Luxembourg Belgian, Estonia, Latvia and Lithuania one side. The Chinese Communists fight inside the Nationalist side. Shansi, Teruel, Toledo, Jaén and Minorca start contested.

## Economy

Production (funds) comes from industry and oil, Manpower from farmland. Starting income a season, from the areas file:

| Side | Production | Manpower |
| --- | --- | --- |
| Germany | 37 | 15.5 |
| British Empire | 36 | 35.5 |
| Soviet Union | 34 | 30 |
| United States | 33 | 17.5 |
| Japan | 27 | 17.5 |
| France | 17 | 20.5 |
| Italy | 13 | 10.5 |
| Czechoslovakia | 11 | 5.5 |
| China | 3 | 15.5 |

The Axis three start at 77 against the four Allied powers' 120 (China aside), but most Allied industry sits idle behind the holds below, and Germany can take Austria, Czechoslovakia and Poland's 24 for little. The United States starts small and grows by building industry while it holds; the board games' "economic weight grows" comes from the Allies' larger room to develop, not from a scripted schedule.

## Victory

Goals use the engine's goal language. A great power's goal ends the game; the others win with them if their own goal holds when it ends.

- Germany: hold Brandenburg and 7 of Austria, Bohemia, Mazovia, Belgium, the Netherlands, northern France, southern England, Moscow, Leningrad and Kiev. Ends the game.
- Japan: hold eastern Honshu and 7 of northern China, Kiangsu, the Central Plains, Hupeh, Szechwan, south China, Luzon, Java, Malaya, Burma, Bengal, Hawaii and New South Wales. Ends the game.
- Britain: hold southern England while Germany has lost Brandenburg and Italy Rome. France: northern France while Germany has lost Brandenburg. The Soviet Union: Moscow, the same. The United States: the Northeast while Japan has lost eastern Honshu and Germany Brandenburg. China: Szechwan while Japan has lost northern China, Kiangsu, the Central Plains and Hupeh. Each ends the game, and every Allied side whose goal holds then wins with it.
- Italy: hold Rome and 4 of Egypt, Malta, Tunisia, Greece, Croatia, Provence, Palestine and the Sudan. The Republic: hold New Castile, Levante and Catalonia. The Nationalists: hold 8 of Spain's 10 territories. Every smaller state: hold its capital. None ends the game.

## Manufacturing consent: the case for war

The owner's rule: a side must manufacture consent before it goes to war with another. It is an engine rule any scenario may switch on with a `diplomacy.consent` block (`src/main/engine/diplomacy/consent.ts`, tested in `src/test/diplomacy/consent.test.ts`); this is the first scenario to use it. Spain and 1805 leave it off and play as before.

- **The gate.** No army may move into ground (any leg of its path), and no aircraft may raid or support a battle over ground, held by a side its own side is not at war with, unless that side grants it Military Access there or it has a **case for war** against that side. Order validation refuses the order, naming the side.
- **Making a case.** On a side's Diplomacy card, *Build* (under Case for war) queues a request (private until the turn resolves, like an agreement's end). From that turn's income step the case is public: each income step pays the price and counts a turn, until the side's number of turns is reached; a side that cannot pay that turn makes no progress. *Drop* gives one up. Every side sees the cases made against it on that side's card and in the turn report.
- **Cases made by events, free.** A war already in force needs none (Japan and China, the two Spains). Sides that have fought each other in a battle each have one against the other. And when a side moves into, or raids, another's ground on the strength of the case it paid for, the victim and every fellow member of the victim's coalitions and defensive pacts get a made case against it at that turn's income step (reported like any case made). This runs one way: the aggressor's own partners gain nothing against the victim, and answering an attack is never an aggression. So a victim, and the partners a defensive pact obliges to help it, may always answer, even after a raid or a march into empty ground that no battle recorded.
- **Promises and threats.** A joint attack, a paid attack or raid, and an ultimatum (whose refusal is war) are refused at drafting unless the side that would attack has its case against everyone holding the ground, or against the ultimatum's target. No treaty can bind a side to an attack the rules would refuse it.
- **Not gated.** A crisis left unsettled still ends in war at its deadline: a crisis begins only when a side stays in ground it was already in (a revoked Military Access, a holder that came in), so it is an event, not a choice to attack.

Numbers here (turns are seasons; the price is Funds a season):

| Side | Seasons to make a case |
| --- | --- |
| Germany, Japan | 1 |
| Italy, Soviet Union, every smaller state | 2 |
| Britain, France | 3 |
| United States | 4 |

The price is 3 Funds a season for everyone, which is nothing to a great power and a real choice for a small one.

## The computer players: cases and holds

A computer side makes one case at a time, against a side that borders it and stands in its way: one holding ground its goal names (weight 3 for each such bordering territory), one its goal must keep small (2), or a rival (2), never a fellow pact member, and only when it can pay this season (`src/main/ai/diplomacy/cases.ts`, through the same request a person sends). Its planner does not reason about cases: the moves and air missions it plans are filtered through the same gate before they are saved (`src/main/ai/computerPlayer.ts`, like the hold filter below), so a unit it meant to send against a side it has no case against stays where it is.

On top of that, most computer sides *hold* (never attack; they move only within their own ground) until a turn or until another side fights them (`holdUntil` on an AI profile, `src/main/ai/stance.ts`, tested in `src/test/ai/holdUntil.test.ts`). The holds pace the computers to 1938's history; the case rule is what binds a person too. A holding computer begins its case only so that it is made by the turn its hold ends, and one that holds until attacked never begins one: being attacked makes it.

| Side | Holds until |
| --- | --- |
| United States | turn 16 (Winter 1941) or attacked |
| Britain, France, Soviet Union | turn 7 (Summer 1939) or attacked |
| Italy | turn 5 (Winter 1939) or attacked |
| Hungary | turn 4 or attacked |
| Bulgaria, Siam | turn 12 or attacked |
| Other smaller states | attacked |
| Germany, Japan, China, both Spains | they fight from the start |

A human player is never held, but needs its cases like everyone else. A new game opens with the United States at this device and every other side the computer's (`defaultActor`, set by `human` in the sides file).

## Diplomacy

Wars in force: Japan and China, the two Spains. Treaties in force (each a pact with an end turn of 12, renewable): the Anti-Comintern Pact (a coalition); the Franco-Soviet, Czechoslovak-Soviet and Franco-Czechoslovak treaties (joined as one defensive pact); the Franco-Polish alliance, the Little Entente and the Balkan Pact (defensive); the German-Polish declaration, the Soviet pacts with Poland, Finland and the Baltic states (joined), the Sino-Soviet pact, the Treaty of Saadabad and the Rome Protocols (plain non-aggression). Related treaties are joined because no side may be in more than four pacts. Trust, rivals and AI motives are in the sides file; the scorer and temperament numbers are the 1805 scenario's.

## Gaps

- **Cases from battles last for good.** Two sides that have fought keep their cases against each other after a peace treaty; a paid case also stands until its side drops it.
- **No carriers, submarines or convoys.** Navies are surface fleets only; trade is not carried by sea, and there is no commerce war. The 1805 Commercial port trade rule is left out.
- **No whole-world zoom-out.** The camera's widest view is the start framing (Europe and the Atlantic); the rest of the world is reached by panning. On a very wide screen the widest view is narrower still, at most three quarters of the world, so no place is ever drawn twice on screen.
- **No team victory.** Sides win alone or with others whose goals hold when the game ends; there is no Axis or Allied side as such.
- **No scripted events**: no Anschluss, Munich, Molotov-Ribbentrop or Lend-Lease. They can happen through play and diplomacy, or not.
- **No Manifest tree and no voices** for this scenario; the AI's diplomacy speaks in the engine's default words.
- **Borders are modern provinces** merged to approximate 1938, and the Pacific atolls have no land of their own.
- **Untuned.** Incomes, prices, holds and goals are first guesses; nothing here has been through the balance harness.
