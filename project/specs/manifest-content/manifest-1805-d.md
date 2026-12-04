# Manifest trees, Europe 1805, card d (manifest-1805-d)

Naples, Sardinia, the Barbary Regencies, Morocco and the Serbian rising. Data: `src/scenarios/third-coalition-1805/manifest/<side>.json` and `rivalry-d.json` (the two contested items); test: `src/test/manifest/content/europe1805d.test.ts`. Each side adds card a's common items (six) and, for Naples, card a's `rivalry-british-subsidy`.

Prices use `suggestedPrice` with grant ratio 1 (grants at full worth) and card a's assumptions: a die point or command bonus touches every battle; a defence bonus a quarter of battles for each territory named; replenishing sits on 6 Funds a turn; a unit discount covers one purchase in two, a building discount one in four; a recruit slot is worth 1 Funds a turn; a building grant is one site. The only hand adjustment is -25% on the two items with an aid roll (it can send a unit short). Unit grants are paid in the unit's Funds and Manpower. Repeatable items grant only units, at no less than the unit's recruit price. Setbacks need turn 4 or 6 and an enemy next to the seat, and are left out of plans.

Standard works added to the scenario sources (cited item by item): Harold Acton, The Bourbons of Naples (1734-1825) (Methuen, 1956); Jamil M. Abun-Nasr, A History of the Maghrib in the Islamic Period (Cambridge University Press, 1987); Michael Boro Petrovich, A History of Modern Serbia, 1804-1918 (Harcourt Brace Jovanovich, 1976).

## Kingdom of Naples (`naples`)

| Item | Kind | Branch | Price (sugg/chosen) | Turns | Requires | Excludes | Effect | Source |
|---|---|---|---|---|---|---|---|---|
| Neutrality Pledge (`naples-neutrality-pledge`) | unique | The Court | 5/5 (5 funds) | 1 | - | naples-allied-landing | +1 Recruit order(s) in naples | acton-bourbons-1956 |
| Allied Landing (`naples-allied-landing`) | unique | The Court | 32/24 (15 funds, 9 manpower) | 2 | turn 4+ | naples-neutrality-pledge | 2 line-infantry at naples (aid roll) | acton-bourbons-1956, enwiki-kingdom-of-naples |
| Flight to Sicily (`naples-flight-to-sicily`) | unique (setback) | The Court | 6/6 (6 funds) | 1 | turn 6+; enemy next to seat | naples-gaeta-stand | +1 defence in sicily; +1 Recruit order(s) in sicily | acton-bourbons-1956, enwiki-ferdinand-i-of-the-two-sicilies |
| Gaeta Stand (`naples-gaeta-stand`) | unique (setback) | The Court | 6/6 (6 funds) | 1 | turn 6+; enemy next to seat | naples-flight-to-sicily | +2 defence in naples; units recover morale | acton-bourbons-1956 |
| Provincial Regiments (`naples-provincial-regiments`) | unique | Army | 5/5 (5 funds) | 1 | - | - | line-infantry funds -2 | acton-bourbons-1956 |
| Staff Reform (`naples-staff-reform`) | unique | Army | 9/9 (9 funds) | 2 | - | naples-calabrian-bands | +1 in battles with a general; replenishing 25% cheaper | acton-bourbons-1956 |
| Calabrian Bands (`naples-calabrian-bands`) | unique | Hill Country | 9/9 (3 funds, 6 manpower) | 2 | - | naples-staff-reform | 1 militia at naples; +1 defence in naples | acton-bourbons-1956 |
| Royal Stud (`naples-remount-stud`) | unique | Army | 12/12 (12 funds) | 2 | - | - | one remount-depot at naples | acton-bourbons-1956 |
| Royal Cavalry (`naples-royal-cavalry`) | unique | Army | 7/7 (7 funds) | 1 | done: naples-remount-stud | - | heavy-cavalry funds -3 | acton-bourbons-1956 |
| Allied Staff Officers (`naples-allied-staff`) | unique | Army | 2/2 (2 funds) | 2 | done: naples-allied-landing | - | +1 on the die, attack | acton-bourbons-1956 |
| Royal Foundry (`naples-royal-foundry`) | unique | Coasts and Works | 7/7 (7 funds) | 1 | has-building arsenal | - | foot-artillery funds -3 | acton-bourbons-1956 |
| Castle of Naples (`naples-castle`) | unique | Coasts and Works | 17/17 (17 funds) | 3 | - | - | one fortress at naples | acton-bourbons-1956, enwiki-kingdom-of-naples |
| Palermo Foundry (`naples-palermo-foundry`) | unique | Coasts and Works | 16/16 (16 funds) | 3 | - | - | one arsenal at sicily | acton-bourbons-1956 |
| Sicilian Levy (`naples-sicilian-levy`) | unique | Coasts and Works | 5/5 (5 funds) | 1 | - | - | +1 Recruit order(s) in sicily | acton-bourbons-1956 |
| Village Bands (`naples-village-bands`) | repeatable | Hill Country | 8/8 (3 funds, 5 manpower) | 1 | - | - | 1 militia at naples | acton-bourbons-1956 |
| Customs Duties (`naples-customs-duties`) | unique | Treasury | 7/7 (7 funds) | 2 | - | - | replenishing 25% cheaper | enwiki-kingdom-of-naples |
| Lazzaroni Muster (`naples-lazzaroni-muster`) | unique | Hill Country | 5/5 (5 funds) | 1 | - | - | militia manpower -2 | acton-bourbons-1956 |
| Letters to Vienna (`naples-vienna-letters`) | unique | The Court | 2/2 (2 funds) | 1 | turn 3+ | - | +1 on the die, defence | acton-bourbons-1956 |
| Royal Hospital (`naples-royal-hospital`) | unique | Treasury | 8/8 (8 funds) | 2 | - | - | one hospital at naples | acton-bourbons-1956 |
| British Squadron (`rivalry-british-squadron`) | contested with sardinia | Rivalries | 7/7 (7 funds) | 2 | - | - | +2 defence in sicily, sardinia; units recover morale | enwiki-british-army-during-the-french-revolutionary-and-napoleonic-wars |

