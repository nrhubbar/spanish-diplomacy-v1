# Manifest trees, Europe 1805, secondary powers (card manifest-1805-b)

Six sides of `third-coalition-1805`: Ottoman Empire, Spain, Portugal, Batavian Republic, Denmark-Norway, Sweden. Data: `src/scenarios/third-coalition-1805/manifest/<faction-id>.json`; test: `src/test/manifest/content/europe1805b.test.ts`.

How prices were set: each effect is priced with `suggestedPrice` (default constants with the grant ratio set to 1; flows are 4.5 turns of value), summed per item. Grants are priced at full worth (grant ratio 1). The chosen price is the suggestion for every item. No item grants Funds or Manpower; a repeatable item grants a unit and costs the unit's own recruit price. The assumptions are card a's (src/test/manifest/content/support.ts): a die point or command bonus has scope 1; a defence bonus touches a quarter of its battles for each territory named, at most all; a replenish discount sits on 6 Funds a turn; a unit discount applies to one purchase in two and a building discount to one in four; a battle-grade change saves the points between the old row and the new, on 110 Funds of army in 20% of the attacks; a building grant builds one building, priced for one site; a Recruit slot is worth 1 Funds a turn; a unit grant costs the unit's Funds plus Manpower. Each item also carries a 'design note' with its history and its price line. Contested items live in manifest/rivalry-b.json (branch rivalry, ids rivalry-...).

Sources are the scenario's own `sources` ids (Wikipedia articles already in `scenario.json`); an item with none carries only a design note. No book or archive is cited.

## Ottoman Empire (20 items of its own, plus the common items)

| Item | Kind | Branch | Price (table / chosen) | Turns | Requires / closed by | Effect | Source |
|---|---|---|---|---|---|---|---|
| New Order Magazines | unique | New Order | 10 / 10 | 2 | none | one Supply depot in the capital part of the first of Thrace you hold | enwiki-nizam-i-djedid-army |
| European Drill | unique | New Order | 4 / 4 | 2 | New Order Magazines; closed by Janissary Pay Deal | +1 on the die when you attack; +1 on the die when you defend | enwiki-nizam-i-djedid-army |
| Janissary Pay Deal | unique | New Order | 7 / 7 | 1 | closed by European Drill | Janissaries costs 3 Funds less | enwiki-nizam-i-djedid-army |
| Engineering School | unique | New Order | 5 / 5 | 2 | New Order Magazines | Foot artillery costs 2 Funds less | enwiki-nizam-i-djedid-army |
| New Regiments | unique | New Order | 7 / 7 | 2 | European Drill | Line infantry division costs 3 Funds less | enwiki-nizam-i-djedid-army |
| Provincial Levy | repeatable | Provinces | 8 / 8 | 2 | none | 1 Militia and landwehr at Western Anatolia, Central Anatolia, Thrace | design note |
| Trust the Pashas | unique | Provinces | 5 / 5 | 2 | closed by Crown Governors | +1 Recruit order a turn in Egypt, Syria, Albania | enwiki-muhammad-ali-of-egypt |
| Crown Governors | unique | Provinces | 5 / 5 | 1 | closed by Trust the Pashas | replacing losses 20% cheaper | design note |
| Ali Pasha's Troops | unique | Provinces | 22 / 22 | 2 | Trust the Pashas; hold Albania | 2 Light infantry brigade at Albania | enwiki-ali-pasha-of-yanina |
| Pardon the Rebels | unique | Provinces | 5 / 5 | 1 | hold Vidin | beaten units recover their morale | enwiki-osman-pazvantoglu |
| New Revenue Treasury | unique | Treasury | 7 / 7 | 2 | closed by Sell Tax Leases | replacing losses 25% cheaper | enwiki-nizam-i-djedid-army |
| Sell Tax Leases | unique | Treasury | 5 / 5 | 1 | closed by New Revenue Treasury | +1 Recruit order a turn in Bulgaria, Wallachia, Moldavia | design note |
| Danube Fortress | unique | Frontier | 17 / 17 | 3 | hold Wallachia | one Fortress in the capital part of the first of Wallachia you hold | design note |
| Straits Batteries | unique | Frontier | 4 / 4 | 2 | none | +2 defence in Thrace, Bulgaria, Macedonia, Western Anatolia | design note |
| Belgrade Garrison | unique | Frontier | 14 / 14 | 2 | hold Belgrade | 1 Janissaries at Bosnia | enwiki-first-serbian-uprising |
| Last Stand | unique, setback | Frontier | 10 / 10 | 1 | enemy next to seat; turn 4+ | defender loses only 10% in defender-driven-out | design note |
| Russian Alliance | unique | Court and Powers | 6 / 6 | 1 | closed by French Instructors | +3 defence in Moldavia, Wallachia, Bulgaria, Thrace | design note |
| French Instructors | unique | Court and Powers | 6 / 6 | 1 | closed by Russian Alliance | +1 in battles with a general; +1 on the die when you attack; +1 on the die when you defend | design note |
| Tophane Foundry | unique | Treasury | 15 / 15 | 2 | Gun foundry in Thrace | 1 Foot artillery at Thrace | design note |
| Kapudan Pasha's Fleet | unique | Frontier | 4 / 4 | 2 | none | +2 defence in Crete, Cyprus, Western Anatolia, Egypt | design note |

