# Manifest trees: Spain 1936 (card manifest-1936)

Data: the `manifest` block of `src/scenarios/spanish-civil-war-1936/scenario.json`. Test: `src/test/manifest/content/spain1936.test.ts`. Prices are Funds-equivalents (Manpower counts 1); "table" is `suggestedPrice` with the default constants (payback 4.5 turns); "chosen" is what the item costs. Every chosen price is within 30% of the table. Every item also has a "Design note:" in the data that gives the history and the price reason; the Source column adds the scenario's own source ids where one fits.

Kinds: unique (one side), common (every side that lists it; tradeable ones can be given in a treaty), contested (the first side to finish holds it), repeatable (can be started again and again).

**The slot building.** Foreign Office: 10 Funds, 1 turn, built only in the capital part of a faction's seat (Madrid, Burgos, Sevilla); gives one more Manifest slot (two in all).

## Republican Government (24 items)

| Item | Kind | Branch | Price table / chosen | Turns | Needs | Effect | Source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Militarise the militias | unique | People's Army | 5 / 4 | 2 | turn 4+; closed by Revolutionary columns | Militia columns cost 1 less Manpower to raise. | asensio-milicias-valencianas, design note |
| Revolutionary columns | unique | People's Army | 10 / 8 | 2 | closed by Militarise the militias | Militia columns cost 1 less Funds, and Barcelona can raise one more unit a turn. | eswiki-barcelona-1936, eswiki-sierra-1936, design note |
| Mixed brigades | unique | People's Army | 7 / 7 | 2 | Militarise the militias or Revolutionary columns | Brigades with their own guns and engineers hold better and recover faster. | enwiki-vicente-rojo, design note |
| Central staff | unique | People's Army | 4 / 4 | 2 | Mixed brigades; closed by Regional armies | One general staff leads the war: generals lead better and men recover their morale. | enwiki-vicente-rojo, design note |
| Regional armies | unique | People's Army | 7 / 7 | 2 | Mixed brigades; closed by Central staff | Catalonia and the Basque Country raise one more unit a turn each. | design note |
| Assault Guards | unique | People's Army | 3 / 3 | 1 | none | Security forces cost 1 less Funds to raise. | puell-2012, eswiki-madrid-1936, design note |
| Militia levy | repeatable | People's Army | 4 / 4 | 1 | none | A new militia column forms at once, again and again. | asensio-milicias-valencianas, design note |
| Madrid Defence Junta | unique, setback | Defence of Madrid | 8 / 8 | 1 | enemy next to the seat | Fortifications go up in each part of Madrid that lacks them. | enwiki-jose-miaja, eswiki-madrid-1936, design note |
| Fifth Regiment | unique | Defence of Madrid | 5 / 5 | 2 | hold madrid | Madrid trains and sends out one more unit a turn. | eswiki-madrid-1936, design note |
| Trenches of Madrid | unique | Defence of Madrid | 2 / 2 | 2 | Fifth Regiment | Your defenders in Madrid fight harder. | design note |
| Catalan war industry | unique | Government and industry | 5 / 5 | 2 | hold catalunya | Artillery groups cost 2 less Funds to raise. | eswiki-maquinista, design note |
| Workers' control | unique | Government and industry | 5 / 5 | 2 | Catalan war industry; closed by State control | Depots cost 2 less Funds to build. | design note |
| State control | unique | Government and industry | 5 / 5 | 2 | Catalan war industry; closed by Workers' control | Infantry regiments cost 1 less Funds to raise. | design note |
| Army medical service | unique | Government and industry | 5 / 5 | 2 | none | Replenishing costs a quarter less Funds. | design note |
| T-26 tanks | unique | Soviet aid | 6 / 6 | 2 | turn 6+; hold murcia or hold valencia | A tank company arrives from the Soviet Union. | design note |
| I-16 fighters | unique | Soviet aid | 5 / 5 | 2 | turn 6+; an airfield | A fighter squadron arrives from the Soviet Union. | enwiki-republican-air-force, design note |
| International Brigades | unique, aid roll | Soviet aid | 7 / 6 | 2 | T-26 tanks; I-16 fighters; hold valencia or hold cartagena or hold barcelona | Volunteers from abroad arrive: two infantry regiments, give or take one. | design note |
| Soviet advisers | unique | Soviet aid | 2 / 2 | 2 | T-26 tanks; turn 7+ | Soviet officers coach your attacks: +1 on the die when you attack. | design note |
| Field radios | common, tradeable | Common technology | 2 / 2 | 1 | none | Units hold together under fire: +1 on the die when you defend. | design note |
| Infiltration tactics | common, tradeable | Common technology | 5 / 5 | 2 | barracks | When your attack is checked, you lose less: 5% instead of 10%. | design note |
| Anti-tank guns | common, tradeable | Common technology | 7 / 6 | 2 | Infiltration tactics | When your defenders are pushed back, you lose less: 10% instead of 20%. | design note |
| Motor pool | common, tradeable | Common technology | 3 / 3 | 2 | depot | Truck columns cost 1 less Funds, and tank companies cost 1 less. | design note |
| Air-raid shelters | common, tradeable | Common technology | 2 / 2 | 1 | none | Fortifications cost 1 less Manpower to build. | design note |
| Wireless intercepts | common, tradeable | Common technology | 2 / 2 | 2 | Field radios | Listening posts spot weak points: +1 on the die when you attack. | design note |

