# Win goals for Europe, September 1805

Status: draft for the `win-goals` schema (decision 31, "The goal contract"). The same goals as data are in `goals-1805.json` (`victory.goals` and `endTurn`, exact faction and territory ids). All 105 territories count for victory.

## Turn length and endTurn

The calendar is half-month turns, 24 a year, starting early September 1805 (turn 1). So turn 9 is early January 1806, turn 25 early September 1806, turn 34 early February 1807, turn 40 late April 1807, turn 46 early July 1807.

The owner's pace target is a median game of 24 to 40 turns. `endTurn: 40` is late April 1807: it covers Austerlitz (turn 8) and Pressburg (turn 9), the Prussian war (Jena on turn 28) and the winter campaign in Poland (Eylau, turn 34), and stops short of Friedland and Tilsit (turns 43 and 46), so a game that nobody has won by then ends as a draw among holders. A decisive goal (`ends: true`) held earlier ends the game sooner; the median should fall in the 24 to 40 band, with the cap at the top of it. If the balance sims show the median above 40, lower `endTurn`; this is the one number to tune.

## Reading the goals

Terms are the contract's: `holds-count N of [...]` means at least N whole territories from the list (no list: any of the 105). Counts without a list are "total territories" and equal the start holding plus the gains the other conditions need, so a side cannot reach its goal by standing still, except the hold-out sides. "Non-aggression" is the treaty clause for a peace. Starting holdings are from the scenario (France 14, United Kingdom 6, Prussia 8, Austria 12, Russia 15, Ottomans 15, Spain 8).

Great powers (France, United Kingdom, Prussia, Russia, Austria) have `ends: true`: hard but reachable, each needs at least one gain, one treaty or both. Everyone else has `ends: false`: survive or hold out, so a small side can win alongside a great power but never stops the game.

## The 22 goals

