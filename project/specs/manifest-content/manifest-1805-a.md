# Manifest content: Europe 1805, the five great powers (card manifest-1805-a)

The data is `src/scenarios/third-coalition-1805/manifest/`: one file per side, plus `common.json`. `npm run manifest:build:1805` merges them into the scenario's `manifest` block. Prices are Funds-equivalents (Manpower counted as 1) and read "suggested / chosen"; every chosen price equals the table's suggestion (no hand adjustment was needed).

## How the suggested price is worked out

`suggestedPrice` (`src/main/engine/economy/pricing.ts`, default constants), summed over an item's effects. The inputs the table leaves to the scenario are these assumptions, written into `src/test/manifest/content/support.ts`:

- a die modifier or command bonus touches every battle it can (scope 1);
- a defence bonus touches a quarter of its battles for each territory named, at most all;
- a replenish discount sits on 6 Funds a turn of replenishing;
- a unit discount applies to one purchase in two a turn, a building discount to one in four;
- a battle-grade change saves the points between the old row and the new one, on 110 Funds of army in 20% of attacks;
- a building grant is one building, at its build price (it goes in the first named territory the side holds, in the capital part, which must lack it);
- every grant is priced at its full worth (grant ratio 1): a unit grant at the unit's recruit price (Funds plus Manpower), cash at its face value, so a cash item is only kept as the quick, small half of an either-or pair;
- a recruit slot is worth 1 Funds a turn; nothing repeatable grants Funds or Manpower, and a repeatable unit grant costs the unit's recruit price;
- every setback is gated by a turn as well as by an enemy next to the seat.

The slot building is the War Ministry (capital only, 10 Funds, 2 turns, one more Manifest slot), buildable in every side's capital district.

Who may take the common items: Semaphore Telegraph, Vaccination and Corps Organisation are closed to Serbia, Morocco and the Barbary Regencies; Conscription Rolls is closed to the United Kingdom; British Gold is for Austria, Russia, Sweden and Naples only (a treaty subsidy from a human United Kingdom is the other route). Items available to a side: its own plus the common items open to it plus the rivalry items it may race for.

Table columns: item, kind, branch, price (suggested / chosen), turns, needs (and what closes it), effect, source. "design note" means the item's own note gives the reasoning; no source is invented.

## Common items (every side, except where the closed list says otherwise) and rivalries (rivalry-a.json)

| Item | Kind | Branch | Price | Turns | Needs | Effect | Source |
|---|---|---|---|---|---|---|---|
| Semaphore Telegraph | common, tradeable | common | 2 / 2 | 2 | none | +1 in battles with a general | design note |
| Conscription Rolls | common | common | 2 / 2 | 1 | none | line-infantry 1 less manpower | design note |
| Corps Organisation | common, tradeable | common | 5 / 5 | 2 | has barracks | attacker loses 5% in "attack-checked" | enwiki-grande-armee, chandler-campaigns-napoleon-1966 |
| Horse Artillery Troops | common, tradeable | common | 9 / 9 | 2 | has remount-depot | horse-artillery 25% less funds | design note |
| Vaccination | common, tradeable | common | 4 / 4 | 2 | none | replenish 15% cheaper in manpower | design note |
| Skirmisher Training | common | common | 5 / 5 | 1 | none | light-infantry 2 less funds | design note |
| Hanoverian Levies | contested | rivalry | 16 / 16 | 2 | holds Hanover | 1 Line infantry division at Hanover | design note |
| Polish Lancers | contested | rivalry | 22 / 22 | 2 | none | 2 Light cavalry brigade at Galicia or South Prussia or Lithuania | design note |
| British Gold | contested | rivalry | 8 / 8 | 2 | turn 2+ | replenish 30% cheaper in funds | design note |

## French Empire (16 items of its own)

