# Manifest trees, Europe 1805, small states (card manifest-1805-c)

Data: `src/scenarios/third-coalition-1805/manifest/<side>.json` and `rivalry-c.json`. Prices come from `suggestedPrice` with the default constants but a grant ratio of 1, and card a's assumptions (`project/specs/manifest-content/manifest-1805-a.md`): a die point or command bonus touches every battle, a defence bonus a quarter of battles for each territory named, a replenish discount sits on 6 Funds a turn, a recruit slot is worth 1 Fund a turn, a unit discount applies to one buy in two and a building discount to one in four, a building grant is one site. The test `src/test/manifest/content/europe1805c.test.ts` recomputes every price and checks the chosen one is within 30%. Every item carries a design note with its history and price reasoning. The six common items of card a come in addition.

Kinds: unique = this side only; contested = the first side to finish holds it; repeatable = may be done again (units only, at least the unit's own recruit price). Setback items open only with an enemy next to the seat and from turn 3. No item here uses `unlocks-recruit`. Cash items (`Lend to Princes`, `Soldier Trade`, the Papal, Swiss and Saxon pairs) appear only as one half of an either-or pair.


## Contested items (file `rivalry-c.json`)

| Item | Kind | Branch | Price (table / chosen) | Turns | Requires | Effect | Source |
|---|---|---|---|---|---|---|---|
| Knights' Lands | contested (bavaria, swabian-electorates, hesse) | Rivalries | 16 / 16 | 2 | nothing | 2 militia at bavaria. | design note only |
| Free Cities | contested (bavaria, swabian-electorates) | Rivalries | 10 / 10 | 2 | nothing | a depot in bavaria, swabia. | design note only |
| Prussia's Protection | contested (saxony, hesse) | Rivalries | 8 / 8 | 2 | nothing | +3 defence in saxony, hesse; defender-gives-ground: 5% losses. | design note only |

## Electorate of Bavaria

| Item | Kind | Branch | Price (table / chosen) | Turns | Requires | Effect | Source |
|---|---|---|---|---|---|---|---|
| Ministries | unique | Montgelas's Reforms | 5 / 5 | 2 | nothing | 20% off replacing losses. | design note only |
| Tax Reform | unique | Montgelas's Reforms | 5 / 5 | 2 | ministries | 1 more recruit slot in bavaria. | design note only |
| Seize Abbeys | unique | Montgelas's Reforms | 10 / 10 | 1 | nothing | a depot in bavaria. Closed by church-peace. | design note only |
| Church Peace | unique | Montgelas's Reforms | 5 / 5 | 3 | nothing | beaten units recover their morale. Closed by secularise. | design note only |
| Conscription | unique | Army | 16 / 16 | 2 | nothing | 2 militia at bavaria. Closed by foreign-recruits. | design note only |
| Foreign Recruits | unique | Army | 11 / 11 | 1 | nothing | 1 light-infantry at bavaria. Closed by conscription. | design note only |
| Deroy's Reforms | unique | Army | 2 / 2 | 2 | nothing | +1 on the die when attacking. | design note only |
| Wrede's Division | unique | Army | 16 / 16 | 3 | has barracks in bavaria | 1 line-infantry at bavaria. | design note only |
| Chevaulegers | repeatable | Army | 11 / 11 | 2 | has remount-depot in bavaria | 1 light-cavalry at bavaria. | design note only |
| Ingolstadt Works | unique | Army | 17 / 17 | 3 | nothing | a fortress in bavaria. | design note only |
| Levy the Border | unique, setback | Army | 3 / 3 | 1 | an enemy next to the seat, turn-at-least | +3 defence in bavaria, franconia. | design note only |
| Alliance with France | unique | The Alliance | 7 / 7 | 2 | nothing | line-infantry 3 Funds cheaper. Closed by austrian-terms. | design note only |
| Austrian Terms | unique | The Alliance | 11 / 11 | 2 | nothing | 1 light-cavalry at bavaria. Closed by french-treaty. | design note only |
| Joint Staff | unique | The Alliance | 5 / 5 | 2 | french-treaty | defender-gives-ground: 5% losses. | design note only |
| Inn Defences | unique | The Alliance | 2 / 2 | 2 | austrian-terms | +2 defence in bavaria, franconia. | design note only |
| Tyrol Barracks | unique | New Lands | 10 / 10 | 2 | holds tyrol | a barracks in tyrol. | design note only |
| Würzburg Hospital | unique | New Lands | 8 / 8 | 2 | holds franconia | a hospital in franconia. | design note only |
| Royal Roads | unique | Treasury | 3 / 3 | 2 | nothing | depot 3 Funds cheaper. | design note only |

## Wurttemberg and Baden

| Item | Kind | Branch | Price (table / chosen) | Turns | Requires | Effect | Source |
|---|---|---|---|---|---|---|---|
| Electoral Dignity | unique | Crown and Estates | 2 / 2 | 2 | nothing | +1 on the die when defending. | design note only |
| Royal Title | unique | Crown and Estates | 2 / 2 | 2 | electoral-dignity | +1 on the die when attacking. | design note only |
| Abolish the Estates | unique | Crown and Estates | 5 / 5 | 1 | nothing | 1 more recruit slot in swabia. Closed by electorates-keep-estates. | design note only |
| Keep the Estates | unique | Crown and Estates | 7 / 7 | 3 | nothing | 25% off replacing losses. Closed by electorates-abolish-estates. | design note only |
| Baden Reforms | unique | Crown and Estates | 5 / 5 | 2 | nothing | defender-gives-ground: 5% losses. | design note only |
| Württemberg Regiments | unique | Army | 16 / 16 | 3 | has barracks in swabia | 1 line-infantry at swabia. Closed by electorates-baden-contingent. | design note only |
| Baden Contingent | unique | Army | 11 / 11 | 1 | nothing | 1 light-infantry at swabia. Closed by electorates-wurttemberg-regiments. | design note only |
| Foresters | unique | Army | 16 / 16 | 2 | nothing | 2 militia at swabia. | design note only |
| Stuttgart Fortress | unique | Army | 17 / 17 | 3 | nothing | a fortress in swabia. | design note only |
| Stuttgart Foundry | unique | Army | 16 / 16 | 3 | has barracks in swabia | a arsenal in swabia. | design note only |
| Black Forest Watch | unique, setback | Army | 4 / 4 | 1 | an enemy next to the seat, turn-at-least | +3 defence in swabia; +1 on the die when defending. | design note only |
| Alliance with France | unique | French Ties | 11 / 11 | 2 | nothing | 1 light-cavalry at swabia. Closed by electorates-wait-and-see. | design note only |
| French Drill | unique | French Ties | 2 / 2 | 2 | french-alliance | +1 on the die in battles with a general. | design note only |
| Heilbronn Magazines | unique | French Ties | 3 / 3 | 2 | french-alliance | depot 3 Funds cheaper. | design note only |
| Wait and See | unique | The Quiet Road | 10 / 10 | 2 | nothing | a depot in swabia. Closed by electorates-french-alliance. | design note only |
| Black Forest Timber | unique | The Quiet Road | 5 / 5 | 2 | wait-and-see | fortress 4 Funds cheaper. | design note only |
| Rhine Trade | unique | The Quiet Road | 4 / 4 | 2 | wait-and-see | 15% off replacing losses. | design note only |
| Forest Levy | repeatable | Army | 8 / 8 | 1 | nothing | 1 militia at swabia. | design note only |

## Hessian States

| Item | Kind | Branch | Price (table / chosen) | Turns | Requires | Effect | Source |
|---|---|---|---|---|---|---|---|
| The Elector's Hoard | unique | The Elector's Hoard | 7 / 7 | 2 | nothing | 25% off replacing losses. Closed by lend-to-princes. | enwiki-william-i-elector-of-hesse |
| Lend to Princes | unique | The Elector's Hoard | 14 / 10 | 3 | nothing | 14 funds. Closed by hoard. | enwiki-william-i-elector-of-hesse |
| Frankfurt Bankers | unique | The Elector's Hoard | 5 / 5 | 2 | hoard | 1 more recruit slot in hesse. | design note only |
| Kassel Magazines | unique | The Elector's Hoard | 10 / 10 | 2 | nothing | a depot in hesse. | design note only |
| Hessian Linen | unique | The Elector's Hoard | 2 / 2 | 2 | nothing | militia 1 Funds cheaper. | design note only |
| Soldier Trade | unique | Soldier Trade | 16 / 12 | 3 | nothing | 16 funds. Closed by home-army. | design note only |
| Home Army | unique | Soldier Trade | 16 / 16 | 1 | nothing | 2 militia at hesse. Closed by soldier-trade. | design note only |
| Hessian Jaegers | repeatable | Soldier Trade | 11 / 11 | 2 | nothing | 1 light-infantry at hesse. | design note only |
| Kassel Guard | unique | Army | 16 / 16 | 3 | has barracks in hesse | 1 line-infantry at hesse. | design note only |
| Darmstadt Horse | unique | Army | 11 / 11 | 2 | has barracks in hesse | 1 light-cavalry at hesse. | design note only |
| Jaeger Drill | unique | Army | 2 / 2 | 2 | nothing | +1 on the die when attacking. | design note only |
| Kassel Staff | unique | Army | 2 / 2 | 2 | kassel-guard | +1 on the die in battles with a general. | design note only |
| Veterans' Companies | unique | Army | 5 / 5 | 2 | nothing | beaten units recover their morale. | design note only |
| Kassel Walls | unique | Defence | 17 / 17 | 3 | nothing | a fortress in hesse. | design note only |
| Border Guard | unique, setback | Defence | 6 / 6 | 1 | an enemy next to the seat, turn-at-least | +2 defence in hesse; beaten units recover their morale. | design note only |
| Kassel Hospital | unique | Defence | 8 / 8 | 2 | nothing | a hospital in hesse. | design note only |
| Armed Neutrality | unique | Neutrality | 7 / 7 | 2 | nothing | +3 defence in hesse; stalemate: 5% losses. Closed by french-terms. | design note only |
| Napoleon's Terms | unique | Neutrality | 7 / 7 | 2 | nothing | light-cavalry 2 Funds cheaper; +1 on the die when attacking. Closed by neutrality. | design note only |

## Electorate of Saxony

| Item | Kind | Branch | Price (table / chosen) | Turns | Requires | Effect | Source |
|---|---|---|---|---|---|---|---|
| Leipzig Fair | unique | Leipzig Fairs | 5 / 5 | 2 | nothing | depot 4 Funds cheaper. | design note only |
| Fair Credit | unique | Leipzig Fairs | 4 / 4 | 2 | fair | 15% off replacing losses. | design note only |
| Textile Works | unique | Leipzig Fairs | 5 / 5 | 2 | nothing | 20% off replacing losses. | design note only |
| Meissen Porcelain | unique | Manufacture | 8 / 6 | 1 | nothing | 8 funds. Closed by mines. | design note only |
| Freiberg Silver | unique | Manufacture | 16 / 12 | 3 | nothing | 16 funds. Closed by porcelain. | design note only |
| Contract Muskets | unique | Manufacture | 5 / 5 | 2 | nothing | line-infantry 2 Funds cheaper. Closed by saxon-guns. | design note only |
| Saxon Guns | unique | Manufacture | 7 / 7 | 2 | nothing | foot-artillery 3 Funds cheaper. Closed by contract-muskets. | design note only |
| Neutral Stance | unique | Prussia's Shadow | 4 / 4 | 2 | nothing | +3 defence in saxony; +1 on the die when defending. Closed by follow-prussia. | design note only |
| Follow Prussia | unique | Prussia's Shadow | 4 / 4 | 2 | nothing | +1 on the die when attacking; +1 on the die in battles with a general. Closed by neutrality. | design note only |
| Remount Contracts | unique | Prussia's Shadow | 9 / 9 | 2 | nothing | heavy-cavalry 4 Funds cheaper. | design note only |
| Standing Army | unique | Army | 16 / 16 | 3 | has barracks in saxony | 1 line-infantry at saxony. Closed by land-militia. | enwiki-royal-saxon-army |
| Land Militia | unique | Army | 16 / 16 | 1 | nothing | 2 militia at saxony. Closed by standing-army. | design note only |
| Saxon Cuirassiers | unique | Army | 18 / 18 | 3 | has remount-depot in saxony | 1 heavy-cavalry at saxony. | enwiki-royal-saxon-army |
| Saxon Drill | unique | Army | 2 / 2 | 2 | nothing | +1 on the die in battles with a general. | design note only |
| Dresden Bastions | unique | Army | 17 / 17 | 3 | nothing | a fortress in saxony. | design note only |
| Guard the Passes | unique, setback | Army | 7 / 7 | 1 | an enemy next to the seat, turn-at-least | +3 defence in saxony; stalemate: 5% losses. | design note only |
| Recruiting Districts | unique | State | 5 / 5 | 2 | nothing | 1 more recruit slot in saxony. | design note only |
| Dresden Hospital | unique | State | 8 / 8 | 2 | nothing | a hospital in saxony. | design note only |
| Drill the Levy | repeatable | State | 8 / 8 | 1 | nothing | 1 militia at saxony. | design note only |

## Swiss Confederation

| Item | Kind | Branch | Price (table / chosen) | Turns | Requires | Effect | Source |
|---|---|---|---|---|---|---|---|
| Act of Mediation | unique | Mediation | 5 / 5 | 2 | nothing | 1 more recruit slot in switzerland. | enwiki-act-of-mediation |
| Federal Diet | unique | Mediation | 5 / 5 | 2 | mediation | 20% off replacing losses. | design note only |
| Federal Staff | unique | Mediation | 2 / 2 | 2 | mediation | +1 on the die in battles with a general. | enwiki-niklaus-rudolf-von-wattenwyl |
| Cantonal Militia | unique | Militia | 16 / 16 | 2 | nothing | 2 militia at switzerland. | design note only |
| Grisons Riflemen | unique | Militia | 11 / 11 | 2 | diet, has barracks in switzerland | 1 light-infantry at switzerland. | design note only |
| Call Up Militia | repeatable | Militia | 8 / 8 | 1 | nothing | 1 militia at switzerland. | design note only |
| Alpine Sharpshooters | unique | Militia | 2 / 2 | 2 | nothing | +1 on the die when defending. | design note only |
| Capitulation Regiments | unique | Regiments Abroad | 14 / 10 | 3 | nothing | 14 funds. Closed by keep-sons-home. | enwiki-act-of-mediation |
| Keep Sons at Home | unique | Regiments Abroad | 5 / 5 | 1 | nothing | beaten units recover their morale. Closed by capitulation. | design note only |
| Returned Veterans | unique | Regiments Abroad | 2 / 2 | 2 | capitulation | +1 on the die when attacking. | design note only |
| Armed Neutrality | unique | Armed Neutrality | 10 / 10 | 2 | nothing | defender-pushed-back: 10% losses. Closed by french-protection. | design note only |
| French Protection | unique | Armed Neutrality | 16 / 16 | 2 | has barracks in switzerland | 1 line-infantry at switzerland. Closed by neutrality. | design note only |
| Alpine Works | unique | Armed Neutrality | 17 / 17 | 3 | nothing | a fortress in switzerland. | design note only |
| Sound the Alarm | unique, setback | Armed Neutrality | 10 / 10 | 1 | an enemy next to the seat, turn-at-least | +3 defence in switzerland; 1 militia at switzerland. | design note only |
| Bern Arsenal | unique | Economy | 16 / 16 | 3 | has barracks in switzerland | a arsenal in switzerland. | design note only |
| Bern Warehouses | unique | Economy | 10 / 10 | 2 | nothing | a depot in switzerland. | design note only |
| Bern Treasury | unique | Economy | 8 / 6 | 1 | nothing | 8 funds. Closed by zurich-merchants. | design note only |
| Zürich Merchants | unique | Economy | 16 / 12 | 3 | nothing | 16 funds. Closed by bern-treasury. | design note only |
| Bern Hospital | unique | Economy | 8 / 8 | 2 | nothing | a hospital in switzerland. | design note only |
| Alpine Roads | unique | Economy | 3 / 3 | 2 | nothing | fortress 3 Funds cheaper. | design note only |

## Papal States

| Item | Kind | Branch | Price (table / chosen) | Turns | Requires | Effect | Source |
|---|---|---|---|---|---|---|---|
| Cardinal Consalvi | unique | The Holy See | 4 / 4 | 2 | nothing | 15% off replacing losses. | design note only |
| Concordat Settled | unique | After the Concordat | 5 / 5 | 2 | consalvi | beaten units recover their morale. | design note only |
| Appeal to Catholic Powers | unique | After the Concordat | 2 / 2 | 2 | concordat | +1 on the die when defending. | design note only |
| Papal Neutrality | unique | After the Concordat | 7 / 7 | 2 | nothing | +3 defence in papal-states; defender-gives-ground: 5% losses. Closed by states-yield. | design note only |
| Yield to Napoleon | unique | After the Concordat | 10 / 10 | 2 | nothing | 1 militia at papal-states; +1 on the die when attacking. Closed by states-neutrality. | design note only |
| Army Reform | unique | Papal Troops | 5 / 5 | 3 | nothing | 1 more recruit slot in papal-states. Closed by states-foreign-officers. | design note only |
| Foreign Officers | unique | Papal Troops | 11 / 11 | 1 | has barracks in papal-states | 1 light-infantry at papal-states. Closed by states-army-reform. | design note only |
| Swiss Guard | unique | Papal Troops | 16 / 16 | 2 | nothing | 2 militia at papal-states. | enwiki-papal-states |
| Papal Dragoons | unique | Papal Troops | 11 / 11 | 2 | has barracks in papal-states | 1 light-cavalry at papal-states. | design note only |
| Raise Militia | repeatable | Papal Troops | 8 / 8 | 1 | nothing | 1 militia at papal-states. | design note only |
| Old Muskets | unique | Papal Troops | 5 / 5 | 2 | nothing | militia 2 Funds cheaper. | design note only |
| Castel Sant'Angelo | unique | Defence | 16 / 16 | 3 | has barracks in papal-states | a arsenal in papal-states. | design note only |
| Bar the Gates | unique, setback | Defence | 7 / 7 | 1 | an enemy next to the seat, turn-at-least | +3 defence in papal-states; militia 2 Funds cheaper. | design note only |
| Santo Spirito Hospital | unique | Defence | 8 / 8 | 2 | nothing | a hospital in papal-states. | design note only |
| Papal Granaries | unique | Defence | 10 / 10 | 2 | nothing | a depot in papal-states. | design note only |
| Aurelian Walls | unique | Defence | 2 / 2 | 2 | nothing | +3 defence in papal-states. | design note only |
| Church Dues | unique | Treasury | 8 / 6 | 1 | nothing | 8 funds. Closed by states-cardinals-loans. | design note only |
| Cardinals' Loans | unique | Treasury | 16 / 12 | 3 | consalvi | 16 funds. Closed by states-church-dues. | design note only |
| Volunteers | unique | Treasury | 4 / 3 | 2 | nothing | 4 manpower. | design note only |
| Ancona Customs | unique | Treasury | 5 / 5 | 2 | nothing | depot 4 Funds cheaper. | design note only |

Open to Bavaria: Knights' Lands, Free Cities. Wurttemberg and Baden: the same two. Hesse: Knights' Lands, Prussia's Protection. Saxony: Prussia's Protection.