Computer plan (`naples-plan`): naples-neutrality-pledge, naples-provincial-regiments, naples-staff-reform, naples-customs-duties, naples-remount-stud, naples-royal-cavalry, naples-royal-foundry, naples-lazzaroni-muster, naples-castle, naples-sicilian-levy, naples-vienna-letters, naples-village-bands, naples-palermo-foundry, naples-royal-hospital, rivalry-british-squadron.

## Kingdom of Sardinia (`sardinia`)

| Item | Kind | Branch | Price (sugg/chosen) | Turns | Requires | Excludes | Effect | Source |
|---|---|---|---|---|---|---|---|---|
| King's Guard (`sardinia-kings-guard`) | unique | The Crown | 11/11 (8 funds, 3 manpower) | 2 | - | - | 1 light-infantry at sardinia | enwiki-victor-emmanuel-i, enwiki-kingdom-of-sardinia-1720-1861 |
| Hopes for Piedmont (`sardinia-piedmont-hopes`) | unique | Hopes for Piedmont | 7/7 (7 funds) | 1 | - | sardinia-island-fortress | +1 on the die, attack; light-infantry funds -2 | enwiki-victor-emmanuel-i, enwiki-kingdom-of-sardinia-1720-1861 |
| Piedmont Exiles (`sardinia-piedmont-exiles`) | unique | Hopes for Piedmont | 4/4 (4 funds) | 2 | done: sardinia-piedmont-hopes | - | +2 in battles with a general | enwiki-victor-emmanuel-i, enwiki-kingdom-of-sardinia-1720-1861 |
| Veteran Cadres (`sardinia-veteran-cadres`) | unique | Hopes for Piedmont | 14/14 (14 funds) | 2 | done: sardinia-piedmont-exiles | - | replenishing 50% cheaper | enwiki-kingdom-of-sardinia-1720-1861 |
| Island Fortress (`sardinia-island-fortress`) | unique | Island Defence | 17/17 (17 funds) | 3 | - | sardinia-piedmont-hopes | one fortress at sardinia | enwiki-kingdom-of-sardinia-1720-1861 |
| Maddalena Anchorage (`sardinia-maddalena-anchorage`) | unique | Coasts and Works | 10/10 (10 funds) | 2 | - | - | one depot at sardinia | enwiki-kingdom-of-sardinia-1720-1861 |
| Gifts to Algiers (`sardinia-gifts-to-algiers`) | unique | Coasts and Works | 2/2 (2 funds) | 1 | - | sardinia-coast-garrisons | +1 on the die, defence | enwiki-kingdom-of-sardinia-1720-1861 |
| Coast Garrisons (`sardinia-coast-garrisons`) | unique | Coasts and Works | 16/16 (6 funds, 10 manpower) | 2 | - | sardinia-gifts-to-algiers | 2 militia at sardinia | enwiki-kingdom-of-sardinia-1720-1861 |
| Rural Watch (`sardinia-rural-watch`) | unique | Island Defence | 2/2 (2 funds) | 1 | - | - | militia funds -1 | enwiki-kingdom-of-sardinia-1720-1861 |
| Island Horse (`sardinia-island-horse`) | unique | Island Defence | 11/11 (9 funds, 2 manpower) | 2 | - | - | 1 light-cavalry at sardinia | enwiki-kingdom-of-sardinia-1720-1861 |
| Sassari Recruits (`sardinia-sassari-recruits`) | unique | Island Defence | 5/5 (5 funds) | 1 | - | - | +1 Recruit order(s) in sardinia | enwiki-kingdom-of-sardinia-1720-1861 |
| Coast Alarm (`sardinia-coast-alarm`) | unique (setback) | Coasts and Works | 4/4 (4 funds) | 1 | turn 4+; enemy next to seat | - | +2 defence in sardinia; stock +3 manpower | enwiki-kingdom-of-sardinia-1720-1861 |
| Piedmont Volunteers (`sardinia-piedmont-volunteers`) | repeatable | Hopes for Piedmont | 16/16 (10 funds, 6 manpower) | 1 | - | - | 1 line-infantry at sardinia | enwiki-victor-emmanuel-i |
| Savoy Grenadiers (`sardinia-savoy-grenadiers`) | unique | Hopes for Piedmont | 9/9 (9 funds) | 1 | done: sardinia-maddalena-anchorage | - | grenadiers funds -4 | enwiki-kingdom-of-sardinia-1720-1861 |
| Viceroy's Counsel (`sardinia-viceroys-counsel`) | unique | The Crown | 4/4 (4 funds) | 2 | - | - | +2 on the die, defence | enwiki-charles-felix-of-sardinia |
| Cagliari Guns (`sardinia-cagliari-guns`) | unique | Island Defence | 15/15 (14 funds, 1 manpower) | 2 | - | - | 1 foot-artillery at sardinia | enwiki-kingdom-of-sardinia-1720-1861 |
| Cagliari Foundry (`sardinia-cagliari-foundry`) | unique | Coasts and Works | 16/16 (16 funds) | 3 | - | - | one arsenal at sardinia | enwiki-kingdom-of-sardinia-1720-1861 |
| Island Skirmishers (`sardinia-island-skirmishers`) | unique | Island Defence | 5/5 (5 funds) | 1 | - | - | defender, stalemate: lose 5% | enwiki-kingdom-of-sardinia-1720-1861 |
| Signal Posts (`sardinia-signal-posts`) | unique | Coasts and Works | 5/5 (5 funds) | 1 | - | - | units recover morale | enwiki-kingdom-of-sardinia-1720-1861 |
| British Squadron (`rivalry-british-squadron`) | contested with naples | Rivalries | 7/7 (7 funds) | 2 | - | - | +2 defence in sicily, sardinia; units recover morale | enwiki-british-army-during-the-french-revolutionary-and-napoleonic-wars |