| Item | Kind | Branch | Price | Turns | Needs | Effect | Source |
|---|---|---|---|---|---|---|---|
| Camp of Boulogne | unique | army | 5 / 5 | 2 | none |  | enwiki-grande-armee, chandler-campaigns-napoleon-1966 |
| Reserve Cavalry | unique | army | 9 / 9 | 2 | Camp of Boulogne | heavy-cavalry 25% less funds | chandler-campaigns-napoleon-1966 |
| Grand Battery | unique | army | 7 / 7 | 2 | Camp of Boulogne | foot-artillery 3 less funds | chandler-campaigns-napoleon-1966 |
| Coastal Batteries | unique | army | 2 / 2 | 1 | none | +1 defending in Picardy or Brittany or Provence | design note |
| Berthier's Staff | unique | staff | 10 / 10 | 2 | none | attacker loses 10% in "bloody-stalemate" | chandler-campaigns-napoleon-1966 |
| Napoleon in Command | unique | staff | 4 / 4 | 2 | Berthier's Staff; closed by Marshals' Latitude | +2 in battles with a general | enwiki-napoleon |
| Marshals' Latitude | unique | staff | 4 / 4 | 2 | closed by Napoleon in Command | +1 on the die when attacking; +1 on the die when defending | chandler-campaigns-napoleon-1966 |
| Imperial Guard | unique | staff | 28 / 28 | 3 | Berthier's Staff | 1 Guard infantry at Île-de-France | enwiki-grande-armee |
| Rhine Departments | unique | empire | 22 / 22 | 2 | holds Rhineland | 2 Light infantry brigade at Rhineland or Belgium | design note |
| Army of Italy | unique | empire | 16 / 16 | 2 | holds Italy | 1 Line infantry division at Italy or Piedmont | enwiki-andre-massena |
| Mainz Arsenal | unique | empire | 16 / 16 | 2 | holds Rhineland | arsenal in every part of Rhineland lacking one | design note |
| Live off the Land | unique | supply | 10 / 10 | 1 | closed by Paid Magazines | 10 funds now | design note |
| Paid Magazines | unique | supply | 14 / 14 | 3 | closed by Live off the Land | depot in every part of Belgium lacking one; replenish 15% cheaper in funds | design note |
| Levee en Masse | unique, setback | supply | 4 / 4 | 1 | turn 3+; enemy next to seat | +2 defending in Île-de-France or Picardy or Burgundy or Alsace | design note |
| Class of 1806 | unique | manpower | 5 / 5 | 1 | turn 2+ |  | design note |
| Chasseur Depots | repeatable | manpower | 11 / 11 | 1 | none | 1 Light cavalry brigade at Île-de-France | design note |

Computer plan (16 items): Camp of Boulogne, Berthier's Staff, Napoleon in Command, Reserve Cavalry, Grand Battery, Army of Italy, Rhine Departments, Imperial Guard, Mainz Arsenal, Class of 1806, Live off the Land, Corps Organisation, Hanoverian Levies, Semaphore Telegraph, Coastal Batteries, Chasseur Depots.

## United Kingdom (17 items of its own)

| Item | Kind | Branch | Price | Turns | Needs | Effect | Source |
|---|---|---|---|---|---|---|---|
| Channel Fleet | unique | fleet | 3 / 3 | 1 | none | +2 defending in Southern England or Northern England or Scotland | glover-britain-at-bay-1973 |
| Mediterranean Squadron | unique | fleet | 2 / 2 | 1 | none | +2 defending in Gibraltar or Malta | design note |
| Landing Force | unique | fleet | 2 / 2 | 2 | Channel Fleet | +1 on the die when attacking | design note |
| Craig's Corps | unique | fleet | 16 / 16 | 2 | holds Malta | 1 Line infantry division at Malta | enwiki-james-henry-craig |
| Shorncliffe Training | unique | light | 10 / 10 | 2 | none | attacker loses 10% in "attacker-repulsed" | enwiki-john-moore-british-army-officer |
| 95th Rifles | unique | light | 11 / 11 | 2 | Shorncliffe Training | 1 Light infantry brigade at Southern England | glover-britain-at-bay-1973 |
| King's German Legion | unique | light | 22 / 22 | 2 | none | 1 Light infantry brigade at Southern England; 1 Light cavalry brigade at Southern England | design note |
| Shrapnel Shell | unique | ordnance | 2 / 2 | 1 | closed by Rocket Trials | +1 on the die when defending | design note |
| Rocket Trials | unique | ordnance | 2 / 2 | 2 | turn 8+; closed by Shrapnel Shell | foot-artillery 1 less funds | design note |
| Board of Ordnance | unique | ordnance | 5 / 5 | 2 | none | arsenal 25% less funds | design note |
| Birmingham Gunmakers | unique | ordnance | 5 / 5 | 1 | none |  | design note |
| Income Tax | unique | treasury | 10 / 10 | 1 | closed by Consols Loans | 10 funds now | design note |
| Consols Loans | unique | treasury | 9 / 9 | 2 | closed by Income Tax | replenish 35% cheaper in funds | design note |
| Volunteer Force | unique | home | 16 / 16 | 2 | closed by Recruiting Bounty | 2 Militia and landwehr at Southern England | glover-britain-at-bay-1973 |
| Recruiting Bounty | unique | home | 5 / 5 | 1 | closed by Volunteer Force | line-infantry 2 less funds | design note |
| Recruiting Parties | repeatable | home | 8 / 8 | 1 | none | 1 Militia and landwehr at Southern England or Northern England or Scotland | design note |
| Martello Towers | unique, setback | home | 17 / 17 | 1 | turn 4+; enemy next to seat | fortress in every part of Southern England lacking one | glover-britain-at-bay-1973 |