Computer plan: New Order Magazines, European Drill, Engineering School, New Regiments, New Revenue Treasury, Trust the Pashas, Ali Pasha's Troops, Provincial Levy, Danube Fortress, Belgrade Garrison, Russian Alliance, Tophane Foundry, Straits Batteries, Pardon the Rebels.

## Kingdom of Spain (20 items of its own, plus the common items)

| Item | Kind | Branch | Price (table / chosen) | Turns | Requires / closed by | Effect | Source |
|---|---|---|---|---|---|---|---|
| Seville Foundry | unique | The Fleet | 16 / 16 | 3 | none | one Gun foundry in the capital part of the first of Andalusia you hold | design note |
| Naval Stores | unique | The Fleet | 5 / 5 | 2 | hold Cádiz | replacing losses 20% cheaper | design note |
| Combined Fleet | unique | The Fleet | 4 / 4 | 2 | by turn 3; closed by Fleet in Port | +2 on the die when you attack | enwiki-manuel-godoy |
| Fleet in Port | unique | The Fleet | 4 / 4 | 1 | closed by Combined Fleet | +2 defence in Andalusia, Valencia, Aragon, Balearic Islands | design note |
| Rebuild the Fleet | unique | The Fleet | 5 / 5 | 2 | Naval Stores; turn 5+ | +1 Recruit order a turn in Andalusia | design note |
| American Silver | unique | Silver and Crown | 8 / 8 | 3 | hold Cádiz; closed by Royal Bonds | replacing losses 30% cheaper | design note |
| Royal Bonds | unique | Silver and Crown | 5 / 5 | 1 | closed by American Silver | +1 Recruit order a turn in Castile | design note |
| French Alliance | unique | France | 7 / 7 | 1 | closed by Talk to London | +1 in battles with a general; beaten units recover their morale | enwiki-manuel-godoy |
| Talk to London | unique | France | 7 / 7 | 1 | closed by French Alliance | +1 defence in Andalusia, Valencia, Aragon, Balearic Islands; attacker loses only 5% in attack-checked | design note |
| Army Reform | unique | The Army | 5 / 5 | 2 | none | Line infantry division costs 2 Funds less | enwiki-spanish-army-peninsular-war |
| Artillery College | unique | The Army | 9 / 9 | 2 | Army Reform; Gun foundry in Castile | Foot artillery costs 4 Funds less | design note |
| Provincial Militia | repeatable | The Army | 8 / 8 | 2 | none | 1 Militia and landwehr at Andalusia, Castile, Valencia | enwiki-spanish-army-peninsular-war |
| Royal Guards | unique | The Army | 21 / 21 | 2 | Supply depot in Castile; Gun foundry in Castile | 1 Grenadier division at Castile | design note |
| Tuscan Garrison | unique | Coast and Colonies | 8 / 8 | 2 | hold Tuscany | 1 Militia and landwehr at Tuscany | design note |
| Coast Batteries | unique | Coast and Colonies | 6 / 6 | 2 | none | +3 defence in Andalusia, Valencia, Aragon, Balearic Islands, Asturias | design note |
| Valencia Fortress | unique | Coast and Colonies | 17 / 17 | 3 | none | one Fortress in the capital part of the first of Valencia you hold | design note |
| Call Up Reserves | unique, setback | Coast and Colonies | 9 / 9 | 1 | enemy next to seat; turn 4+ | +2 Recruit order a turn in Castile | design note |
| Seville Hospital | unique | Coast and Colonies | 8 / 8 | 2 | none | one Military hospital in the capital part of the first of Andalusia you hold | design note |
| Frontier Forts | contested | undefined | 6 / 6 | 2 | none | +3 defence in Southern Portugal, Northern Portugal, Castile, Asturias, Andalusia | enwiki-portuguese-army |
| French Grenadiers | contested | undefined | 21 / 21 | 2 | none | 1 Grenadier division at Holland, Castile | enwiki-batavian-republic |