| Side | War aims 1805 to 1807 (source) | Goal (`requires`) | Ends |
|---|---|---|---|
| France | Break the Third Coalition, crown Italy and the Rhine states with French clients, Naples for Joseph, hold peace with Austria and Russia afterwards (Chandler, Campaigns of Napoleon; Rothenberg, Napoleon's Great Adversaries). | 18 territories; 4 of Venetia, Naples, Tuscany, Holland, Brandenburg, Austria, Bavaria; Austria gone or non-aggression with it; Russia gone or non-aggression with it | yes |
| United Kingdom | Pitt's January 1805 plan: restore a Dutch and Belgian barrier, shrink France to its old borders, subsidise allies (Rodger, Command of the Ocean; Schroeder, Transformation of European Politics, ch. 5; Pitt memorandum of 19 January 1805). | Holds all 6 home and base territories; non-aggression with France; France holds at most 2 of Belgium, Holland, Rhineland, Hanover, Piedmont, Lombardy; trade deals with Russia, Austria, and Naples or Sardinia | yes |
| Prussia | Haugwitz's line: keep north Germany neutral, take Hanover from France in the Feb 1806 Schonbrunn treaty, lead a north German league (Clark, Iron Kingdom, ch. 8; Schroeder). | 11 territories; 3 of Hanover, Saxony, Hesse, Swedish Pomerania; non-aggression with France or Russia | yes |
| Russia | Czartoryski's 1804 plan: a European system against France, influence in the Balkans and Ionian Islands, the Danubian principalities in 1806 (Schroeder; Lieven, Russia against Napoleon). | 17 territories; 2 of Moldavia, Wallachia, Thrace; UK gone or a subsidy treaty with it (the April 1805 convention) | yes |
| Austria | Win back Italy and its influence in south Germany lost in 1801 and 1803; fight beside Russia (Rothenberg; Schroeder). | 11 territories; 2 of Lombardy, Bavaria, Franconia, Swabia; Venetia held; Russia gone or non-aggression with it | yes |
| Ottoman Empire | Selim III: keep the Danubian principalities and Egypt, avoid Russian expansion, neutrality in 1805, war with Russia in 1806 (Shaw, History of the Ottoman Empire, vol. 1). | 13 territories; 3 of Moldavia, Wallachia, Egypt, Ionian Islands | no |
| Spain | Godoy's alliance with France, the subsidy and Trafalgar; the Gibraltar and Portugal dream later formalised at Fontainebleau in 1807 (Esdaile, The Peninsular War, ch. 1). | 9 territories (one gain); 1 of Gibraltar, Northern Portugal, Lisbon; non-aggression with France | no |
| Portugal | Neutrality and the old British alliance; Methuen trade (Esdaile). | Northern Portugal and Lisbon held; trade agreement with the UK | no |
| Batavian Republic | Schimmelpenninck's 1805 government: keep Holland and the colonies under French protection (Schama, Patriots and Liberators). | Holland held; trade agreement with France | no |
| Denmark and Norway | Armed neutrality under Crown Prince Frederick; keep the Sound and Norway (Bregnsbo and Jensen; Rodger). | All 4 territories held; non-aggression with the UK or France | no |
| Sweden | Gustav IV Adolf joined the coalition with a British subsidy (Dec 1804) and meant to use Swedish Pomerania as a base (Rodger; Schroeder). | Finland and Swedish Pomerania held; subsidy treaty with the UK | no |
| Bavaria | Max Joseph allied with France in August 1805 and was rewarded with Tyrol and a crown at Pressburg (Chandler). | 3 of Bavaria, Franconia, Tyrol, Swabia; non-aggression with France | no |
| Wurttemberg and Baden | Frederick of Wurttemberg and Charles Frederick of Baden joined France and were elevated (Pressburg, Dec 1805) (Chandler). | Swabia held; non-aggression with France | no |
| Hessian States | The Elector of Hesse-Kassel stayed neutral until France occupied him in 1806 (Schroeder). | Hesse held; non-aggression with France or Prussia | no |
| Saxony | Frederick Augustus stayed neutral until Jena, then joined France as king (Clark). | Saxony held; non-aggression with Prussia or France | no |
| Switzerland | Neutral under the 1803 Act of Mediation (Schroeder). | Switzerland held; the side holds ground | no |
| Papal States | Pius VII kept the 1801 Concordat and neutrality while France held Ancona (Chandler). | Papal States held; non-aggression with France | no |
| Naples | Treaty of neutrality with France (Sept 1805), then the Russo-British landing (Nov); lost the mainland in Feb 1806 but held Sicily under British subsidy (Schroeder). | Naples and Sicily held; subsidy treaty with the UK | no |
| Sardinia | Victor Emmanuel I, driven from Piedmont in 1802, held Sardinia under British protection and wanted Piedmont back (Schroeder). | Sardinia and Piedmont held | no |
| Barbary Regencies | Tripoli, Tunis and Algiers lived on corsair tribute and treaties with great powers (Wolf, The Barbary Coast). | All 3 held; trade agreement with the UK or France | no |
| Morocco | Sultan Sulayman's isolationism, supplying Gibraltar through trade with Britain (Abun-Nasr, A History of the Maghrib). | Morocco held; trade agreement with the UK | no |
| Serbian Rising | The 1804 revolt under Karadjordje aimed at autonomy; by 1806 it fought Ottomans, looking to Russia (Ranke, History of Serbia; Judah, The Serbs). | The side holds ground (`side-alive`): exist by the end, as the owner asked | no |

Why these hold: no condition names an item of the contract that does not exist. Every `treaty-in-force` clause is one the diplomacy rules allow (`non-aggression`, `trade-agreement`, `subsidy`). A condition that depends on another side (the `any-of` with `side-gone`) lets a goal stay reachable if that side is eliminated.

## British Subsidy item

Item `rivalry-british-subsidy` ("British Gold", contested, Austria, Russia, Sweden, Naples; file `manifest/rivalry-a.json`, built into `scenario.json` by `npm run manifest:build:1805`). Today `requires` is `turn-at-least 2`. Add:

    { "@type": "trust-at-least", "@data": { "with": "united-kingdom", "value": 60 } }

Reason: the UK is a playing side and pays subsidies by treaty; the item is the "other route" to the same money, so it should need the UK's trust. 60 is the friend line (55) plus a margin. The UK's starting trust is Russia 70, Austria 65, Sweden 65, Naples 55, so three sides open it at once and Naples must earn 5 points (about three kept promises at +2 each, or the 9-turn climb of the balance report's section 5) before it can sign. That keeps a small price for the side the UK trusts least without making it unreachable.