Computer plan (16 items): Channel Fleet, Landing Force, Shorncliffe Training, 95th Rifles, Craig's Corps, King's German Legion, Income Tax, Shrapnel Shell, Volunteer Force, Board of Ordnance, Birmingham Gunmakers, Mediterranean Squadron, Semaphore Telegraph, Vaccination, Skirmisher Training, Recruiting Parties.

## Austrian Empire (16 items of its own)

| Item | Kind | Branch | Price | Turns | Needs | Effect | Source |
|---|---|---|---|---|---|---|---|
| Mack's Reforms | unique | reform | 4 / 4 | 2 | closed by Charles's Reforms | +1 on the die when attacking; line-infantry 1 less funds | enwiki-karl-mack-von-leiberich, duffy-austerlitz-1977 |
| Charles's Reforms | unique | reform | 4 / 4 | 2 | closed by Mack's Reforms | +1 on the die when defending; +1 in battles with a general | rothenberg-great-adversaries-1982 |
| War Council | unique | reform | 7 / 7 | 2 | closed by Free Hand | replenish 25% cheaper in funds | rothenberg-great-adversaries-1982 |
| Free Hand | unique | reform | 4 / 4 | 1 | closed by War Council | +2 in battles with a general | design note |
| Tyrolean Schützen | unique | tyrol | 11 / 11 | 2 | none | 1 Light infantry brigade at Tyrol | design note |
| Tyrolean Muster | repeatable | tyrol | 8 / 8 | 1 | none | 1 Militia and landwehr at Tyrol or Austria | design note |
| Reserve Battalions | unique | tyrol | 5 / 5 | 1 | none |  | design note |
| Citizens' Guard | unique, setback | tyrol | 16 / 16 | 1 | turn 5+; enemy next to seat | 2 Militia and landwehr at Austria | design note |
| Military Frontier | unique | crown | 22 / 22 | 2 | holds Croatia | 2 Light infantry brigade at Croatia or Banat | rothenberg-great-adversaries-1982 |
| Hungarian Levy | unique | crown | 22 / 22 | 2 | holds Hungary | 2 Light cavalry brigade at Hungary or Upper Hungary | design note |
| Army on the Adige | unique | crown | 16 / 16 | 2 | holds Venetia | 1 Line infantry division at Venetia or Tyrol | duffy-austerlitz-1977 |
| Grenadier Battalions | unique | arms | 21 / 21 | 3 | none | 1 Grenadier division at Austria | rothenberg-great-adversaries-1982 |
| Cuirassier Regiments | unique | arms | 5 / 5 | 2 | none | attacker loses 5% in "stalemate" | design note |
| Artillery Reserve | unique | arms | 15 / 15 | 2 | none | 1 Foot artillery at Austria | rothenberg-great-adversaries-1982 |
| Bohemian Magazines | unique | stores | 10 / 10 | 2 | holds Bohemia | depot in every part of Bohemia lacking one | design note |
| Bank Notes | unique | stores | 6 / 6 | 1 | none | fortress 5 less funds | design note |

Computer plan (16 items): Mack's Reforms, Free Hand, Tyrolean Schützen, Military Frontier, Hungarian Levy, Army on the Adige, Grenadier Battalions, Artillery Reserve, Reserve Battalions, Bohemian Magazines, Cuirassier Regiments, Corps Organisation, British Gold, Polish Lancers, Conscription Rolls, Tyrolean Muster.

## Russian Empire (16 items of its own)

| Item | Kind | Branch | Price | Turns | Needs | Effect | Source |
|---|---|---|---|---|---|---|---|
| Cossack Hosts | unique | cossacks | 12 / 12 | 1 | none | 2 Cossacks at Don or Kuban | duffy-russias-military-way-1981 |
| Ataman's Levy | repeatable | cossacks | 6 / 6 | 1 | none | 1 Cossacks at Don | design note |
| Cossack Screen | unique | cossacks | 2 / 2 | 1 | Cossack Hosts; closed by Jager Regiments | +1 on the die when defending | design note |
| Guards Corps | unique | army | 8 / 8 | 2 | none | guard-infantry 15% less funds | duffy-russias-military-way-1981 |
| Russian Distances | unique | depth | 4 / 4 | 2 | none | +2 defending in Smolensk or White Russia or Volhynia or Little Russia | duffy-russias-military-way-1981 |
| Petersburg Garrison | unique, setback | depth | 10 / 10 | 1 | turn 6+; enemy next to seat | defender loses 10% in "defender-driven-out" | design note |
| Zhitomir Remounts | unique | depth | 12 / 12 | 2 | holds Volhynia | remount-depot in every part of Volhynia lacking one | design note |
| Kutuzov's Withdrawal | unique | command | 10 / 10 | 2 | closed by Tsar's Offensive | defender loses 10% in "defender-pushed-back" | enwiki-mikhail-kutuzov, duffy-austerlitz-1977 |
| Tsar's Offensive | unique | command | 7 / 7 | 2 | closed by Kutuzov's Withdrawal | +1 on the die when attacking; attacker loses 5% in "attack-checked" | duffy-austerlitz-1977 |
| Bagration's Rearguard | unique | command | 5 / 5 | 2 | Kutuzov's Withdrawal | defender loses 5% in "defender-gives-ground" | enwiki-pyotr-bagration |
| Grenadier Regiments | unique | army | 21 / 21 | 3 | none | 1 Grenadier division at Lithuania or White Russia | design note |
| Artillery Park | unique | army | 15 / 15 | 2 | none | 1 Foot artillery at Ingria | duffy-russias-military-way-1981 |
| Jager Regiments | unique | army | 11 / 11 | 1 | closed by Cossack Screen | 1 Light infantry brigade at White Russia or Lithuania | duffy-russias-military-way-1981 |
| Corfu Garrison | unique | levies | 16 / 16 | 2 | holds Ionian Islands | 1 Line infantry division at Ionian Islands | design note |
| Recruit Levy | unique | levies | 5 / 5 | 1 | none |  | design note |
| Tula Arms Works | unique | levies | 5 / 5 | 2 | none | arsenal 25% less funds | design note |