Computer plan: Seville Foundry, Naval Stores, Combined Fleet, French Alliance, American Silver, Army Reform, Artillery College, Provincial Militia, Royal Guards, Coast Batteries, Valencia Fortress, Tuscan Garrison, Frontier Forts, French Grenadiers.

## Kingdom of Portugal (20 items of its own, plus the common items)

| Item | Kind | Branch | Price (table / chosen) | Turns | Requires / closed by | Effect | Source |
|---|---|---|---|---|---|---|---|
| English Alliance | unique | English Alliance | 4 / 4 | 2 | closed by Pay France for Peace | +1 in battles with a general; +2 defence in Southern Portugal, Northern Portugal | enwiki-portuguese-army |
| Pay France for Peace | unique | Neutrality | 4 / 4 | 1 | closed by English Alliance | +2 on the die when you defend | enwiki-john-vi-of-portugal |
| Light Troops Legion | unique | The Army | 22 / 22 | 2 | none | 2 Light infantry brigade at Southern Portugal, Northern Portugal | enwiki-portuguese-army |
| Alorna's Reforms | unique | The Army | 5 / 5 | 2 | Light Troops Legion; closed by Home Militia | Line infantry division costs 2 Funds less | enwiki-portuguese-army |
| Home Militia | unique | The Army | 5 / 5 | 1 | closed by Alorna's Reforms | Militia and landwehr costs 2 Funds less | design note |
| Tagus Fortress | unique | Ports and Coast | 17 / 17 | 3 | none | one Fortress in the capital part of the first of Southern Portugal you hold | design note |
| Brazil Gold | unique | Brazil | 5 / 5 | 1 | closed by Brazil Trade | +1 Recruit order a turn in Southern Portugal | enwiki-john-vi-of-portugal |
| Brazil Trade | unique | Brazil | 7 / 7 | 2 | closed by Brazil Gold | replacing losses 25% cheaper | design note |
| Oporto Levies | unique | The Army | 5 / 5 | 2 | hold Oporto | +1 Recruit order a turn in Northern Portugal | design note |
| Alentejo Horse Depot | unique | The Army | 12 / 12 | 2 | hold Elvas | one Remount depot in the capital part of the first of Southern Portugal you hold | design note |
| Cavalry Regiments | unique | The Army | 11 / 11 | 2 | Alentejo Horse Depot | 1 Light cavalry brigade at Southern Portugal | design note |
| Close the Ports | unique | Neutrality | 3 / 3 | 1 | closed by Open Ports to Britain | +3 defence in Southern Portugal, Northern Portugal | design note |
| Open Ports to Britain | unique | Neutrality | 4 / 4 | 1 | closed by Close the Ports | replacing losses 15% cheaper | design note |
| Call Out the Militia | repeatable | The Army | 8 / 8 | 2 | none | 1 Militia and landwehr at Northern Portugal, Southern Portugal | enwiki-portuguese-army |
| Appeal to Britain | unique, setback | English Alliance | 16 / 16 | 1 | enemy next to seat; turn 4+ | 1 Line infantry division at Southern Portugal | design note |
| Royal Marine Brigade | unique | English Alliance | 11 / 11 | 2 | English Alliance | 1 Light infantry brigade at Southern Portugal, Northern Portugal | design note |
| Treasury Bills | unique | Brazil | 8 / 8 | 3 | hold Lisbon | replacing losses 30% cheaper | design note |
| Coimbra Engineers | unique | Ports and Coast | 3 / 3 | 2 | none | Fortress costs 3 Funds less | design note |
| Border Skirmishers | unique | The Army | 10 / 10 | 2 | Light Troops Legion | attacker loses only 10% in attacker-repulsed | design note |
| Frontier Forts | contested | undefined | 6 / 6 | 2 | none | +3 defence in Southern Portugal, Northern Portugal, Castile, Asturias, Andalusia | enwiki-portuguese-army |