Computer plan (`sardinia-plan`): sardinia-kings-guard, sardinia-gifts-to-algiers, sardinia-maddalena-anchorage, sardinia-savoy-grenadiers, sardinia-rural-watch, sardinia-sassari-recruits, sardinia-piedmont-hopes, sardinia-piedmont-exiles, sardinia-veteran-cadres, sardinia-island-horse, sardinia-viceroys-counsel, sardinia-signal-posts, rivalry-british-squadron, sardinia-island-skirmishers, sardinia-cagliari-foundry.

## Barbary Regencies (`barbary-regencies`)

| Item | Kind | Branch | Price (sugg/chosen) | Turns | Requires | Excludes | Effect | Source |
|---|---|---|---|---|---|---|---|---|
| Prize Cargoes (`barbary-regencies-prize-cargoes`) | unique | Ships and Trade | 8/8 (8 funds) | 1 | - | barbary-regencies-open-trade | stock +8 funds | abun-nasr-1987, enwiki-barbary-coast |
| Open Trade (`barbary-regencies-open-trade`) | unique | Ships and Trade | 9/9 (9 funds) | 3 | - | barbary-regencies-prize-cargoes | +2 Recruit order(s) in algiers, tunis | abun-nasr-1987 |
| Harbour Alarm (`barbary-regencies-harbour-alarm`) | unique (setback) | Ports and Forts | 7/7 (7 funds) | 1 | turn 4+; enemy next to seat | - | +2 defence in algiers, tunis, tripolitania; stock +4 manpower | abun-nasr-1987 |
| Janissary Pay (`barbary-regencies-janissary-pay`) | unique | Janissaries and Army | 5/5 (5 funds) | 1 | - | - | janissaries funds -2 | abun-nasr-1987 |
| Agha's Council (`barbary-regencies-agha-council`) | unique | Janissaries and Army | 2/2 (2 funds) | 2 | done: barbary-regencies-janissary-pay | - | +1 in battles with a general | abun-nasr-1987 |
| Tunis Regulars (`barbary-regencies-tunis-regulars`) | unique | Janissaries and Army | 7/7 (7 funds) | 1 | - | - | line-infantry manpower -3 | enwiki-hammuda-ibn-ali |
| Istanbul Recruiters (`barbary-regencies-istanbul-recruiters`) | unique | Ties to Istanbul | 5/5 (5 funds) | 1 | - | barbary-regencies-independent-course | janissaries manpower -2 | abun-nasr-1987 |
| Independent Course (`barbary-regencies-independent-course`) | unique | Ties to Istanbul | 7/7 (7 funds) | 1 | - | barbary-regencies-istanbul-recruiters | +1 Recruit order(s) in algiers; +1 on the die, defence | abun-nasr-1987 |
| Anatolian Recruits (`barbary-regencies-anatolian-recruits`) | unique | Ties to Istanbul | 14/14 (9 funds, 5 manpower) | 2 | done: barbary-regencies-janissary-pay | - | 1 janissaries at algiers | abun-nasr-1987 |
| Tunis Foundry (`barbary-regencies-tunis-foundry`) | unique | Ports and Forts | 16/16 (16 funds) | 3 | - | - | one arsenal at tunis | enwiki-hammuda-ibn-ali |
| Tripoli Fortress (`barbary-regencies-tripoli-fortress`) | unique | Ports and Forts | 17/17 (17 funds) | 3 | - | - | one fortress at tripolitania | enwiki-yusuf-karamanli |
| Harbour Works (`barbary-regencies-harbour-works`) | unique | Ports and Forts | 3/3 (3 funds) | 1 | - | - | fortress funds -3 | abun-nasr-1987 |
| Karamanli Court (`barbary-regencies-karamanli-court`) | unique | Ports and Forts | 2/2 (2 funds) | 1 | holds-territory tripolitania | - | +1 on the die, attack | enwiki-yusuf-karamanli |
| Caravan Routes (`barbary-regencies-caravan-routes`) | unique | Desert Roads | 5/5 (5 funds) | 1 | - | - | +1 Recruit order(s) in tripolitania | abun-nasr-1987 |
| Country Horse (`barbary-regencies-country-horse`) | unique | Desert Roads | 5/5 (5 funds) | 1 | - | - | light-cavalry funds -2 | abun-nasr-1987 |
| Janissary Draft (`barbary-regencies-janissary-draft`) | repeatable | Janissaries and Army | 14/14 (9 funds, 5 manpower) | 1 | - | - | 1 janissaries at tunis | abun-nasr-1987 |
| Desert Approaches (`barbary-regencies-desert-approaches`) | unique | Desert Roads | 2/2 (2 funds) | 1 | - | - | +2 defence in tripolitania, tunis | abun-nasr-1987 |
| Algiers Depot (`barbary-regencies-algiers-depot`) | unique | Ports and Forts | 10/10 (10 funds) | 2 | - | - | one depot at algiers | abun-nasr-1987 |
| Shore Battery Drill (`barbary-regencies-shore-drill`) | unique | Ports and Forts | 5/5 (5 funds) | 1 | - | - | defender, defender-gives-ground: lose 5% | abun-nasr-1987 |
| Tribute Treaties (`rivalry-tribute-treaties`) | contested with morocco | Rivalries | 13/13 (13 funds) | 2 | - | - | stock +6 funds; replenishing 25% cheaper | abun-nasr-1987, enwiki-barbary-coast |