Computer plan (16 items): Cossack Hosts, Cossack Screen, Kutuzov's Withdrawal, Bagration's Rearguard, Russian Distances, Grenadier Regiments, Artillery Park, Recruit Levy, Guards Corps, Zhitomir Remounts, Tula Arms Works, Corfu Garrison, British Gold, Polish Lancers, Corps Organisation, Ataman's Levy.

## Kingdom of Prussia (16 items of its own)

| Item | Kind | Branch | Price | Turns | Needs | Effect | Source |
|---|---|---|---|---|---|---|---|
| Armed Neutrality | unique | neutrality | 3 / 3 | 1 | closed by Potsdam Convention | +2 defending in Brandenburg or Westphalia or Mecklenburg | rothenberg-art-of-warfare-1978 |
| Potsdam Convention | unique | neutrality | 7 / 7 | 2 | turn 4+; closed by Armed Neutrality | +1 on the die when attacking; attacker loses 5% in "attack-checked" | duffy-austerlitz-1977 |
| Capital Reserve | unique, setback | neutrality | 9 / 9 | 1 | turn 6+; enemy next to seat |  | design note |
| Frederician Drill | unique | legacy | 2 / 2 | 2 | closed by Scharnhorst's Circle | +1 on the die when attacking | duffy-frederick-army-1974 |
| Potsdam Guards | unique | legacy | 14 / 14 | 2 | Frederician Drill | guard-infantry 25% less funds | duffy-frederick-army-1974 |
| Hussar Tradition | unique | legacy | 5 / 5 | 2 | none | light-cavalry 2 less funds | duffy-frederick-army-1974 |
| Gardes du Corps | unique | legacy | 18 / 18 | 3 | none | 1 Heavy cavalry division at Brandenburg | design note |
| Cantonment Barracks | unique | legacy | 6 / 6 | 2 | none | barracks 5 less funds | design note |
| Scharnhorst's Circle | unique | reform | 5 / 5 | 2 | closed by Frederician Drill | +1 in battles with a general; replenish 10% cheaper in manpower | design note |
| Horse Artillery Train | unique | reform | 17 / 17 | 3 | none | 1 Horse artillery at Brandenburg | duffy-frederick-army-1974 |
| Mobilise the Army | unique | mobilisation | 32 / 32 | 3 | turn 4+ | 2 Line infantry division at Brandenburg or Silesia | duffy-austerlitz-1977 |
| Canton Levy | unique | mobilisation | 5 / 5 | 1 | closed by Foreign Enlistment |  | design note |
| Foreign Enlistment | unique | mobilisation | 10 / 10 | 1 | closed by Canton Levy | attacker loses 25% in "costly-victory" | design note |
| Fusilier Muster | repeatable | mobilisation | 11 / 11 | 1 | none | 1 Light infantry brigade at East Prussia or Pomerania | duffy-frederick-army-1974 |
| Silesian Fortresses | unique | fortresses | 17 / 17 | 3 | holds Silesia | fortress in every part of Silesia lacking one | design note |
| Magazine System | unique | fortresses | 3 / 3 | 2 | none | depot 3 less funds | design note |

Computer plan (16 items): Armed Neutrality, Frederician Drill, Potsdam Guards, Hussar Tradition, Canton Levy, Gardes du Corps, Silesian Fortresses, Horse Artillery Train, Magazine System, Mobilise the Army, Cantonment Barracks, Vaccination, Polish Lancers, Conscription Rolls, Corps Organisation, Fusilier Muster.