Computer plan: English Alliance, Royal Marine Brigade, Light Troops Legion, Alorna's Reforms, Brazil Trade, Tagus Fortress, Oporto Levies, Alentejo Horse Depot, Cavalry Regiments, Close the Ports, Call Out the Militia, Treasury Bills, Frontier Forts.

## Batavian Republic (21 items of its own, plus the common items)

| Item | Kind | Branch | Price (table / chosen) | Turns | Requires / closed by | Effect | Source |
|---|---|---|---|---|---|---|---|
| Flotilla for Boulogne | unique | The Fleet | 6 / 6 | 2 | closed by Fleet at the Texel | +2 on the die when you attack; +1 in battles with a general | enwiki-batavian-republic |
| Fleet at the Texel | unique | The Fleet | 6 / 6 | 1 | closed by Flotilla for Boulogne | +3 defence in Holland; replacing losses 15% cheaper | design note |
| Den Helder Yards | unique | The Fleet | 5 / 5 | 2 | Flotilla for Boulogne or Fleet at the Texel | Foot artillery costs 2 Funds less | design note |
| Gunnery Drill | unique | The Fleet | 2 / 2 | 1 | Fleet at the Texel | +1 on the die when you defend | design note |
| Strong Executive | unique | France | 5 / 5 | 1 | closed by Provincial Rights | beaten units recover their morale | enwiki-batavian-republic |
| Provincial Rights | unique | France | 5 / 5 | 1 | closed by Strong Executive | +1 Recruit order a turn in Holland | design note |
| Unified Taxes | unique | Finance | 7 / 7 | 2 | closed by Regents' Loans | replacing losses 25% cheaper | design note |
| Regents' Loans | unique | Finance | 5 / 5 | 1 | closed by Unified Taxes | Fortress costs 4 Funds less | design note |
| Bankers' Terms | unique | Finance | 3 / 3 | 1 | Unified Taxes or Regents' Loans | Supply depot costs 3 Funds less | design note |
| Amsterdam Exchange | unique | Finance | 8 / 8 | 3 | hold Amsterdam | replacing losses 30% cheaper | design note |
| Dutch Contingent | unique | The Army | 16 / 16 | 2 | none | 1 Line infantry division at Holland | enwiki-jean-baptiste-dumonceau |
| Army Reform | unique | The Army | 5 / 5 | 2 | Dutch Contingent | Line infantry division costs 2 Funds less | design note |
| Dutch Hussars | unique | The Army | 11 / 11 | 2 | none | 1 Light cavalry brigade at Holland | design note |
| Artillery Park | unique | The Army | 15 / 15 | 2 | Gun foundry in Holland | 1 Foot artillery at Holland | design note |
| Marine Battalions | unique | The Fleet | 11 / 11 | 2 | none | 1 Light infantry brigade at Holland | design note |
| Open the Sluices | unique, setback | Dikes and Waters | 12 / 12 | 1 | enemy next to seat; turn 4+ | +3 defence in Holland; defender loses only 10% in defender-pushed-back | design note |
| Polder Fortress | unique | Dikes and Waters | 17 / 17 | 3 | none | one Fortress in the capital part of the first of Holland you hold | design note |
| Dutch Magazines | unique | Dikes and Waters | 10 / 10 | 2 | none | one Supply depot in the capital part of the first of Holland you hold | design note |
| Seamen Ashore | repeatable | The Army | 8 / 8 | 2 | none | 1 Militia and landwehr at Holland | design note |
| French Reinforcements | unique | France | 32 / 32 | 2 | Flotilla for Boulogne | 2 Line infantry division at Holland | enwiki-batavian-republic |
| French Grenadiers | contested | undefined | 21 / 21 | 2 | none | 1 Grenadier division at Holland, Castile | enwiki-batavian-republic |

Computer plan: Fleet at the Texel, Gunnery Drill, Unified Taxes, Bankers' Terms, Dutch Contingent, Army Reform, Polder Fortress, Provincial Rights, Dutch Hussars, Seamen Ashore, Den Helder Yards, Dutch Magazines, Artillery Park, French Grenadiers.