Computer plan (`barbary-regencies-plan`): barbary-regencies-janissary-pay, barbary-regencies-agha-council, barbary-regencies-tunis-regulars, barbary-regencies-open-trade, barbary-regencies-country-horse, barbary-regencies-istanbul-recruiters, barbary-regencies-anatolian-recruits, rivalry-tribute-treaties, barbary-regencies-tunis-foundry, barbary-regencies-tripoli-fortress, barbary-regencies-harbour-works, barbary-regencies-caravan-routes, barbary-regencies-karamanli-court, barbary-regencies-desert-approaches, barbary-regencies-shore-drill.

## Morocco (`morocco`)

| Item | Kind | Branch | Price (sugg/chosen) | Turns | Requires | Excludes | Effect | Source |
|---|---|---|---|---|---|---|---|---|
| Closed Ports (`morocco-closed-ports`) | unique | Trade | 8/8 (8 funds) | 1 | - | morocco-licensed-sales | +1 defence in morocco; replenishing 25% cheaper | enwiki-slimane-of-morocco, abun-nasr-1987 |
| Licensed Sales (`morocco-licensed-sales`) | unique | Trade | 11/11 (11 funds) | 2 | - | morocco-closed-ports | stock +6 funds; +1 Recruit order(s) in morocco | enwiki-sultanate-of-morocco |
| Imported Muskets (`morocco-imported-muskets`) | unique | Trade | 7/7 (7 funds) | 1 | done: morocco-licensed-sales | - | line-infantry funds -3 | enwiki-sultanate-of-morocco |
| Saharan Caravans (`morocco-saharan-caravans`) | unique | Trade | 14/14 (14 funds) | 3 | - | - | replenishing 50% cheaper | abun-nasr-1987 |
| Sultan in the Field (`morocco-sultans-command`) | unique | The Sultan | 4/4 (4 funds) | 2 | - | - | +2 in battles with a general | enwiki-slimane-of-morocco |
| Council of Scholars (`morocco-council-of-scholars`) | unique | The Sultan | 5/5 (5 funds) | 1 | - | - | attacker, attack-checked: lose 5% | enwiki-slimane-of-morocco |
| Fez Gunners (`morocco-fez-gunners`) | unique | Works | 9/9 (9 funds) | 1 | done: morocco-fez-foundry | - | foot-artillery funds -4 | enwiki-sultanate-of-morocco |
| Fez Foundry (`morocco-fez-foundry`) | unique | Works | 16/16 (16 funds) | 3 | - | - | one arsenal at morocco | enwiki-slimane-of-morocco |
| Fez Citadel (`morocco-fez-citadel`) | unique | Works | 17/17 (17 funds) | 3 | - | - | one fortress at morocco | enwiki-sultanate-of-morocco |
| Guich Cavalry (`morocco-guich-cavalry`) | unique | Guich and Horse | 7/7 (7 funds) | 1 | - | - | light-cavalry funds -3 | enwiki-sultanate-of-morocco |
| Sultan's Horse (`morocco-sultans-horse`) | unique | Guich and Horse | 2/2 (2 funds) | 1 | done: morocco-guich-cavalry | - | light-cavalry manpower -1 | enwiki-slimane-of-morocco |
| Guich Riders (`morocco-guich-riders`) | repeatable | Guich and Horse | 11/11 (9 funds, 2 manpower) | 1 | - | - | 1 light-cavalry at morocco | enwiki-sultanate-of-morocco |
| Pact with the Chiefs (`morocco-pact-with-chiefs`) | unique | The Provinces | 16/16 (6 funds, 10 manpower) | 2 | - | morocco-royal-expeditions | 2 militia at morocco | enwiki-slimane-of-morocco |
| Royal Expeditions (`morocco-royal-expeditions`) | unique | The Provinces | 6/6 (6 funds) | 1 | - | morocco-pact-with-chiefs | +1 on the die, attack; stock +4 funds | enwiki-slimane-of-morocco |
| Atlas Passes (`morocco-atlas-passes`) | unique | The Provinces | 3/3 (3 funds) | 1 | - | - | +2 defence in morocco; militia funds -1 | enwiki-sultanate-of-morocco |
| Kasbah Garrisons (`morocco-kasbah-garrisons`) | unique | The Provinces | 13/13 (5 funds, 8 manpower) | 2 | - | - | 1 militia at morocco; +1 Recruit order(s) in morocco | enwiki-sultanate-of-morocco |
| Call to Arms (`morocco-call-to-arms`) | unique (setback) | The Sultan | 7/7 (7 funds) | 1 | turn 4+; enemy next to seat | - | +3 defence in morocco; stock +5 manpower | enwiki-slimane-of-morocco |
| Marrakesh Recruiting (`morocco-marrakesh-recruiting`) | unique | The Provinces | 5/5 (5 funds) | 1 | - | - | +1 Recruit order(s) in morocco | enwiki-sultanate-of-morocco |
| Fez Hospital (`morocco-fez-hospital`) | unique | Works | 8/8 (8 funds) | 2 | - | - | one hospital at morocco | enwiki-sultanate-of-morocco |
| Tribute Treaties (`rivalry-tribute-treaties`) | contested with barbary-regencies | Rivalries | 13/13 (13 funds) | 2 | - | - | stock +6 funds; replenishing 25% cheaper | abun-nasr-1987, enwiki-barbary-coast |