## Northern Insurgent Command (24 items)

| Item | Kind | Branch | Price table / chosen | Turns | Needs | Effect | Source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Requetés of Navarre | unique | Northern army | 6 / 6 | 2 | hold navarra; closed by Falange militias | Navarre raises one more unit a turn and defends harder. | aportes-2025, design note |
| Falange militias | unique | Northern army | 5 / 5 | 2 | closed by Requetés of Navarre | Militia columns cost 1 less Funds, and men recover their morale. | design note |
| Sierra columns | unique | Northern army | 3 / 3 | 2 | hold castilla-y-leon; closed by Hold the passes | Mola's columns press home: +2 on the die when you attack. | enwiki-emilio-mola, eswiki-sierra-1936, design note |
| Hold the passes | unique | Northern army | 2 / 2 | 2 | closed by Sierra columns | Your defenders fight harder in Castilla y León and Navarre. | eswiki-sierra-1936, design note |
| Burgos artillery park | unique | Northern army | 5 / 5 | 2 | barracks | Artillery groups cost 2 less Funds to raise. | design note |
| Galician columns | unique | Northern army | 4 / 4 | 2 | Burgos junta; hold galicia | A fresh infantry regiment forms in Galicia. | design note |
| Burgos junta | unique | Burgos and Navarre | 6 / 6 | 2 | hold burgos | A central junta runs supply: replenishing costs a quarter less Funds. | design note |
| Northern railways | unique | Burgos and Navarre | 5 / 5 | 2 | Burgos junta | Rail yards cost 2 less Funds to build. | eswiki-norte, design note |
| Defence of Navarre | unique, setback | Burgos and Navarre | 4 / 4 | 1 | enemy next to the seat | Fortifications go up in Navarre and its defenders fight harder. | design note |
| Airfield works | unique | Burgos and Navarre | 5 / 5 | 2 | Burgos junta | Airfields cost 2 less Funds to build. | design note |
| Unified command | contested | Command and levies | 7 / 7 | 2 | turn 4+; closed by Generalísimo | One command leads the rising: generals lead better and men recover their morale. | design note |
| Generalísimo | contested | Command and levies | 3 / 3 | 2 | turn 6+; closed by Unified command | One chief for the whole army: generals lead better and your attacks gain +1 on the die. | design note |
| Volunteer levy | repeatable | Command and levies | 4 / 4 | 1 | none | A new militia column forms at once, again and again. | design note |
| German aircraft | common | German and Italian aid | 5 / 5 | 2 | an airfield | A fighter squadron arrives from Germany. | enwiki-airlift-1936, design note |
| Condor Legion | contested, aid roll | German and Italian aid | 10 / 8 | 3 | German aircraft; an airfield | A German fighter and bomber squadron arrive, give or take one. | design note |
| Italian aircraft | common | German and Italian aid | 5 / 5 | 2 | an airfield | A bomber squadron arrives from Italy. | design note |
| Italian volunteer corps | contested, aid roll | German and Italian aid | 7 / 7 | 3 | Italian aircraft; turn 11+ | Italian volunteers arrive: two infantry regiments, give or take one. | design note |
| German tanks | common | German and Italian aid | 6 / 6 | 2 | German aircraft; turn 6+ | A tank company arrives from Germany. | design note |
| Field radios | common, tradeable | Common technology | 2 / 2 | 1 | none | Units hold together under fire: +1 on the die when you defend. | design note |
| Infiltration tactics | common, tradeable | Common technology | 5 / 5 | 2 | barracks | When your attack is checked, you lose less: 5% instead of 10%. | design note |
| Anti-tank guns | common, tradeable | Common technology | 7 / 6 | 2 | Infiltration tactics | When your defenders are pushed back, you lose less: 10% instead of 20%. | design note |
| Motor pool | common, tradeable | Common technology | 3 / 3 | 2 | depot | Truck columns cost 1 less Funds, and tank companies cost 1 less. | design note |
| Air-raid shelters | common, tradeable | Common technology | 2 / 2 | 1 | none | Fortifications cost 1 less Manpower to build. | design note |
| Wireless intercepts | common, tradeable | Common technology | 2 / 2 | 2 | Field radios | Listening posts spot weak points: +1 on the die when you attack. | design note |