## Denmark and Norway (20 items of its own, plus the common items)

| Item | Kind | Branch | Price (table / chosen) | Turns | Requires / closed by | Effect | Source |
|---|---|---|---|---|---|---|---|
| Armed Neutrality | unique | Court and Neutrality | 6 / 6 | 1 | closed by Russian Guarantee | +1 on the die when you defend; replacing losses 15% cheaper | enwiki-denmark-norway |
| Russian Guarantee | unique | Court and Neutrality | 7 / 7 | 1 | closed by Armed Neutrality | +2 defence in Jutland, Zealand; +1 Recruit order a turn in Jutland | enwiki-denmark-norway |
| Ships of the Line | unique | The Fleet | 7 / 7 | 2 | closed by Gunboat Flotilla | +1 in battles with a general; +1 Recruit order a turn in Zealand | enwiki-denmark-norway |
| Gunboat Flotilla | unique | The Fleet | 6 / 6 | 1 | closed by Ships of the Line | +3 defence in Zealand, Jutland, Southern Norway, Northern Norway | design note |
| Kronborg Batteries | unique | The Sound | 5 / 5 | 2 | hold Copenhagen | +3 defence in Zealand; Fortress costs 3 Funds less | design note |
| Trondheim Fortress | unique | Norway | 17 / 17 | 3 | hold Trondheim | one Fortress in the capital part of the first of Northern Norway you hold | design note |
| Holstein Cordon | unique | The Army | 16 / 16 | 2 | Armed Neutrality | 1 Line infantry division at Jutland | enwiki-johann-ewald |
| Army Commission | unique | The Army | 7 / 7 | 2 | closed by Land Defence Militia | Line infantry division costs 3 Funds less | enwiki-frederick-vi-of-denmark |
| Land Defence Militia | unique | The Army | 5 / 5 | 1 | closed by Army Commission | Militia and landwehr costs 2 Funds less | design note |
| Norwegian Ski Troops | unique | Norway | 11 / 11 | 2 | none | 1 Light infantry brigade at Southern Norway, Northern Norway | design note |
| Kongsberg Silver | unique | Norway | 16 / 16 | 3 | closed by Timber Trade | one Gun foundry in the capital part of the first of Southern Norway you hold | design note |
| Timber Trade | unique | Norway | 7 / 7 | 2 | closed by Kongsberg Silver | replacing losses 25% cheaper | enwiki-denmark-norway |
| Sea Cadet Academy | unique | The Fleet | 2 / 2 | 2 | none | +1 on the die when you attack | design note |
| Frederik's Hospital | unique | The Army | 8 / 8 | 2 | none | one Military hospital in the capital part of the first of Zealand you hold | design note |
| Seamen's Muster | repeatable | The Fleet | 8 / 8 | 2 | none | 1 Militia and landwehr at Zealand, Jutland | design note |
| Man the Batteries | unique, setback | The Sound | 9 / 9 | 1 | enemy next to seat; turn 4+ | +3 defence in Zealand, Jutland, Southern Norway, Northern Norway; replacing losses 10% cheaper | design note |
| Danish Dragoons | unique | The Army | 11 / 11 | 2 | Army Commission | 1 Light cavalry brigade at Jutland | design note |
| Eider Canal | unique | The Sound | 5 / 5 | 2 | hold Kiel | +1 Recruit order a turn in Jutland | design note |
| Life Guards | unique | The Army | 21 / 21 | 2 | Gun foundry in Zealand | 1 Grenadier division at Zealand | design note |
| Command of the Sound | contested | undefined | 7 / 7 | 2 | none | +2 defence in Zealand, Götaland; +1 Recruit order a turn in Zealand, Götaland | enwiki-denmark-norway |

Computer plan: Armed Neutrality, Holstein Cordon, Kronborg Batteries, Gunboat Flotilla, Army Commission, Danish Dragoons, Norwegian Ski Troops, Timber Trade, Sea Cadet Academy, Trondheim Fortress, Eider Canal, Seamen's Muster, Command of the Sound.

## Kingdom of Sweden (20 items of its own, plus the common items)