Computer plan (`morocco-plan`): morocco-licensed-sales, morocco-imported-muskets, morocco-fez-foundry, morocco-fez-gunners, morocco-sultans-command, morocco-guich-cavalry, morocco-sultans-horse, morocco-royal-expeditions, morocco-atlas-passes, morocco-fez-citadel, morocco-saharan-caravans, morocco-marrakesh-recruiting, morocco-kasbah-garrisons, morocco-council-of-scholars, rivalry-tribute-treaties.

## Serbian rising (`serbia`)

| Item | Kind | Branch | Price (sugg/chosen) | Turns | Requires | Excludes | Effect | Source |
|---|---|---|---|---|---|---|---|---|
| Governing Council (`serbia-governing-council`) | unique | Council and Command | 5/5 (3 funds, 2 manpower) | 2 | - | - | +1 Recruit order(s) in serbia | petrovich-1976, enwiki-first-serbian-uprising |
| Karađorđe's Command (`serbia-karadjordje-command`) | unique | Council and Command | 2/2 (1 funds, 1 manpower) | 2 | - | - | +1 in battles with a general | petrovich-1976, enwiki-karadorde |
| Hajduk Bands (`serbia-hajduk-bands`) | unique | Hajduk Bands | 16/16 (6 funds, 10 manpower) | 1 | - | serbia-drilled-companies | 2 militia at serbia | petrovich-1976, enwiki-first-serbian-uprising, enwiki-stanoje-glavas |
| Drilled Companies (`serbia-drilled-companies`) | unique | Hajduk Bands | 16/16 (12 funds, 4 manpower) | 2 | any of (done: serbia-appeal-to-russia; done: serbia-appeal-to-austria) | serbia-hajduk-bands | 1 light-infantry at serbia; light-infantry funds -2 | petrovich-1976 |
| Band Leaders (`serbia-band-leaders`) | unique | Hajduk Bands | 2/2 (1 funds, 1 manpower) | 2 | done: serbia-hajduk-bands | - | +1 on the die, attack | enwiki-stanoje-glavas, enwiki-first-serbian-uprising |
| Village Muster (`serbia-village-muster`) | repeatable | Villages and Camps | 8/8 (3 funds, 5 manpower) | 1 | - | - | 1 militia at serbia | petrovich-1976 |
| Headmen's Levy (`serbia-headmens-levy`) | unique | Villages and Camps | 2/2 (1 funds, 1 manpower) | 1 | - | - | militia manpower -1 | petrovich-1976, enwiki-jakov-nenadovic |
| Palisaded Camps (`serbia-palisaded-camps`) | unique | Villages and Camps | 6/6 (3 funds, 3 manpower) | 1 | - | - | fortress funds -5 | petrovich-1976, enwiki-first-serbian-uprising |
| Hill Ambush (`serbia-hill-ambush`) | unique | Villages and Camps | 10/10 (5 funds, 5 manpower) | 1 | - | - | defender, defender-pushed-back: lose 10% | petrovich-1976 |
| Appeal to Russia (`serbia-appeal-to-russia`) | unique | Arms from Abroad | 22/17 (12 funds, 5 manpower) | 2 | - | serbia-appeal-to-austria | 2 light-infantry at serbia (aid roll) | petrovich-1976 |
| Russian Advisers (`serbia-russian-advisers`) | unique | Arms from Abroad | 4/4 (2 funds, 2 manpower) | 2 | done: serbia-appeal-to-russia | - | +2 in battles with a general | petrovich-1976 |
| Arms from Austria (`serbia-appeal-to-austria`) | unique | Arms from Abroad | 9/9 (5 funds, 4 manpower) | 2 | - | serbia-appeal-to-russia | replenishing 25% cheaper; militia funds -1 | petrovich-1976 |
| Volunteers from Srem (`serbia-sava-volunteers`) | unique | Arms from Abroad | 9/9 (5 funds, 4 manpower) | 2 | done: serbia-appeal-to-austria | - | +2 Recruit order(s) in serbia | petrovich-1976 |
| Rally the Villages (`serbia-rally-villages`) | unique (setback) | Villages and Camps | 9/9 (3 funds, 6 manpower) | 1 | turn 4+; enemy next to seat | - | 1 militia at serbia; +2 defence in serbia | petrovich-1976, enwiki-first-serbian-uprising |
| Petition the Sultan (`serbia-petition-to-sultan`) | unique | Dealing with the Porte | 6/6 (3 funds, 3 manpower) | 1 | - | serbia-open-demand | +2 defence in serbia; units recover morale | petrovich-1976 |
| Open Demand (`serbia-open-demand`) | unique | Dealing with the Porte | 10/10 (4 funds, 6 manpower) | 2 | - | serbia-petition-to-sultan | +1 on the die, attack; 1 militia at serbia | petrovich-1976, enwiki-first-serbian-uprising |
| Monastery Refuge (`serbia-monastery-refuge`) | unique | Villages and Camps | 5/5 (3 funds, 2 manpower) | 1 | - | - | units recover morale | petrovich-1976 |
| Livestock Trade (`serbia-livestock-trade`) | unique | Arms from Abroad | 2/2 (1 funds, 1 manpower) | 1 | - | - | militia funds -1 | petrovich-1976, enwiki-karadorde |
| Posavina Horse (`serbia-posavina-horse`) | unique | Arms from Abroad | 11/11 (9 funds, 2 manpower) | 2 | - | - | 1 light-cavalry at serbia | petrovich-1976 |
| Captured Guns (`serbia-captured-guns`) | unique | Arms from Abroad | 15/15 (14 funds, 1 manpower) | 2 | turn 4+ | - | 1 foot-artillery at serbia | petrovich-1976, enwiki-first-serbian-uprising |

Computer plan (`serbia-plan`): serbia-governing-council, serbia-karadjordje-command, serbia-hajduk-bands, serbia-band-leaders, serbia-headmens-levy, serbia-village-muster, serbia-appeal-to-russia, serbia-russian-advisers, serbia-monastery-refuge, serbia-livestock-trade, serbia-palisaded-camps, serbia-hill-ambush, serbia-posavina-horse, serbia-captured-guns, serbia-petition-to-sultan.