## Southern Insurgent Command (24 items)

| Item | Kind | Branch | Price table / chosen | Turns | Needs | Effect | Source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Airlift across the Strait | unique | Army of Africa | 10 / 10 | 2 | an airfield in andalucia | Two colonial veteran units fly to Sevilla. | enwiki-airlift-1936, eswiki-ejercito-africa, design note |
| Convoy of the Strait | unique | Army of Africa | 10 / 10 | 3 | Airlift across the Strait | A sea convoy brings a colonial veteran unit and a gun battery to Andalucía. | eswiki-ejercito-africa, enwiki-airlift-1936, design note |
| Regulares tabors | unique | Army of Africa | 6 / 6 | 2 | hold ceuta or hold melilla; closed by Andalusian volunteers | Colonial veterans cost 2 less Funds to raise. | eswiki-ejercito-africa, design note |
| Andalusian volunteers | unique | Army of Africa | 8 / 8 | 2 | closed by Regulares tabors | Militia columns cost 1 less Manpower, and Andalucía raises one more unit a turn. | eswiki-sevilla-1936, design note |
| Legion columns | unique | Army of Africa | 5 / 5 | 2 | Airlift across the Strait; closed by Viceroy of the South | Fast columns break through: +2 on the die when you attack, and truck columns cost 1 less. | enwiki-juan-yague, design note |
| Sevilla arsenal | unique | Army of Africa | 5 / 5 | 2 | hold seville | Artillery groups cost 2 less Funds to raise. | design note |
| Viceroy of the South | unique | Seville and Cádiz | 6 / 6 | 2 | hold seville; closed by Legion columns | Andalucía and Extremadura defend harder, and replenishing costs less Funds. | eswiki-sevilla-1936, design note |
| Fortress Cádiz | unique, setback | Seville and Cádiz | 3 / 3 | 1 | enemy next to the seat | Your defenders in Andalucía fight much harder. | design note |
| Mallorca air base | unique | Seville and Cádiz | 5 / 5 | 2 | an airfield in islas-baleares | Airfields cost 2 less Funds to build. | design note |
| Southern railways | unique | Seville and Cádiz | 5 / 5 | 2 | hold cordoba | Rail yards cost 2 less Funds to build. | eswiki-historia-ferrocarril, design note |
| Unified command | contested | Command and levies | 7 / 7 | 2 | turn 4+; closed by Generalísimo | One command leads the rising: generals lead better and men recover their morale. | design note |
| Generalísimo | contested | Command and levies | 3 / 3 | 2 | turn 6+; closed by Unified command | One chief for the whole army: generals lead better and your attacks gain +1 on the die. | design note |
| Volunteer levy | repeatable | Command and levies | 4 / 4 | 1 | none | A new militia column forms at once, again and again. | design note |
| German aircraft | common | German and Italian aid | 5 / 5 | 2 | an airfield | A fighter squadron arrives from Germany. | enwiki-airlift-1936, design note |
| Condor Legion | contested, aid roll | German and Italian aid | 10 / 8 | 3 | German aircraft; an airfield | A German fighter and bomber squadron arrive, give or take one. | design note |
| Italian aircraft | common | German and Italian aid | 5 / 5 | 2 | an airfield | A bomber squadron arrives from Italy. | design note |
| Italian volunteer corps | contested, aid roll | German and Italian aid | 7 / 7 | 3 | Italian aircraft; turn 11+ | Italian volunteers arrive: two infantry regiments, give or take one. | design note |
| German tanks | common | German and Italian aid | 6 / 6 | 2 | German aircraft; turn 6+ | A tank company arrives from Germany. | design note |
| Field radios | common, tradeable | Common technology | 2 / 2 | 1 | none | Units hold together under fire: +1 on the die when you defend. | design note |
| Infiltration tactics | common, tradeable | Common technology | 5 / 5 | 2 | barracks | When your attack is checked, you lose less: 5% instead of 10%. | design note |
| Anti-tank guns | common, tradeable | Common technology | 7 / 6 | 2 | Infiltration tactics | When your defenders are pushed back, you lose less: 10% instead of 20%. | design note |
| Motor pool | common, tradeable | Common technology | 3 / 3 | 2 | depot | Truck columns cost 1 less Funds, and tank companies cost 1 less. | design note |
| Air-raid shelters | common, tradeable | Common technology | 2 / 2 | 1 | none | Fortifications cost 1 less Manpower to build. | design note |
| Wireless intercepts | common, tradeable | Common technology | 2 / 2 | 2 | Field radios | Listening posts spot weak points: +1 on the die when you attack. | design note |