| Item | Kind | Branch | Price (table / chosen) | Turns | Requires / closed by | Effect | Source |
|---|---|---|---|---|---|---|---|
| The King's Crusade | unique | The King | 7 / 7 | 1 | closed by Council's Caution | +1 on the die when you attack; beaten units recover their morale | enwiki-swedish-army |
| Council's Caution | unique | The King | 7 / 7 | 1 | closed by The King's Crusade | replacing losses 25% cheaper | design note |
| Pomeranian Corps | unique | Pomerania | 16 / 16 | 2 | hold Swedish Pomerania | 1 Line infantry division at Swedish Pomerania, Finland | enwiki-swedish-army |
| Armfelt's Staff | unique | Pomerania | 4 / 4 | 2 | Pomeranian Corps | +2 in battles with a general | design note |
| Hanover Landing Plan | unique | Pomerania | 13 / 13 | 2 | Pomeranian Corps; closed by Hold Pomerania | 1 Light infantry brigade at Swedish Pomerania; +1 on the die when you attack | design note |
| Hold Pomerania | unique | Pomerania | 11 / 11 | 2 | closed by Hanover Landing Plan | +3 defence in Swedish Pomerania, Finland; 1 Militia and landwehr at Swedish Pomerania | design note |
| Archipelago Fleet | unique | Fleet and Coast | 7 / 7 | 2 | closed by Fleet of the Line | +3 defence in Finland, Svealand, Götaland; Light infantry brigade costs 1 Funds less | design note |
| Fleet of the Line | unique | Fleet and Coast | 7 / 7 | 2 | closed by Archipelago Fleet | +1 in battles with a general; +1 Recruit order a turn in Götaland | design note |
| Gothenburg Foundry | unique | Fleet and Coast | 16 / 16 | 3 | Archipelago Fleet or Fleet of the Line | one Gun foundry in the capital part of the first of Götaland you hold | design note |
| Allotment Army | unique | The Army | 5 / 5 | 2 | closed by Enlisted Regiments | Line infantry division costs 2 Funds less | enwiki-swedish-army |
| Enlisted Regiments | unique | The Army | 5 / 5 | 1 | closed by Allotment Army | +1 Recruit order a turn in Svealand, Götaland | enwiki-swedish-army |
| Sveaborg Guns | unique | Fleet and Coast | 3 / 3 | 2 | hold Helsingfors | +3 defence in Finland, Svealand | design note |
| Finnish Jaegers | unique | The Army | 11 / 11 | 2 | hold Finland | 1 Light infantry brigade at Finland | design note |
| Ironworks Guns | unique | Treasury | 15 / 15 | 2 | Gun foundry in Svealand | 1 Foot artillery at Svealand | design note |
| Call the Militia | repeatable | The Army | 8 / 8 | 2 | none | 1 Militia and landwehr at Svealand, Götaland, Norrland, Finland | design note |
| Stand at Stockholm | unique, setback | The King | 10 / 10 | 1 | enemy next to seat; turn 4+ | attacker loses only 25% in costly-victory | design note |
| Svea Life Guards | unique | The Army | 21 / 21 | 2 | Gun foundry in Svealand | 1 Grenadier division at Svealand | design note |
| Riksbank Notes | unique | Treasury | 8 / 8 | 3 | none | replacing losses 30% cheaper | design note |
| Royal Stables | unique | The Army | 12 / 12 | 2 | none | one Remount depot in the capital part of the first of Svealand you hold | design note |
| Command of the Sound | contested | undefined | 7 / 7 | 2 | none | +2 defence in Zealand, Götaland; +1 Recruit order a turn in Zealand, Götaland | enwiki-denmark-norway |

Computer plan: The King's Crusade, Pomeranian Corps, Armfelt's Staff, Hanover Landing Plan, Archipelago Fleet, Gothenburg Foundry, Allotment Army, Finnish Jaegers, Sveaborg Guns, Ironworks Guns, Call the Militia, Riksbank Notes, Svea Life Guards, Command of the Sound.

## Contested items

They sit in manifest/rivalry-b.json and list every faction that may take them; the first to finish holds it. Frontier Forts (Spain, Portugal), French Grenadiers (Batavian Republic, Spain), Command of the Sound (Denmark-Norway, Sweden). British Subsidy belongs to card a (rivalry-british-subsidy).