## Computer-player plans

- `republic-army-path` (republic): Militarise the militias, Army medical service, Catalan war industry, Field radios, Mixed brigades, State control, T-26 tanks, I-16 fighters, International Brigades, Infiltration tactics, Central staff, Fifth Regiment, Anti-tank guns, Soviet advisers, Motor pool, Madrid Defence Junta.
- `republic-columns-path` (republic): Revolutionary columns, Fifth Regiment, Trenches of Madrid, Assault Guards, Mixed brigades, Regional armies, Catalan war industry, Workers' control, T-26 tanks, I-16 fighters, International Brigades, Field radios, Wireless intercepts, Infiltration tactics, Militia levy.
- `north-tercios-path` (north): Requetés of Navarre, Burgos junta, Burgos artillery park, Sierra columns, German aircraft, Condor Legion, Field radios, Infiltration tactics, Northern railways, Unified command, Galician columns, Anti-tank guns, Volunteer levy, Airfield works, Wireless intercepts.
- `north-falange-path` (north): Falange militias, Hold the passes, Burgos junta, Airfield works, Italian aircraft, Italian volunteer corps, Generalísimo, Motor pool, Field radios, Infiltration tactics, Anti-tank guns, Burgos artillery park, Northern railways, Air-raid shelters, Defence of Navarre.
- `south-africa-path` (south): Airlift across the Strait, Regulares tabors, Legion columns, Convoy of the Strait, German aircraft, Condor Legion, Unified command, Field radios, Infiltration tactics, Sevilla arsenal, Motor pool, Anti-tank guns, Southern railways, Volunteer levy.
- `south-local-path` (south): Andalusian volunteers, Viceroy of the South, Italian aircraft, Mallorca air base, Italian volunteer corps, Generalísimo, Airlift across the Strait, Convoy of the Strait, Field radios, Wireless intercepts, Infiltration tactics, Air-raid shelters, Sevilla arsenal, Fortress Cádiz.

The plans are legal in order for requirements and exclusions; the test checks holdings, cities, airfields and buildings against the starting position, and skips turn gates and "enemy next to the seat" (setback items sit at the end of a plan, or are left for the player).
